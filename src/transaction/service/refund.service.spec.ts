import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Model, Types } from 'mongoose';
import { ActivityTypeEnum } from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { OrderStatusEnum } from 'src/order/enum/order.enum';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import {
  RefundStatusEnum,
  TransactionRefundStatusEnum,
  TransactionStatusEnum,
} from '../enum/transaction.enum';
import { Transaction } from '../schema/transaction.schema';
import {
  RefundService,
  refundOutcomeOf,
  refundStatusOf,
  refundableOf,
} from './refund.service';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

type RefundRow = {
  _id: Types.ObjectId;
  amount: number;
  status: RefundStatusEnum;
  paystackId?: number;
  [key: string]: unknown;
};
type TxState = {
  _id: Types.ObjectId;
  reference: string;
  paymentReference: string;
  order: Types.ObjectId;
  user: Types.ObjectId;
  amount: number;
  status: TransactionStatusEnum;
  refundedAmount: number;
  refundStatus?: string;
  refunds: RefundRow[];
  [key: string]: unknown;
};

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });
const chain = <T>(value: T) => ({
  select: () => ({ lean: () => exec(value) }),
});

/** Applies the few update shapes the service uses to the in-memory row. */
function apply(
  doc: TxState,
  filter: Record<string, any>,
  update: Record<string, any>,
): TxState | null {
  if (filter.status && doc.status !== filter.status) return null;
  const pendingBlock = filter['refunds.status']?.$ne;
  if (pendingBlock && doc.refunds.some((r) => r.status === pendingBlock)) {
    return null;
  }
  let index = -1;
  const match = filter.refunds?.$elemMatch;
  if (match) {
    index = doc.refunds.findIndex(
      (r) => r._id.equals(match._id) && r.status === match.status,
    );
    if (index < 0) return null;
  }
  if (filter['refunds._id']) {
    index = doc.refunds.findIndex((r) =>
      r._id.equals(filter['refunds._id'] as Types.ObjectId),
    );
  }
  for (const [key, value] of Object.entries(update.$set ?? {})) {
    if (key.startsWith('refunds.$.')) {
      doc.refunds[index][key.slice('refunds.$.'.length)] = value;
    } else doc[key] = value;
  }
  for (const key of Object.keys(update.$unset ?? {})) delete doc[key];
  for (const [key, value] of Object.entries(update.$inc ?? {})) {
    doc[key] = ((doc[key] as number) ?? 0) + (value as number);
  }
  if (update.$push?.refunds) doc.refunds.push({ ...update.$push.refunds });
  return doc;
}

function build({
  state = {} as Partial<TxState>,
  completedCampaign = false,
  key = 'sk_test_secret' as string | undefined,
} = {}) {
  const tx: TxState = {
    _id: new Types.ObjectId(),
    reference: 'TXN-ABCD1234',
    paymentReference: 'INV-1',
    order: new Types.ObjectId(),
    user: new Types.ObjectId(),
    amount: 176250,
    status: TransactionStatusEnum.PAID,
    refundedAmount: 0,
    refunds: [],
    ...state,
  };
  const transactions = {
    findById: jest.fn(() => exec(tx)),
    findOne: jest.fn((filter: { paymentReference: string }) =>
      exec(filter.paymentReference === tx.paymentReference ? tx : null),
    ),
    findOneAndUpdate: jest.fn(
      (filter: Record<string, any>, update: Record<string, any>) =>
        exec(apply(tx, filter, update)),
    ),
    updateOne: jest.fn(
      (filter: Record<string, any>, update: Record<string, any>) =>
        exec(apply(tx, filter, update)),
    ),
  };
  const orderUpdates: Record<string, any>[] = [];
  const orders = {
    findByIdAndUpdate: jest.fn((_id: unknown, update: Record<string, any>) => {
      orderUpdates.push(update);
      return chain({ brandName: 'Test Brand' });
    }),
    findById: jest.fn(() => chain({ brandName: 'Test Brand' })),
  };
  const open = [
    { _id: new Types.ObjectId(), reference: 'ORD-1' },
    { _id: new Types.ObjectId(), reference: 'ORD-2' },
  ];
  const bookings = {
    exists: jest.fn(() => exec(completedCampaign ? { _id: 1 } : null)),
    find: jest.fn(() => chain(open)),
    updateMany: jest.fn<ReturnType<typeof exec>, [unknown, unknown]>(() =>
      exec({}),
    ),
  };
  const activity = { record: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn(() => key) };
  const service = new RefundService(
    transactions as unknown as Model<Transaction>,
    orders as unknown as Model<Order>,
    bookings as unknown as Model<Booking>,
    activity as unknown as ActivityService,
    config as unknown as ConfigService,
  );
  return {
    service,
    tx,
    transactions,
    orders,
    orderUpdates,
    bookings,
    activity,
  };
}

