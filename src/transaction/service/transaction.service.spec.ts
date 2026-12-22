import { ReferralService } from 'src/pricing/service/referral.service';
import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createHmac } from 'crypto';
import { Model, Types } from 'mongoose';
import { ActivityTypeEnum } from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { Order } from 'src/order/schema/order.schema';
import {
  PaymentMethodEnum,
  TransactionStatusEnum,
  methodOf,
} from '../enum/transaction.enum';
import { Transaction } from '../schema/transaction.schema';
import { PaystackCharge, TransactionService } from './transaction.service';
import { RefundService } from './refund.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

const SECRET = 'sk_test_secret';
const userId = new Types.ObjectId().toString();
const orderId = new Types.ObjectId();

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

function txRow(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(),
    reference: 'TXN-ABCD1234',
    paymentReference: 'INV-1',
    order: orderId,
    user: new Types.ObjectId(userId),
    amount: 352500,
    status: TransactionStatusEnum.PENDING,
    ...overrides,
  };
}

function charge(overrides: Partial<PaystackCharge> = {}): PaystackCharge {
  return {
    id: 99,
    status: 'success',
    reference: 'INV-1',
    amount: 35_250_000,
    currency: 'NGN',
    channel: 'card',
    paid_at: '2026-12-15T09:42:10.000Z',
    gateway_response: 'Approved',
    ...overrides,
  };
}

function build({
  found = txRow() as Record<string, unknown> | null,
  key = SECRET,
} = {}) {
  const transactions = {
    findOne: jest.fn().mockReturnValue(exec(found)),
    findById: jest.fn().mockReturnValue(exec(found)),
    findOneAndUpdate: jest.fn(
      (_filter, update: { $set: Record<string, unknown> }) =>
        exec(found ? { ...found, ...update.$set } : null),
    ),
    updateMany: jest.fn().mockResolvedValue({}),
    create: jest.fn((docs: object[]) => Promise.resolve(docs)),
  };
  const orders = {
    findByIdAndUpdate: jest.fn().mockReturnValue({
      select: () => ({ lean: () => exec({ brandName: 'VAAD Limited' }) }),
    }),
  };
  const activity = { record: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn(() => key) };
  const refunds = { handleWebhook: jest.fn().mockResolvedValue(undefined) };
  const referrals = { rewardForPaidOrder: jest.fn().mockResolvedValue(null) };
  const service = new TransactionService(
    transactions as unknown as Model<Transaction>,
    orders as unknown as Model<Order>,
    activity as unknown as ActivityService,
    config as unknown as ConfigService,
    refunds as unknown as RefundService,
    referrals as unknown as ReferralService,
  );
  return { service, transactions, orders, activity, refunds, referrals };
}

describe('methodOf', () => {
  it.each([
    ['card', PaymentMethodEnum.CARD],
    ['bank_transfer', PaymentMethodEnum.BANK_TRANSFER],
    ['ussd', PaymentMethodEnum.USSD],
    ['apple_pay', PaymentMethodEnum.OTHER],
    [undefined, null],
  ])('%s is %s', (channel, method) => {
    expect(methodOf(channel)).toBe(method);
  });
});

describe('TransactionService.start', () => {
  it('fails older pending links and records a new pending one', async () => {
    const { service, transactions } = build();

    await service.start({
      orderId,
      userId,
      amount: 352500,
      paymentReference: 'INV-1-x',
    });

    expect(transactions.updateMany.mock.calls[0][0]).toEqual({
      order: orderId,
      status: TransactionStatusEnum.PENDING,
    });
    expect(transactions.create.mock.calls[0][0][0]).toMatchObject({
      amount: 352500,
      paymentReference: 'INV-1-x',
    });
  });
});

