import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { createHmac, timingSafeEqual } from 'crypto';
import { ClientSession, Model, Types } from 'mongoose';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { Order } from 'src/order/schema/order.schema';
import { methodOf, TransactionStatusEnum } from '../enum/transaction.enum';
import { Transaction, TransactionDocument } from '../schema/transaction.schema';
import { PaystackRefund, RefundService } from './refund.service';
import { ReferralService } from 'src/pricing/service/referral.service';

/** The part of Paystack's transaction object we use (verify and webhook). */
export interface PaystackCharge {
  id?: number;
  status: string;
  reference: string;
  /** In kobo. */
  amount: number;
  currency?: string;
  channel?: string;
  paid_at?: string | null;
  gateway_response?: string;
}

/** Paystack statuses that end an attempt without payment. */
const FAILED_STATUSES = new Set(['failed', 'abandoned', 'reversed']);

/**
 * Records Paystack payments and settles them. A payment can be settled by
 * both verify (after the redirect) and the webhook, in any order; only the
 * first marks it paid.
 */
@Injectable()
export class TransactionService {
  private readonly logger = new Logger(TransactionService.name);

  constructor(
    @InjectModel(Transaction.name)
    private readonly transactions: Model<Transaction>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    private readonly activityService: ActivityService,
    private readonly configService: ConfigService,
    private readonly refundService: RefundService,
    private readonly referralService: ReferralService,
  ) {}

  /**
   * A Pending transaction for a new Paystack link. Earlier pending links of
   * the order are marked failed; if one is paid after all, Paystack's
   * webhook still marks it paid.
   */
  async start(
    {
      orderId,
      userId,
      amount,
      paymentReference,
    }: {
      orderId: Types.ObjectId | string;
      userId: string;
      amount: number;
      paymentReference: string;
    },
    session?: ClientSession,
  ) {
    const order = new Types.ObjectId(String(orderId));
    await this.transactions.updateMany(
      { order, status: TransactionStatusEnum.PENDING },
      {
        $set: {
          status: TransactionStatusEnum.FAILED,
          gatewayResponse: 'Replaced by a newer payment link',
        },
      },
      { session },
    );
    const [created] = await this.transactions.create(
      [
        {
          order,
          user: new Types.ObjectId(userId),
          amount,
          paymentReference,
        },
      ],
      { session },
    );
    return created;
  }

  /**
   * The payment callback page: asks Paystack how the payment went and
   * settles it. Customers may only check their own payments.
   */
  async verify(paymentReference: string, userId: string, isAdmin = false) {
    const transaction = await this.transactions
      .findOne({ paymentReference })
      .exec();
    if (!transaction) throw new NotFoundException('Transaction not found');
    if (!isAdmin && String(transaction.user) !== userId) {
      throw new ForbiddenException('This payment belongs to someone else');
    }

    const settled =
      transaction.status === TransactionStatusEnum.PAID
        ? transaction
        : await this.settle(await this.fetchCharge(paymentReference));

    return this.toResult(settled ?? transaction);
  }

  /**
   * Paystack's webhook. Only requests signed with our secret key count;
   * charge.success settles the payment, refund.processed and
   * refund.failed settle a refund, other events are ignored.
   */
  async handleWebhook(rawBody: Buffer | undefined, signature?: string) {
    // 503 before anything else when the keys are missing.
    this.secretKey();
    if (!rawBody || !signature || !this.validSignature(rawBody, signature)) {
      throw new UnauthorizedException('Invalid signature');
    }

    let event: { event?: string; data?: PaystackCharge & PaystackRefund };
    try {
      event = JSON.parse(rawBody.toString('utf8')) as typeof event;
    } catch {
      throw new UnauthorizedException('Invalid signature');
    }
    if (event.event === 'charge.success' && event.data?.reference) {
      await this.settle(event.data);
    } else if (event.event?.startsWith('refund.') && event.data) {
      await this.refundService.handleWebhook(event.event, event.data);
    }
    return { received: true };
  }