function paystackAccepts(status = 'pending', id = 555) {
  mockedAxios.post.mockResolvedValueOnce({
    data: { status: true, data: { id, status } },
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedAxios.isAxiosError.mockImplementation(
    (error: unknown) =>
      !!(error as { isAxiosError?: boolean } | undefined)?.isAxiosError,
  );
});

describe('refund helpers', () => {
  it('maps Paystack refund statuses', () => {
    expect(refundOutcomeOf('processed')).toBe(RefundStatusEnum.PROCESSED);
    expect(refundOutcomeOf('failed')).toBe(RefundStatusEnum.FAILED);
    expect(refundOutcomeOf('processing')).toBe(RefundStatusEnum.PENDING);
    expect(refundOutcomeOf(undefined)).toBe(RefundStatusEnum.PENDING);
  });

  it('works out the badge and what is left', () => {
    expect(refundStatusOf({ amount: 100, refundedAmount: 0 })).toBeNull();
    expect(refundStatusOf({ amount: 100, refundedAmount: 40 })).toBe(
      TransactionRefundStatusEnum.PARTIALLY_REFUNDED,
    );
    expect(refundStatusOf({ amount: 100, refundedAmount: 100 })).toBe(
      TransactionRefundStatusEnum.REFUNDED,
    );
    expect(
      refundStatusOf({
        amount: 100,
        refundedAmount: 100,
        refunds: [{ status: RefundStatusEnum.PENDING }],
      }),
    ).toBe(TransactionRefundStatusEnum.REFUND_PENDING);
    expect(refundableOf({ amount: 100.1, refundedAmount: 0.2 })).toBe(99.9);
    expect(refundableOf({ amount: 100 })).toBe(100);
  });
});

describe('RefundService.initiate', () => {
  it('sends a full refund in kobo and cancels the bookings', async () => {
    const { service, tx, bookings, activity } = build();
    paystackAccepts();

    await service.initiate(String(tx._id), { reason: 'Board down' }, 'x');

    expect(mockedAxios.post.mock.calls[0][0]).toBe(
      'https://api.paystack.co/refund',
    );
    expect(mockedAxios.post.mock.calls[0][1]).toEqual({
      transaction: 'INV-1',
      amount: 17_625_000,
      merchant_note: 'Board down',
    });
    expect(tx.refunds).toHaveLength(1);
    expect(tx.refunds[0]).toMatchObject({
      amount: 176250,
      status: RefundStatusEnum.PENDING,
      paystackId: 555,
      reason: 'Board down',
    });
    expect(tx.refundStatus).toBe(TransactionRefundStatusEnum.REFUND_PENDING);
    expect(bookings.updateMany.mock.calls[0][1]).toEqual({
      $set: { status: OrderStatusEnum.CANCELLED },
      $unset: { deploymentStatus: 1 },
    });
    const cancelled = activity.record.mock.calls.filter(
      ([a]: [{ type: ActivityTypeEnum }]) =>
        a.type === ActivityTypeEnum.BOOKING_CANCELLED,
    );
    expect(cancelled).toHaveLength(2);
  });

  it('keeps the bookings on a partial refund', async () => {
    const { service, tx, bookings } = build();
    paystackAccepts();

    await service.initiate(String(tx._id), { amount: 50000 });

    expect(mockedAxios.post.mock.calls[0][1]).toEqual({
      transaction: 'INV-1',
      amount: 5_000_000,
    });
    expect(bookings.updateMany.mock.calls).toHaveLength(0);
  });

  it('settles at once when Paystack processes it immediately', async () => {
    const { service, tx, orderUpdates, activity } = build();
    paystackAccepts('processed');

    await service.initiate(String(tx._id), {});

    expect(tx.refunds[0].status).toBe(RefundStatusEnum.PROCESSED);
    expect(tx.refundedAmount).toBe(176250);
    expect(tx.refundStatus).toBe(TransactionRefundStatusEnum.REFUNDED);
    expect(orderUpdates[0]).toEqual({
      $inc: { refundedAmount: 176250 },
      $set: { status: PaymentStatusEnum.REFUNDED },
    });
    expect(
      activity.record.mock.calls.some(
        ([a]: [{ type: ActivityTypeEnum }]) =>
          a.type === ActivityTypeEnum.PAYMENT_REFUNDED,
      ),
    ).toBe(true);
  });

  it.each([
    [
      'unpaid',
      { status: TransactionStatusEnum.PENDING },
      {},
      'Only paid transactions can be refunded',
    ],
    [
      'already refunding',
      {
        refunds: [
          {
            _id: new Types.ObjectId(),
            amount: 10,
            status: RefundStatusEnum.PENDING,
          },
        ],
      },
      {},
      'A refund for this payment is already in progress',
    ],
    [
      'fully refunded',
      { refundedAmount: 176250 },
      {},
      'This payment has already been fully refunded',
    ],
    [
      'more than is left',
      { refundedAmount: 76250 },
      { amount: 100001 },
      'You can refund at most ₦100,000',
    ],
  ])('refuses when %s', async (_name, state, body, message) => {
    const { service, tx } = build({ state: state as Partial<TxState> });
    await expect(service.initiate(String(tx._id), body)).rejects.toThrow(
      new BadRequestException(message),
    );
    expect(mockedAxios.post.mock.calls).toHaveLength(0);
  });

  it('refuses once a campaign is completed', async () => {
    const { service, tx } = build({ completedCampaign: true });
    await expect(service.initiate(String(tx._id), {})).rejects.toThrow(
      'Payments for completed campaigns cannot be refunded',
    );
  });

  it('404s an unknown or invalid id', async () => {
    const { service } = build();
    await expect(service.initiate('nope', {})).rejects.toThrow(
      NotFoundException,
    );
  });

  it('marks the refund failed and passes on a Paystack rejection', async () => {
    const { service, tx, bookings } = build();
    mockedAxios.post.mockRejectedValueOnce({
      isAxiosError: true,
      message: 'Request failed',
      response: {
        status: 400,
        data: { message: 'Transaction has been fully reversed' },
      },
    });

    await expect(service.initiate(String(tx._id), {})).rejects.toThrow(
      new BadRequestException('Transaction has been fully reversed'),
    );
    expect(tx.refunds[0]).toMatchObject({
      status: RefundStatusEnum.FAILED,
      failureReason: 'Transaction has been fully reversed',
    });
    expect(tx.refundStatus).toBeUndefined();
    expect(bookings.updateMany.mock.calls).toHaveLength(0);
  });

  it('502s when Paystack cannot be reached', async () => {
    const { service, tx } = build();
    mockedAxios.post.mockRejectedValueOnce(new Error('timeout'));

    await expect(service.initiate(String(tx._id), {})).rejects.toThrow(
      BadGatewayException,
    );
    expect(tx.refunds[0].status).toBe(RefundStatusEnum.FAILED);
  });

  it('503s without a Paystack key', async () => {
    const { service, tx } = build({ key: '' });
    await expect(service.initiate(String(tx._id), {})).rejects.toThrow(
      'Payment service is not configured',
    );
  });
});

describe('RefundService webhook and check', () => {
  const pendingRefund = (amount = 50000): RefundRow => ({
    _id: new Types.ObjectId(),
    amount,
    status: RefundStatusEnum.PENDING,
    paystackId: 555,
  });

  it('refund.processed adds the money once', async () => {
    const refund = pendingRefund();
    const { service, tx, orderUpdates } = build({
      state: { refunds: [refund] },
    });

    await service.handleWebhook('refund.processed', {
      transaction_reference: 'INV-1',
      id: 555,
    });
    await service.handleWebhook('refund.processed', {
      transaction_reference: 'INV-1',
      id: 555,
    });

    expect(tx.refundedAmount).toBe(50000);
    expect(tx.refundStatus).toBe(
      TransactionRefundStatusEnum.PARTIALLY_REFUNDED,
    );
    expect(orderUpdates).toEqual([{ $inc: { refundedAmount: 50000 } }]);
  });

  it('refund.failed leaves the money and clears the badge', async () => {
    const { service, tx } = build({ state: { refunds: [pendingRefund()] } });

    await service.handleWebhook('refund.failed', {
      transaction_reference: 'INV-1',
    });

    expect(tx.refunds[0].status).toBe(RefundStatusEnum.FAILED);
    expect(tx.refundedAmount).toBe(0);
    expect(tx.refundStatus).toBeUndefined();
  });

  it('ignores other events and unknown payments', async () => {
    const { service, tx } = build({ state: { refunds: [pendingRefund()] } });
    await service.handleWebhook('refund.pending', {
      transaction_reference: 'INV-1',
    });
    await service.handleWebhook('refund.processed', {
      transaction_reference: 'INV-OTHER',
    });
    expect(tx.refunds[0].status).toBe(RefundStatusEnum.PENDING);
  });

  it('check asks Paystack about the pending refund', async () => {
    const { service, tx } = build({
      state: { refunds: [pendingRefund(176250)] },
    });
    mockedAxios.get.mockResolvedValueOnce({
      data: { status: true, data: { id: 555, status: 'processed' } },
    });

    await service.check(String(tx._id));

    expect(mockedAxios.get.mock.calls[0][0]).toBe(
      'https://api.paystack.co/refund/555',
    );
    expect(tx.refundStatus).toBe(TransactionRefundStatusEnum.REFUNDED);
  });

  it('check does nothing without a pending refund', async () => {
    const { service, tx } = build();
    await service.check(String(tx._id));
    expect(mockedAxios.get.mock.calls).toHaveLength(0);
  });
});
