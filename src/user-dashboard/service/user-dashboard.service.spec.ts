import { NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { UserNotificationTypeEnum } from 'src/notification/enum/user-notification.enum';
import { UserNotificationService } from 'src/notification/service/user-notification.service';
import {
  DeploymentStatusEnum,
  OrderStatusEnum,
} from 'src/order/enum/order.enum';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { FeePayerEnum } from 'src/pricing/enum/pricing.enum';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import { User } from 'src/users/schema/users.schema';
import { payableUntil, UserDashboardService } from './user-dashboard.service';
import { UserReminderService } from './user-reminder.service';

// @nestjs/schedule ships as ESM only, which Jest cannot load here.
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));
jest.mock('src/order/service/admin-booking.service', () => ({
  paymentStatusOf: (status?: string) =>
    status === 'COMPLETED'
      ? 'PAID'
      : status === 'REFUNDED'
        ? 'REFUNDED'
        : 'AWAITING_PAYMENT',
}));

const ME = new Types.ObjectId().toString();
const NOW = new Date('2026-11-04T10:00:00Z'); // 11:00 in Lagos
const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

/** A chainable query that resolves to value. */
function query<T>(value: T) {
  const q = {
    sort: jest.fn(() => q),
    skip: jest.fn(() => q),
    limit: jest.fn(() => q),
    select: jest.fn(() => q),
    populate: jest.fn(() => q),
    lean: jest.fn(() => q),
    exec: jest.fn(() => Promise.resolve(value)),
  };
  return q;
}

function build({
  orders = [] as Record<string, unknown>[],
  bookingFinds = [] as Record<string, unknown>[][],
  order = null as Record<string, unknown> | null,
  counts = [0, 0, 0, 0],
} = {}) {
  const bookingsModel = {
    countDocuments: jest.fn<ReturnType<typeof exec>, [Record<string, any>]>(),
    find: jest.fn<ReturnType<typeof query>, [Record<string, any>]>(),
  };
  counts.forEach((c) =>
    bookingsModel.countDocuments.mockReturnValueOnce(exec(c)),
  );
  bookingsModel.countDocuments.mockReturnValue(exec(0));
  bookingFinds.forEach((rows) =>
    bookingsModel.find.mockReturnValueOnce(query(rows)),
  );
  bookingsModel.find.mockReturnValue(query([]));
  const ordersModel = {
    find: jest.fn(() => query(orders)),
    findOne: jest.fn(() => query(order)),
    distinct: jest.fn(() => exec([ME])),
  };
  const users = {
    findById: jest.fn(() => query({ fullName: 'John Doe', email: 'j@d.co' })),
  };
  const service = new UserDashboardService(
    bookingsModel as unknown as Model<Booking>,
    ordersModel as unknown as Model<Order>,
    users as unknown as Model<User>,
  );
  return { service, bookingsModel, ordersModel };
}

describe('payableUntil', () => {
  it('is the end of the start day in Lagos', () => {
    expect(payableUntil(new Date('2026-11-04T00:00:00+01:00'))).toEqual(
      new Date('2026-11-04T23:00:00Z'),
    );
  });
});

