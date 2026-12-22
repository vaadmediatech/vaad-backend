import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt } from 'crypto';
import { Model, Types } from 'mongoose';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import { TransactionStatusEnum } from 'src/transaction/enum/transaction.enum';
import { Transaction } from 'src/transaction/schema/transaction.schema';
import { User } from 'src/users/schema/users.schema';
import { ReferralTriggerEnum } from '../enum/pricing.enum';
import { referralRewardOf, roundMoney } from '../pricing';
import { ReferralReward } from '../schema/referral-reward.schema';
import { PricingSettingsService } from './pricing-settings.service';

/** No 0/O or 1/I, so codes read back without mistakes. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 8;

export const INVALID_REFERRAL_CODE = 'This referral code is not valid';

function newCode() {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_LETTERS[randomInt(CODE_LETTERS.length)];
  }
  return code;
}

const isDuplicate = (error: unknown) =>
  (error as { code?: number })?.code === 11000;

/**
 * Customers refer others with their referral code. A customer who signs
 * up with one is linked to the referrer; when they pay for an order, the
 * referrer earns the reward the Referral Commission settings give.
 */
@Injectable()
export class ReferralService {
  private readonly logger = new Logger(ReferralService.name);

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(Transaction.name)
    private readonly transactions: Model<Transaction>,
    @InjectModel(ReferralReward.name)
    private readonly rewards: Model<ReferralReward>,
    private readonly settings: PricingSettingsService,
    private readonly activityService: ActivityService,
  ) {}

  /** The customer's referral code, made the first time it is asked for. */
  async codeFor(userId: string): Promise<string> {
    const user = await this.users
      .findById(userId)
      .select('referralCode')
      .lean()
      .exec();
    if (!user) throw new BadRequestException('Account not found');
    if (user.referralCode) return user.referralCode;

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const updated = await this.users
          .findOneAndUpdate(
            { _id: userId, referralCode: { $exists: false } },
            { $set: { referralCode: newCode() } },
            { returnDocument: 'after' },
          )
          .select('referralCode')
          .lean()
          .exec();
        if (updated?.referralCode) return updated.referralCode;
        // Another request made it first.
        const again = await this.users
          .findById(userId)
          .select('referralCode')
          .lean()
          .exec();
        if (again?.referralCode) return again.referralCode;
      } catch (error) {
        if (!isDuplicate(error)) throw error;
      }
    }
    throw new Error('Could not make a unique referral code');
  }

  /**
   * The account a referral code belongs to, for sign up. Unknown codes
   * and codes of deleted accounts are refused with 400.
   */
  async referrerOf(code?: string | null): Promise<Types.ObjectId | undefined> {
    const normalized = code?.trim().toUpperCase();
    if (!normalized) return undefined;
    const referrer = await this.users
      .findOne({ referralCode: normalized, deletedAt: null })
      .select('_id')
      .lean()
      .exec();
    if (!referrer) throw new BadRequestException(INVALID_REFERRAL_CODE);
    return referrer._id;
  }

  /**
   * Called once an order is paid. Gives the referrer of the customer the
   * reward, when referral rewards are on and the order qualifies (any paid
   * order, or only the customer's first, as set). At most one reward per
   * order. Never throws: a failure is logged, and the payment stands.
   */
  async rewardForPaidOrder({
    orderId,
    userId,
    transactionId,
  }: {
    orderId: Types.ObjectId | string;
    userId: Types.ObjectId | string;
    transactionId?: Types.ObjectId | string;
  }) {
    try {
      const config = await this.settings.referralReward();
      if (!config.enabled) return null;

      const customer = await this.users
        .findById(userId)
        .select('referredBy fullName')
        .lean()
        .exec();
      if (!customer?.referredBy) return null;
      if (String(customer.referredBy) === String(userId)) return null;

      const referrer = await this.users
        .findOne({ _id: customer.referredBy, deletedAt: null })
        .select('_id')
        .lean()
        .exec();
      if (!referrer) return null;

      const order = new Types.ObjectId(String(orderId));
      if (config.earnedOn === ReferralTriggerEnum.FIRST_PAID_BOOKING) {
        const paidBefore = await this.transactions.exists({
          user: new Types.ObjectId(String(userId)),
          status: TransactionStatusEnum.PAID,
          order: { $ne: order },
        });
        if (paidBefore) return null;
      }

      const [paidOrder, bookings] = await Promise.all([
        this.orders.findById(order).select('subtotal').lean().exec(),
        this.bookings
          .find({ order: String(order) })
          .select('amount commission')
          .lean()
          .exec(),
      ]);
      if (!paidOrder) return null;

      const eligibleAmount =
        paidOrder.subtotal ??
        roundMoney(bookings.reduce((sum, b) => sum + (b.amount ?? 0), 0));
      const platformCommission = roundMoney(
        bookings.reduce((sum, b) => sum + (b.commission ?? 0), 0),
      );
      const { base, amount } = referralRewardOf(
        { eligibleAmount, platformCommission },
        config,
      );
      if (amount <= 0) return null;

      const reward = await this.rewards.create({
        referrer: referrer._id,
        referredUser: new Types.ObjectId(String(userId)),
        order,
        ...(transactionId
          ? { transaction: new Types.ObjectId(String(transactionId)) }
          : {}),
        base,
        amount,
        rewardType: config.rewardType,
        rewardValue: config.rewardValue,
        calculatedOn: config.calculatedOn,
        earnedOn: config.earnedOn,
      });

      await this.activityService.record({
        type: ActivityTypeEnum.REFERRAL_REWARD_EARNED,
        description: `₦${amount.toLocaleString('en-NG')} for referring ${customer.fullName || 'a customer'}`,
        entityType: ActivityEntityEnum.REFERRAL_REWARD,
        entityId: reward._id,
        actor: referrer._id,
      });
      return reward;
    } catch (error) {
      // The order already has a reward: verify and the webhook both ran.
      if (isDuplicate(error)) return null;
      this.logger.error(
        `Could not give the referral reward for order ${String(orderId)}`,
        error instanceof Error ? error.stack : String(error),
      );
      return null;
    }
  }

  /** The customer's referral page: their code, who they referred, rewards. */
  async mine(userId: string, page = 1, limit = 10) {
    const id = new Types.ObjectId(userId);
    const [referralCode, referredCount, totals, rows, count] =
      await Promise.all([
        this.codeFor(userId),
        this.users.countDocuments({ referredBy: id }),
        this.rewards
          .aggregate<{
            total: number;
          }>([
            { $match: { referrer: id } },
            { $group: { _id: null, total: { $sum: '$amount' } } },
          ])
          .exec(),
        this.rewards
          .find({ referrer: id })
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .populate<{ referredUser: { fullName?: string } | null }>(
            'referredUser',
            'fullName',
          )
          .lean()
          .exec(),
        this.rewards.countDocuments({ referrer: id }),
      ]);

    return {
      referralCode,
      referredCount,
      totalEarned: roundMoney(totals[0]?.total ?? 0),
      rewards: {
        count,
        page,
        limit,
        data: rows.map((row) => ({
          rewardId: row._id,
          referredCustomer: row.referredUser?.fullName ?? null,
          orderId: row.order,
          amount: row.amount,
          status: row.status,
          earnedAt: row.createdAt,
        })),
      },
    };
  }
}