  /**
   * Applies Paystack's word on a payment. Paid only if the amount and
   * currency match what we asked for; a mismatch is failed and logged.
   */
  async settle(charge: PaystackCharge): Promise<TransactionDocument | null> {
    const transaction = await this.transactions
      .findOne({ paymentReference: charge.reference })
      .exec();
    if (!transaction) {
      this.logger.warn(`Paystack charge for unknown ${charge.reference}`);
      return null;
    }
    if (transaction.status === TransactionStatusEnum.PAID) return transaction;

    const details = {
      method: methodOf(charge.channel) ?? undefined,
      paystackId: charge.id,
      gatewayResponse: charge.gateway_response,
    };

    if (charge.status === 'success') {
      const expected = Math.round(transaction.amount * 100);
      if (charge.amount !== expected || (charge.currency ?? 'NGN') !== 'NGN') {
        this.logger.error(
          `Paystack amount ${charge.amount} ${charge.currency} does not match ${expected} NGN for ${charge.reference}`,
        );
        return this.transactions
          .findOneAndUpdate(
            {
              _id: transaction._id,
              status: { $ne: TransactionStatusEnum.PAID },
            },
            {
              $set: {
                ...details,
                status: TransactionStatusEnum.FAILED,
                gatewayResponse: 'Amount paid does not match the order total',
              },
            },
            { returnDocument: 'after' },
          )
          .exec();
      }

      // Only the first of verify and webhook gets past this update.
      const paid = await this.transactions
        .findOneAndUpdate(
          { _id: transaction._id, status: { $ne: TransactionStatusEnum.PAID } },
          {
            $set: {
              ...details,
              status: TransactionStatusEnum.PAID,
              paidAt: charge.paid_at ? new Date(charge.paid_at) : new Date(),
            },
          },
          { returnDocument: 'after' },
        )
        .exec();
      if (!paid) {
        return this.transactions.findById(transaction._id).exec();
      }

      const order = await this.orders
        .findByIdAndUpdate(
          paid.order,
          { $set: { status: PaymentStatusEnum.COMPLETED } },
          { returnDocument: 'after' },
        )
        .select('brandName bookingRef')
        .lean()
        .exec();
      await this.activityService.record({
        type: ActivityTypeEnum.PAYMENT_RECEIVED,
        description: [order?.brandName, paid.reference]
          .filter(Boolean)
          .join(' - '),
        status: TransactionStatusEnum.PAID,
        entityType: ActivityEntityEnum.ORDER,
        entityId: paid.order,
        actor: paid.user,
      });
      // The referrer's reward, if the customer was referred (never throws).
      await this.referralService.rewardForPaidOrder({
        orderId: paid.order,
        userId: paid.user,
        transactionId: paid._id,
      });
      return paid;
    }

    if (FAILED_STATUSES.has(charge.status)) {
      return this.transactions
        .findOneAndUpdate(
          { _id: transaction._id, status: TransactionStatusEnum.PENDING },
          { $set: { ...details, status: TransactionStatusEnum.FAILED } },
          { returnDocument: 'after' },
        )
        .exec();
    }

    // ongoing, pending, queued...: still waiting.
    return transaction;
  }

  /** GET https://api.paystack.co/transaction/verify/:reference */
  private async fetchCharge(reference: string): Promise<PaystackCharge> {
    const secretKey = this.secretKey();
    try {
      const { data } = await axios.get<{
        status: boolean;
        data?: PaystackCharge;
      }>(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        { headers: { Authorization: `Bearer ${secretKey}` }, timeout: 15000 },
      );
      if (!data.status || !data.data || data.data.reference !== reference) {
        throw new Error('Invalid verify response');
      }
      return data.data;
    } catch (error) {
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );
      throw new BadGatewayException(
        'Unable to check the payment with Paystack. Please try again',
      );
    }
  }

  private validSignature(rawBody: Buffer, signature: string) {
    const expected = createHmac('sha512', this.secretKey())
      .update(rawBody)
      .digest('hex');
    const given = Buffer.from(signature, 'utf8');
    const wanted = Buffer.from(expected, 'utf8');
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  }

  private secretKey() {
    const key = this.configService.get<string>('PAYSTACK_SECRET_KEY');
    if (!key) {
      throw new ServiceUnavailableException(
        'Payment service is not configured',
      );
    }
    return key;
  }

  private toResult(transaction: TransactionDocument) {
    return {
      transactionId: transaction._id,
      reference: transaction.reference,
      paymentReference: transaction.paymentReference,
      orderId: transaction.order,
      amount: transaction.amount,
      status: transaction.status,
      method: transaction.method ?? null,
      paidAt: transaction.paidAt ?? null,
      message: transaction.gatewayResponse ?? null,
    };
  }
}