describe('UserDashboardService', () => {
  it('counts the four cards for this customer', async () => {
    const { service, bookingsModel } = build({ counts: [12, 3, 3, 4] });
    await expect(service.getStats(ME)).resolves.toEqual({
      totalBookings: 12,
      activeCampaigns: 3,
      pendingConfirmation: 3,
      completed: 4,
    });
    const filters = bookingsModel.countDocuments.mock.calls.map((c) => c[0]);
    expect(filters.every((f) => f.user === ME)).toBe(true);
    expect(filters[1].deploymentStatus.$nin).toContain(
      DeploymentStatusEnum.COMPLETED,
    );
  });

  it('shows the newest unpaid order that can still be paid', async () => {
    const fresh = new Types.ObjectId();
    const stale = new Types.ObjectId();
    const { service } = build({
      orders: [
        { _id: stale, bookingRef: 'OLD', totalAmount: 1, createdAt: NOW },
        {
          _id: fresh,
          bookingRef: 'VAAD-BK-0082',
          reference: 'INV-1',
          totalAmount: 450000,
          createdAt: NOW,
        },
      ],
      bookingFinds: [
        [
          // Started yesterday: can no longer be paid.
          { order: stale, startDate: new Date('2026-11-03T00:00:00+01:00') },
          // Starts today: payable until midnight Lagos (13 hours).
          { order: fresh, startDate: new Date('2026-11-04T00:00:00+01:00') },
        ],
      ],
    });
    const { outstandingPayment } = await service.getOutstandingPayment(ME, NOW);
    expect(outstandingPayment).toMatchObject({
      orderId: fresh,
      bookingRef: 'VAAD-BK-0082',
      amount: 450000,
      expiresInHours: 13,
      otherOutstanding: 0,
    });
  });

  it('has no outstanding payment without unpaid orders', async () => {
    const { service } = build();
    await expect(service.getOutstandingPayment(ME, NOW)).resolves.toEqual({
      outstandingPayment: null,
    });
  });

  it('picks the campaign ending soonest within 7 days, with a renewal start', async () => {
    const board = {
      _id: new Types.ObjectId(),
      productType: 'Lekki Phase 1 Billboard',
      mediaType: 'LED Billboard',
      city: 'Lekki',
      state: 'Lagos',
    };
    const { service } = build({
      bookingFinds: [
        [
          {
            _id: new Types.ObjectId(),
            reference: 'LATER',
            billboard: board,
            endDate: new Date('2026-11-10T22:59:00Z'),
          },
          {
            _id: new Types.ObjectId(),
            reference: 'SOON',
            billboard: board,
            endDate: new Date('2026-11-07T22:59:00Z'),
            durationInMonths: 3,
          },
          {
            _id: new Types.ObjectId(),
            reference: 'FAR',
            billboard: board,
            endDate: new Date('2026-12-30T00:00:00Z'),
          },
        ],
      ],
    });
    const { upcomingExpiration } = await service.getUpcomingExpiration(ME, NOW);
    expect(upcomingExpiration).toMatchObject({
      reference: 'SOON',
      name: 'Lekki Phase 1 Billboard',
      location: 'Lekki, Lagos',
      expiresInDays: 4,
      renewal: { startDate: '2026-11-07', durationInMonths: 3 },
      otherExpiring: 1,
    });
  });

  it('shows deployment progress over all six stages', async () => {
    const { service } = build({
      bookingFinds: [
        [
          {
            _id: new Types.ObjectId(),
            reference: 'ORD-1',
            billboard: null,
            deploymentStatus: DeploymentStatusEnum.LIVE,
            deploymentHistory: [{ status: DeploymentStatusEnum.LIVE, at: NOW }],
          },
        ],
      ],
      counts: [1],
    });
    const page = await service.getActiveCampaigns(ME, { page: 1, limit: 2 });
    const [campaign] = page.foundItems;
    expect(campaign.progress).toEqual({ step: 4, total: 6 });
    expect(campaign.deploymentLabel).toBe('Live');
    expect(campaign.stages.map((s) => s.state)).toEqual([
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'CURRENT',
      'UPCOMING',
      'UPCOMING',
    ]);
    expect(campaign.stages[3].date).toBe(NOW);
  });

  it('builds the invoice, hiding a fee the platform absorbs', async () => {
    const orderId = new Types.ObjectId();
    const { service, ordersModel } = build({
      order: {
        _id: orderId,
        reference: 'INV-1',
        bookingRef: 'VAAD-BK-0082',
        createdAt: NOW,
        status: PaymentStatusEnum.PENDING,
        subtotal: 25100,
        serviceFee: 2510,
        serviceFeePaidBy: FeePayerEnum.PLATFORM,
        vat: 2570.3,
        totalAmount: 27670,
      },
      bookingFinds: [
        [
          {
            _id: new Types.ObjectId(),
            reference: 'ORD-1',
            status: OrderStatusEnum.PENDING,
            startDate: new Date('2026-11-05T00:00:00+01:00'),
            durationInMonths: 3,
            amount: 5500,
            billboard: {
              _id: new Types.ObjectId(),
              mediaType: 'LED Billboard',
            },
          },
        ],
      ],
    });
    const invoice = await service.getInvoice(ME, String(orderId), NOW);
    expect(ordersModel.findOne).toHaveBeenCalledWith({
      _id: String(orderId),
      userId: ME,
    });
    expect(invoice).toMatchObject({
      invoiceNumber: 'INV-1',
      paymentStatus: 'AWAITING_PAYMENT',
      canPay: true,
      serviceFee: 0,
      vatRate: 7.5,
      total: 27670,
      billTo: { name: 'John Doe' },
      dueAt: new Date('2026-11-05T23:00:00Z'),
    });
    expect(invoice.items[0]).toMatchObject({
      name: 'LED Billboard',
      amount: 5500,
    });
  });

  it("404s another customer's invoice", async () => {
    const { service } = build();
    await expect(
      service.getInvoice(ME, String(new Types.ObjectId()), NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('UserReminderService', () => {
  it('reminds once about a day-old unpaid order and an expiring campaign', async () => {
    const orderId = new Types.ObjectId();
    const bookingId = new Types.ObjectId();
    const { service: dashboard, ordersModel } = build({
      orders: [
        {
          _id: orderId,
          userId: ME,
          bookingRef: 'VAAD-BK-0082',
          totalAmount: 450000,
          createdAt: new Date('2026-11-02T10:00:00Z'),
        },
      ],
      bookingFinds: [
        // payableOrders' unpaid bookings, then expiringCampaigns' rows.
        [{ order: orderId, startDate: new Date('2026-11-20T00:00:00+01:00') }],
        [
          {
            _id: bookingId,
            user: ME,
            reference: 'ORD-1',
            billboard: { productType: 'Allen Avenue Billboard' },
            endDate: new Date('2026-11-09T09:00:00Z'),
          },
        ],
      ],
    });
    const remind = jest.fn().mockResolvedValue(true);
    const reminders = new UserReminderService(
      ordersModel as unknown as Model<Order>,
      dashboard,
      { remind } as unknown as UserNotificationService,
    );

    await expect(reminders.paymentReminders(NOW)).resolves.toBe(1);
    await expect(reminders.expiringReminders(NOW)).resolves.toBe(1);

    expect(remind).toHaveBeenCalledWith(
      expect.objectContaining({
        type: UserNotificationTypeEnum.PAYMENT_REMINDER,
        message:
          'You have an outstanding payment of ₦450,000 for booking VAAD-BK-0082.',
        dedupeKey: `payment-reminder:${String(orderId)}`,
      }),
    );
    expect(remind).toHaveBeenCalledWith(
      expect.objectContaining({
        type: UserNotificationTypeEnum.CAMPAIGN_EXPIRING,
        message:
          'Your campaign on Allen Avenue Billboard (ORD-1) will expire in 5 days, on 9 November 2026. Renew now to continue.',
        dedupeKey: `campaign-expiring:${String(bookingId)}`,
      }),
    );
  });
});
