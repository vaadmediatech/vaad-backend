import { BadRequestException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { ActivityTypeEnum } from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import { Transaction } from 'src/transaction/schema/transaction.schema';
import { User } from 'src/users/schema/users.schema';
import {
  AmountTypeEnum,
  ReferralBaseEnum,
  ReferralTriggerEnum,
} from '../enum/pricing.enum';
import { ReferralRewardConfig } from '../pricing';
import { ReferralReward } from '../schema/referral-reward.schema';
import { PricingSettingsService } from './pricing-settings.service';
import { ReferralService } from './referral.service';

const query = (value: unknown) => ({
  select: () => query(value),
  lean: () => query(value),
  exec: () => Promise.resolve(value),
});

const customerId = new Types.ObjectId();
const referrerId = new Types.ObjectId();
const orderId = new Types.ObjectId();

const on: ReferralRewardConfig = {
  enabled: true,
  rewardType: AmountTypeEnum.PERCENTAGE,
  rewardValue: 5,
  calculatedOn: ReferralBaseEnum.ELIGIBLE_BOOKING_AMOUNT,
  earnedOn: ReferralTriggerEnum.FIRST_PAID_BOOKING,
};

function build({
  config = on,
  referredBy = referrerId as Types.ObjectId | null,
  referrerExists = true,
  paidBefore = false,
  createError = null as Error | null,
} = {}) {
  const users = {
    findById: jest.fn(() =>
      query({ _id: customerId, fullName: 'Ada Obi', referredBy }),
    ),
    findOne: jest.fn((filter?: unknown) =>
      query(filter && referrerExists ? { _id: referrerId } : null),
    ),
  };
  const orders = { findById: jest.fn(() => query({ subtotal: 200_000 })) };
  const bookings = {
    find: jest.fn(() =>
      query([
        { amount: 120_000, commission: 12_000 },
        { amount: 80_000, commission: 8_000 },
      ]),
    ),
  };
  const transactions = {
    exists: jest.fn().mockResolvedValue(paidBefore ? { _id: 1 } : null),
  };
  const rewards = {
    create: jest.fn((doc: object) =>
      createError
        ? Promise.reject(createError)
        : Promise.resolve({ _id: new Types.ObjectId(), ...doc }),
    ),
  };
  const settings = { referralReward: jest.fn().mockResolvedValue(config) };
  const activity = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new ReferralService(
    users as unknown as Model<User>,
    orders as unknown as Model<Order>,
    bookings as unknown as Model<Booking>,
    transactions as unknown as Model<Transaction>,
    rewards as unknown as Model<ReferralReward>,
    settings as unknown as PricingSettingsService,
    activity as unknown as ActivityService,
  );
  return { service, users, rewards, transactions, activity };
}

const pay = (service: ReferralService) =>
  service.rewardForPaidOrder({ orderId, userId: customerId });

describe('ReferralService.rewardForPaidOrder', () => {
  it("gives the referrer the percentage of the order's bookings", async () => {
    const { service, rewards, activity } = build();

    await pay(service);

    expect(rewards.create).toHaveBeenCalledWith(
      expect.objectContaining({
        referrer: referrerId,
        order: orderId,
        base: 200_000,
        amount: 10_000,
        earnedOn: ReferralTriggerEnum.FIRST_PAID_BOOKING,
      }),
    );
    expect(activity.record.mock.calls[0][0].type).toBe(
      ActivityTypeEnum.REFERRAL_REWARD_EARNED,
    );
  });

  it('works on the platform commission when set so', async () => {
    const { service, rewards } = build({
      config: { ...on, calculatedOn: ReferralBaseEnum.PLATFORM_COMMISSION },
    });
    await pay(service);
    expect(rewards.create.mock.calls[0][0]).toMatchObject({
      base: 20_000,
      amount: 1_000,
    });
  });

  it('gives nothing when referral rewards are off', async () => {
    const { service, rewards } = build({ config: { ...on, enabled: false } });
    expect(await pay(service)).toBeNull();
    expect(rewards.create).not.toHaveBeenCalled();
  });

  it('gives nothing for a customer nobody referred', async () => {
    const { service, rewards } = build({ referredBy: null });
    await pay(service);
    expect(rewards.create).not.toHaveBeenCalled();
  });

  it('gives nothing when the referrer was deleted', async () => {
    const { service, rewards } = build({ referrerExists: false });
    await pay(service);
    expect(rewards.create).not.toHaveBeenCalled();
  });

  it('only rewards the first paid booking when set so', async () => {
    const { service, rewards, transactions } = build({ paidBefore: true });
    await pay(service);
    expect(transactions.exists.mock.calls[0][0]).toMatchObject({
      order: { $ne: orderId },
    });
    expect(rewards.create).not.toHaveBeenCalled();
  });

  it('rewards every paid booking when set so', async () => {
    const { service, rewards, transactions } = build({
      paidBefore: true,
      config: { ...on, earnedOn: ReferralTriggerEnum.EVERY_PAID_BOOKING },
    });
    await pay(service);
    expect(transactions.exists).not.toHaveBeenCalled();
    expect(rewards.create).toHaveBeenCalled();
  });

  it('does not reward an order twice (verify and webhook both settle)', async () => {
    const { service, activity } = build({
      createError: Object.assign(new Error('duplicate key'), { code: 11000 }),
    });
    await expect(pay(service)).resolves.toBeNull();
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('never throws, so the payment stands', async () => {
    const { service } = build({ createError: new Error('db down') });
    await expect(pay(service)).resolves.toBeNull();
  });
});

describe('ReferralService.referrerOf', () => {
  it('finds the referrer by code, whatever the case', async () => {
    const { service, users } = build();
    await expect(service.referrerOf(' k7qx2mpa ')).resolves.toBe(referrerId);
    expect(users.findOne.mock.calls[0][0]).toMatchObject({
      referralCode: 'K7QX2MPA',
      deletedAt: null,
    });
  });

  it('refuses a code that does not exist', async () => {
    const { service } = build({ referrerExists: false });
    await expect(service.referrerOf('NOPE1234')).rejects.toThrow(
      new BadRequestException('This referral code is not valid'),
    );
  });

  it('needs no code', async () => {
    const { service, users } = build();
    await expect(service.referrerOf(undefined)).resolves.toBeUndefined();
    expect(users.findOne).not.toHaveBeenCalled();
  });
});