describe('TransactionService.settle', () => {
  it('marks a matching payment paid, the order completed, and logs it', async () => {
    const { service, transactions, orders, activity, referrals } = build();

    const paid = await service.settle(charge());

    expect(paid?.status).toBe(TransactionStatusEnum.PAID);
    const [filter, update] = transactions.findOneAndUpdate.mock.calls[0];
    // Only a not-yet-paid transaction can be marked paid.
    expect(filter.status).toEqual({ $ne: TransactionStatusEnum.PAID });
    expect(update.$set).toMatchObject({
      method: PaymentMethodEnum.CARD,
      paystackId: 99,
      paidAt: new Date('2026-12-15T09:42:10.000Z'),
    });
    expect(orders.findByIdAndUpdate.mock.calls[0][1]).toEqual({
      $set: { status: PaymentStatusEnum.COMPLETED },
    });
    expect(activity.record.mock.calls[0][0].type).toBe(
      ActivityTypeEnum.PAYMENT_RECEIVED,
    );
    // The referrer's reward is checked once the order is paid.
    expect(referrals.rewardForPaidOrder).toHaveBeenCalledTimes(1);
  });

  it('does nothing more for a payment already paid', async () => {
    const { service, transactions, orders } = build({
      found: txRow({ status: TransactionStatusEnum.PAID }),
    });

    await service.settle(charge());

    expect(transactions.findOneAndUpdate).not.toHaveBeenCalled();
    expect(orders.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('does not complete the order twice when verify and webhook race', async () => {
    const { service, transactions, orders, activity, referrals } = build();
    transactions.findOneAndUpdate.mockReturnValueOnce(exec(null));

    await service.settle(charge());

    expect(orders.findByIdAndUpdate).not.toHaveBeenCalled();
    expect(activity.record).not.toHaveBeenCalled();
    expect(referrals.rewardForPaidOrder).not.toHaveBeenCalled();
  });

  it.each([
    ['a different amount', { amount: 100 }],
    ['another currency', { currency: 'USD' }],
  ])('fails a payment of %s', async (_name, change) => {
    const { service, transactions, orders } = build();

    const result = await service.settle(charge(change));

    expect(result?.status).toBe(TransactionStatusEnum.FAILED);
    expect(
      transactions.findOneAndUpdate.mock.calls[0][1].$set.gatewayResponse,
    ).toBe('Amount paid does not match the order total');
    expect(orders.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it.each(['failed', 'abandoned', 'reversed'])(
    'fails a pending payment Paystack calls %s',
    async (status) => {
      const { service, transactions } = build();

      const result = await service.settle(charge({ status }));

      expect(result?.status).toBe(TransactionStatusEnum.FAILED);
      expect(transactions.findOneAndUpdate.mock.calls[0][0].status).toBe(
        TransactionStatusEnum.PENDING,
      );
    },
  );

  it('leaves a payment Paystack is still processing pending', async () => {
    const { service, transactions } = build();

    const result = await service.settle(charge({ status: 'ongoing' }));

    expect(result?.status).toBe(TransactionStatusEnum.PENDING);
    expect(transactions.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('ignores a reference we never made', async () => {
    const { service } = build({ found: null });

    await expect(service.settle(charge())).resolves.toBeNull();
  });
});

describe('TransactionService.verify', () => {
  beforeEach(() => mockedAxios.get.mockReset());

  it("asks Paystack and settles the customer's own payment", async () => {
    const { service } = build();
    mockedAxios.get.mockResolvedValue({
      data: { status: true, data: charge() },
    });

    const result = await service.verify('INV-1', userId);

    expect(mockedAxios.get.mock.calls[0][0]).toBe(
      'https://api.paystack.co/transaction/verify/INV-1',
    );
    expect(result).toMatchObject({
      status: TransactionStatusEnum.PAID,
      method: PaymentMethodEnum.CARD,
    });
  });

  it('does not ask Paystack again once paid', async () => {
    const { service } = build({
      found: txRow({ status: TransactionStatusEnum.PAID }),
    });

    await service.verify('INV-1', userId);

    expect(mockedAxios.get.mock.calls).toHaveLength(0);
  });

  it("refuses another customer's payment, but lets admins check it", async () => {
    const { service } = build({
      found: txRow({ status: TransactionStatusEnum.PAID }),
    });
    const other = new Types.ObjectId().toString();

    await expect(service.verify('INV-1', other)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.verify('INV-1', other, true)).resolves.toBeDefined();
  });

  it('404s for an unknown reference', async () => {
    await expect(
      build({ found: null }).service.verify('nope', userId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('502s when Paystack cannot be reached', async () => {
    const { service } = build();
    mockedAxios.get.mockRejectedValue(new Error('timeout'));

    await expect(service.verify('INV-1', userId)).rejects.toThrow(
      'Unable to check the payment with Paystack',
    );
  });
});

describe('TransactionService.handleWebhook', () => {
  const body = (event: object) => Buffer.from(JSON.stringify(event));
  const sign = (raw: Buffer, key = SECRET) =>
    createHmac('sha512', key).update(raw).digest('hex');

  it('settles charge.success when signed with our key', async () => {
    const { service, orders } = build();
    const raw = body({ event: 'charge.success', data: charge() });

    await expect(service.handleWebhook(raw, sign(raw))).resolves.toEqual({
      received: true,
    });
    expect(orders.findByIdAndUpdate).toHaveBeenCalled();
  });

  it('rejects a missing or wrong signature', async () => {
    const { service, transactions } = build();
    const raw = body({ event: 'charge.success', data: charge() });

    await expect(service.handleWebhook(raw, undefined)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      service.handleWebhook(raw, sign(raw, 'sk_test_other')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(transactions.findOne).not.toHaveBeenCalled();
  });

  it('ignores other events', async () => {
    const { service, transactions } = build();
    const raw = body({ event: 'transfer.success', data: { reference: 'x' } });

    await service.handleWebhook(raw, sign(raw));

    expect(transactions.findOne).not.toHaveBeenCalled();
  });

  it('503s when the Paystack key is not set', async () => {
    const { service } = build({ key: '' });
    const raw = body({});

    await expect(service.handleWebhook(raw, 'x')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
