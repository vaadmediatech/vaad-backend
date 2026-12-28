import { NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { FileService } from 'src/file/service/file.service';
import {
  BookingPaymentStatusEnum,
  BookingTabEnum,
} from '../dto/admin-booking.dto';
import { BookingPeriodEnum, OrderStatusEnum } from '../enum/order.enum';
import { PaymentStatusEnum } from '../enum/payment.enum';
import { Booking } from '../schema/booking.schema';
import { CampaignImage } from '../schema/campaign-image.schema';
import { PartnerLinkService } from './partner-link.service';
import {
  PaymentMethodEnum,
  TransactionStatusEnum,
} from 'src/transaction/enum/transaction.enum';
import { Transaction } from 'src/transaction/schema/transaction.schema';
import {
  AdminBookingService,
  boardSize,
  expiresInDays,
  paymentStatusOf,
} from './admin-booking.service';

jest.mock('src/file/service/file.service', () => ({ FileService: class {} }));

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-14T12:00:00+01:00');
const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

function build() {
  const bookings = {
    aggregate: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
  };
  const files = {
    toReadableUrls: jest.fn((urls: string[]) =>
      Promise.resolve(urls.map((url) => `${url}?signed`)),
    ),
  };
  const transactions = {
    find: jest.fn(() => ({
      select: () => ({ sort: () => ({ lean: () => exec([]) }) }),
    })),
  };
  const partnerLinks = {
    accountIdOf: jest.fn().mockResolvedValue(null),
  };
  const service = new AdminBookingService(
    bookings as unknown as Model<Booking>,
    files as unknown as FileService,
    transactions as unknown as Model<Transaction>,
    {
      exists: () => ({ exec: jest.fn().mockResolvedValue(null) }),
    } as unknown as Model<CampaignImage>,
    partnerLinks as unknown as PartnerLinkService,
  );
  return { service, bookings, files, transactions, partnerLinks };
}

describe('table helpers', () => {
  it('shows a board size like the design', () => {
    expect(boardSize({ width: 48, height: 12, dimension: 'feet' })).toBe(
      '48x12 ft',
    );
    expect(boardSize({ size: '6 sheet' })).toBe('6 sheet');
    expect(boardSize({ width: 3 })).toBeNull();
    expect(boardSize(null)).toBeNull();
  });

  it('counts days until the campaign ends', () => {
    expect(expiresInDays({ endDate: new Date(+now + 3 * DAY) }, now)).toBe(3);
    expect(expiresInDays({ endDate: new Date(+now - DAY) }, now)).toBe(0);
    expect(
      expiresInDays(
        {
          startDate: new Date('2026-12-20T00:00:00+01:00'),
          durationInMonths: 1,
        },
        now,
      ),
    ).toBe(37);
    expect(expiresInDays({}, now)).toBeNull();
  });

  it('is paid only once the payment is completed', () => {
    expect(paymentStatusOf(PaymentStatusEnum.COMPLETED)).toBe(
      BookingPaymentStatusEnum.PAID,
    );
    expect(paymentStatusOf(PaymentStatusEnum.PENDING)).toBe(
      BookingPaymentStatusEnum.AWAITING_PAYMENT,
    );
    expect(paymentStatusOf(undefined)).toBe(
      BookingPaymentStatusEnum.AWAITING_PAYMENT,
    );
  });
});

describe('AdminBookingService.getChart', () => {
  it('lists every day of the month, 0 where nothing was booked', async () => {
    const { service, bookings } = build();
    bookings.aggregate.mockReturnValue(
      exec([
        { _id: new Date('2026-12-04T23:00:00Z'), count: 3 },
        { _id: new Date('2026-12-13T23:00:00Z'), count: 2 },
      ]),
    );

    const chart = await service.getChart(BookingPeriodEnum.MONTH, now);

    expect(chart.from).toBe('2026-12-01');
    expect(chart.to).toBe('2026-12-31');
    expect(chart.points).toHaveLength(31);
    expect(chart.points[4]).toEqual({ date: '2026-12-05', count: 3 });
    expect(chart.points[13]).toEqual({ date: '2026-12-14', count: 2 });
    expect(chart.points[0].count).toBe(0);
    expect(chart.total).toBe(5);

    const [[match]] = bookings.aggregate.mock.calls[0];
    expect(match.$match.createdAt.$gte).toEqual(
      new Date('2026-11-30T23:00:00Z'),
    );
  });

  it('starts the week on Monday', async () => {
    const { service, bookings } = build();
    bookings.aggregate.mockReturnValue(exec([]));

    const chart = await service.getChart(BookingPeriodEnum.WEEK, now);

    expect(chart.points.map((point) => point.date)).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]);
  });

  it('groups the year by month', async () => {
    const { service, bookings } = build();
    bookings.aggregate.mockReturnValue(
      exec([{ _id: new Date('2026-11-30T23:00:00Z'), count: 7 }]),
    );

    const chart = await service.getChart(BookingPeriodEnum.YEAR, now);

    expect(chart.points).toHaveLength(12);
    expect(chart.points[0].date).toBe('2026-01-01');
    expect(chart.points[11]).toEqual({ date: '2026-12-01', count: 7 });
    const [, group] = bookings.aggregate.mock.calls[0][0];
    expect(group.$group._id.$dateTrunc.unit).toBe('month');
  });
});

