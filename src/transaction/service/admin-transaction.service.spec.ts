import { NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import { User } from 'src/users/schema/users.schema';
import { TransactionRangeEnum } from '../dto/transaction.dto';
import {
  PaymentMethodEnum,
  TransactionStatusEnum,
} from '../enum/transaction.enum';
import { Transaction } from '../schema/transaction.schema';
import {
  AdminTransactionService,
  csvCell,
  metric,
} from './admin-transaction.service';

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });
// Monday 15 Dec 2026, 10:00 in Lagos.
const now = new Date('2026-12-15T09:00:00.000Z');

function build() {
  const transactions = {
    aggregate: jest.fn(),
    countDocuments: jest.fn().mockReturnValue(exec(0)),
    findById: jest.fn(),
  };
  const lean = <T>(value: T) => ({ lean: () => exec(value) });
  const bookings = {
    collection: { name: 'bookings' },
    find: jest.fn().mockReturnValue({
      sort: () => ({ populate: () => lean([]) }),
    }),
  };
  const orders = {
    findById: jest.fn().mockReturnValue({ select: () => lean(null) }),
  };
  const users = {
    collection: { name: 'users' },
    findById: jest.fn().mockReturnValue({ select: () => lean(null) }),
  };
  const service = new AdminTransactionService(
    transactions as unknown as Model<Transaction>,
    bookings as unknown as Model<Booking>,
    orders as unknown as Model<Order>,
    users as unknown as Model<User>,
  );
  return { service, transactions, orders, users };
}