describe('AdminBookingService.list', () => {
  const row = {
    _id: new Types.ObjectId(),
    reference: 'ORD-0012',
    status: OrderStatusEnum.RESERVED,
    startDate: new Date('2026-12-20T00:00:00+01:00'),
    endDate: new Date('2027-01-20T00:00:00+01:00'),
    amount: 560_000,
    createdAt: now,
    customer: {
      _id: new Types.ObjectId(),
      fullName: 'Sarah Smith',
      email: 's@x.com',
    },
    board: {
      _id: new Types.ObjectId(),
      mediaType: 'Static Billboard',
      width: 48,
      height: 12,
      dimension: 'feet',
    },
    order: { _id: new Types.ObjectId(), status: PaymentStatusEnum.PENDING },
  };

  it('returns table rows in pages', async () => {
    const { service, bookings } = build();
    bookings.aggregate.mockReturnValue(
      exec([{ rows: [row], total: [{ count: 23 }] }]),
    );

    const page = await service.list({ page: 2, limit: 10 }, now);

    expect(page).toMatchObject({
      count: 23,
      limit: 10,
      totalPages: 3,
      currentPage: 2,
      nextPage: 3,
    });
    expect(page.foundItems[0]).toMatchObject({
      reference: 'ORD-0012',
      customer: { name: 'Sarah Smith', email: 's@x.com' },
      mediaType: 'Static Billboard',
      size: '48x12 ft',
      expiresInDays: 37,
      paymentStatus: BookingPaymentStatusEnum.AWAITING_PAYMENT,
      bookingStatus: OrderStatusEnum.RESERVED,
      renewal: false,
    });

    const pipeline = bookings.aggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toEqual({ renewal: { $ne: true } });
    const facet = pipeline.at(-1).$facet;
    expect(facet.rows).toEqual([{ $skip: 10 }, { $limit: 10 }]);
  });

  it('applies the tab, filters and search', async () => {
    const { service, bookings } = build();
    bookings.aggregate.mockReturnValue(exec([{ rows: [], total: [] }]));

    const page = await service.list(
      {
        page: 1,
        limit: 10,
        tab: BookingTabEnum.RENEWED,
        status: OrderStatusEnum.PENDING,
        paymentStatus: BookingPaymentStatusEnum.PAID,
        mediaType: 'Static Billboard',
        from: '2026-12-01',
        to: '2026-12-14',
        search: 'sarah (vip)',
      },
      now,
    );

    expect(page).toMatchObject({ count: 0, totalPages: 0, nextPage: null });
    const pipeline = bookings.aggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toEqual({
      renewal: true,
      status: OrderStatusEnum.PENDING,
      // Whole days in Lagos (UTC+1), the "to" day included.
      createdAt: {
        $gte: new Date('2026-11-30T23:00:00.000Z'),
        $lt: new Date('2026-12-14T23:00:00.000Z'),
      },
    });
    const joined = pipeline.at(-2).$match;
    expect(joined['board.mediaType']).toBe('Static Billboard');
    expect(joined['order.status']).toBe(PaymentStatusEnum.COMPLETED);
    // Search text is matched literally, not as a pattern.
    expect(joined.$or[1]['customer.fullName'].$regex).toBe('sarah \\(vip\\)');
  });
});