describe('helpers', () => {
  it('compares a card with last week', () => {
    expect(metric(12, 10)).toEqual({
      value: 12,
      lastWeekValue: 10,
      changePercent: 20,
    });
    expect(metric(3, 0).changePercent).toBeNull();
  });

  it('escapes CSV cells and blocks formulas', () => {
    expect(csvCell('Ada Obi')).toBe('Ada Obi');
    expect(csvCell('Obi, Ada')).toBe('"Obi, Ada"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell('+234801')).toBe("'+234801");
    expect(csvCell(null)).toBe('');
    expect(csvCell(352500)).toBe('352500');
  });
});

describe('AdminTransactionService.getStats', () => {
  it('sums paid revenue and counts each status, now and a week ago', async () => {
    const { service, transactions } = build();
    transactions.aggregate
      .mockReturnValueOnce(exec([{ total: 500 }]))
      .mockReturnValueOnce(exec([]));
    transactions.countDocuments.mockReturnValue(exec(2));

    const stats = await service.getStats(now);

    expect(stats.totalRevenue).toEqual({
      value: 500,
      lastWeekValue: 0,
      changePercent: null,
    });
    expect(stats.successfulPayments.value).toBe(2);
    // Last week's paid count goes by when it was paid.
    const paidLastWeek = transactions.countDocuments.mock.calls.find(
      ([query]) => query.status === TransactionStatusEnum.PAID && query.paidAt,
    );
    expect(paidLastWeek?.[0].paidAt.$lte).toEqual(
      new Date('2026-12-08T09:00:00.000Z'),
    );
  });
});

describe('AdminTransactionService.list', () => {
  it('returns table rows in pages', async () => {
    const { service, transactions } = build();
    const _id = new Types.ObjectId();
    transactions.aggregate.mockReturnValue(
      exec([
        {
          rows: [
            {
              _id,
              reference: 'TXN-1',
              paymentReference: 'INV-1',
              amount: 100,
              status: TransactionStatusEnum.PENDING,
              createdAt: now,
              customer: { _id: new Types.ObjectId(), fullName: 'Ada Obi' },
            },
          ],
          total: [{ count: 11 }],
        },
      ]),
    );

    const page = await service.list({ page: 1, limit: 10 }, now);

    expect(page).toMatchObject({ count: 11, totalPages: 2, nextPage: 2 });
    expect(page.foundItems[0]).toMatchObject({
      transactionId: _id,
      method: null,
      date: now,
      customer: { name: 'Ada Obi', email: null },
    });
  });

  it('filters by status, method, dates (Lagos days) and escaped search', async () => {
    const { service, transactions } = build();
    transactions.aggregate.mockReturnValue(exec([{ rows: [], total: [] }]));

    await service.list(
      {
        page: 1,
        limit: 10,
        status: TransactionStatusEnum.PAID,
        method: PaymentMethodEnum.CARD,
        from: '2026-12-01',
        to: '2026-12-15',
        search: 'ada (vip)',
      },
      now,
    );

    const pipeline = transactions.aggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toEqual({
      status: TransactionStatusEnum.PAID,
      method: PaymentMethodEnum.CARD,
      createdAt: {
        $gte: new Date('2026-11-30T23:00:00.000Z'),
        $lt: new Date('2026-12-15T23:00:00.000Z'),
      },
    });
    const search = pipeline.find(
      (stage: { $match?: { $or?: unknown } }) => stage.$match?.$or,
    );
    expect(search.$match.$or[2]['customer.fullName'].$regex).toBe(
      'ada \\(vip\\)',
    );
  });

  it.each([
    [TransactionRangeEnum.LAST_7_DAYS, '2026-12-08T23:00:00.000Z'],
    [TransactionRangeEnum.LAST_30_DAYS, '2026-11-15T23:00:00.000Z'],
  ])('%s counts today as one of the days', async (range, start) => {
    const { service, transactions } = build();
    transactions.aggregate.mockReturnValue(exec([{ rows: [], total: [] }]));

    await service.list({ page: 1, limit: 10, range, from: '2020-01-01' }, now);

    expect(transactions.aggregate.mock.calls[0][0][0].$match.createdAt).toEqual(
      {
        $gte: new Date(start),
      },
    );
  });
});

describe('AdminTransactionService.getOne', () => {
  it('404s for a missing or malformed id', async () => {
    const { service, transactions } = build();
    transactions.findById.mockReturnValue({ lean: () => exec(null) });

    await expect(service.getOne('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.getOne(new Types.ObjectId().toString()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('returns the transaction with its customer', async () => {
    const { service, transactions, users } = build();
    const tx = {
      _id: new Types.ObjectId(),
      reference: 'TXN-1',
      paymentReference: 'INV-1',
      order: new Types.ObjectId(),
      user: new Types.ObjectId(),
      amount: 100,
      currency: 'NGN',
      status: TransactionStatusEnum.PAID,
      method: PaymentMethodEnum.BANK_TRANSFER,
      createdAt: now,
    };
    transactions.findById.mockReturnValue({ lean: () => exec(tx) });
    users.findById.mockReturnValue({
      select: () => ({
        lean: () =>
          exec({ _id: tx.user, fullName: 'Ada Obi', phoneNumber: '+234' }),
      }),
    });

    const details = await service.getOne(tx._id.toString());

    expect(details).toMatchObject({
      reference: 'TXN-1',
      method: PaymentMethodEnum.BANK_TRANSFER,
      customer: { name: 'Ada Obi', phoneNumber: '+234' },
      bookings: [],
    });
  });
});

describe('AdminTransactionService.exportCsv', () => {
  it('writes the design columns, Lagos dates and joined booking ids', async () => {
    const { service, transactions } = build();
    transactions.aggregate.mockReturnValue(
      exec([
        {
          _id: new Types.ObjectId(),
          reference: 'TXN-1',
          paymentReference: 'INV-1',
          amount: 352500,
          method: PaymentMethodEnum.CARD,
          status: TransactionStatusEnum.PAID,
          paidAt: new Date('2026-12-15T09:42:00.000Z'),
          createdAt: now,
          customer: { _id: new Types.ObjectId(), fullName: 'Obi, Ada' },
          bookingRefs: ['ORD-A', 'ORD-B'],
        },
      ]),
    );

    const csv = await service.exportCsv({}, now);

    expect(csv.filename).toBe('transactions-2026-12-15.csv');
    expect(csv.rows).toBe(1);
    const [header, row] = csv.content.replace('\uFEFF', '').split('\r\n');
    expect(header).toBe(
      'Transaction ID,Customer Name,Booking ID,Amount,Payment Method,Payment Reference,Payment Status,Transaction Date',
    );
    expect(row).toBe(
      'TXN-1,"Obi, Ada",ORD-A; ORD-B,352500,Card,INV-1,Paid,2026-12-15 10:42',
    );
    expect(csv.content.startsWith('\uFEFF')).toBe(true);
  });
});