describe('AdminBookingService.getOne', () => {
  it('returns the booking with signed photo and artwork links', async () => {
    const { service, bookings } = build();
    const orderId = new Types.ObjectId();
    bookings.findById.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      lean: () =>
        exec({
          _id: new Types.ObjectId(),
          reference: 'ORD-1',
          status: OrderStatusEnum.PENDING,
          startDate: new Date('2026-12-20T00:00:00+01:00'),
          endDate: new Date('2027-01-20T00:00:00+01:00'),
          durationInMonths: 1,
          amount: 560_000,
          user: { _id: new Types.ObjectId(), fullName: 'Sarah Smith' },
          billboard: {
            _id: new Types.ObjectId(),
            productType: 'Gantry',
            locationAddress: 'Lagos, Nigeria',
            state: 'Lagos',
            photos: ['https://bucket/photo.png'],
          },
          order: {
            _id: orderId,
            brandName: 'VAAD Limited',
            documents: ['https://bucket/art.pdf'],
            status: PaymentStatusEnum.PENDING,
            totalAmount: 658_000,
          },
        }),
    });
    bookings.find.mockReturnValue({
      select: () => ({
        lean: () =>
          exec([
            {
              _id: new Types.ObjectId(),
              reference: 'ORD-2',
              status: OrderStatusEnum.PENDING,
            },
          ]),
      }),
    });

    const booking = await service.getOne(String(new Types.ObjectId()), now);

    expect(booking.customer?.name).toBe('Sarah Smith');
    expect(booking.board?.location).toBe('Lagos, Nigeria');
    // No Media Partner ID on this board: nothing to link to.
    expect(booking.board?.mediaPartnerId).toBeNull();
    expect(booking.board?.photos).toEqual(['https://bucket/photo.png?signed']);
    expect(booking.order?.documents).toEqual(['https://bucket/art.pdf?signed']);
    expect(booking.order?.paymentStatus).toBe(
      BookingPaymentStatusEnum.AWAITING_PAYMENT,
    );
    expect(booking.order?.otherBookings).toEqual([
      expect.objectContaining({ reference: 'ORD-2' }),
    ]);
    expect(bookings.find.mock.calls[0][0].order).toBe(orderId.toString());
    expect(booking.cancellation).toBeNull();
    // A PENDING booking: the tracker's empty state.
    expect(booking.deploymentTracker.available).toBe(false);
    expect(booking.payment).toEqual({
      status: BookingPaymentStatusEnum.AWAITING_PAYMENT,
      method: null,
      transactionId: null,
      paidAt: null,
    });
  });

  it.each([
    ['CUSTOMER', 'CUSTOMER'],
    // Cancelled before the role was kept: only admins could cancel then.
    [undefined, 'ADMIN'],
  ])('says who cancelled (%s -> %s)', async (role, expected) => {
    const { service, bookings } = build();
    bookings.findById.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      lean: () =>
        exec({
          _id: new Types.ObjectId(),
          reference: 'ORD-1',
          status: OrderStatusEnum.CANCELLED,
          cancelledAt: now,
          cancellationReason: 'CUSTOMER_REQUESTED',
          ...(role ? { cancelledByRole: role } : {}),
          user: null,
          billboard: null,
          order: null,
        }),
    });

    const booking = await service.getOne(String(new Types.ObjectId()), now);

    expect(booking.cancellation?.cancelledByRole).toBe(expected);
  });

  it('shows the paid transaction as Payment Method and Transaction ID', async () => {
    const { service, bookings, transactions } = build();
    const paidAt = new Date('2026-12-10T10:00:00Z');
    bookings.findById.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      lean: () =>
        exec({
          _id: new Types.ObjectId(),
          reference: 'ORD-1',
          order: {
            _id: new Types.ObjectId(),
            status: PaymentStatusEnum.COMPLETED,
          },
        }),
    });
    bookings.find.mockReturnValue({
      select: () => ({ lean: () => exec([]) }),
    });
    transactions.find.mockReturnValue({
      select: () => ({
        sort: () => ({
          lean: () =>
            exec([
              { reference: 'TXN-2', status: TransactionStatusEnum.FAILED },
              {
                reference: 'TXN-1',
                status: TransactionStatusEnum.PAID,
                method: PaymentMethodEnum.CARD,
                paidAt,
              },
            ]),
        }),
      }),
    });

    const booking = await service.getOne(String(new Types.ObjectId()), now);

    expect(booking.payment).toEqual({
      status: BookingPaymentStatusEnum.PAID,
      method: PaymentMethodEnum.CARD,
      transactionId: 'TXN-1',
      paidAt,
    });
  });

  it('404s for a missing or malformed id', async () => {
    const { service, bookings } = build();
    bookings.findById.mockReturnValue({
      populate: jest.fn().mockReturnThis(),
      lean: () => exec(null),
    });

    await expect(service.getOne(String(new Types.ObjectId()))).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.getOne('nope')).rejects.toThrow(NotFoundException);
  });
});
