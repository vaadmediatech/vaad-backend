jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import {
  BookingCancellationReasonEnum,
  CancelledByEnum,
  DeploymentStatusEnum,
  OrderStatusEnum,
} from 'src/order/enum/order.enum';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { TransactionStatusEnum } from 'src/transaction/enum/transaction.enum';
import {
  CampaignStateEnum,
  campaignStateOf,
  REPORT_IMAGE_CAPTION,
  UserBookingService,
} from './user-booking.service';

const NOW = new Date('2026-11-01T10:00:00.000Z');
const userId = new Types.ObjectId();
const bookingId = new Types.ObjectId();
const orderId = new Types.ObjectId();
const boardId = new Types.ObjectId();

const chain = (value: unknown) => {
  const q: Record<string, jest.Mock> = {};
  for (const name of ['select', 'sort', 'populate', 'lean']) {
    q[name] = jest.fn(() => q);
  }
  q.exec = jest.fn(() => Promise.resolve(value));
  return q;
};

function booking(overrides: Record<string, unknown> = {}) {
  return {
    _id: bookingId,
    reference: 'ORD-00124',
    status: OrderStatusEnum.PENDING,
    startDate: new Date('2026-11-05T00:00:00.000Z'),
    durationInMonths: 3,
    amount: 500000,
    createdAt: new Date('2026-10-31T09:12:00.000Z'),
    billboard: {
      _id: boardId,
      mediaType: 'Digital Billboard',
      productType: 'Unipole',
      width: 48,
      height: 12,
      dimension: 'feet',
      city: 'Lekki',
      state: 'Lagos',
      photos: [],
    },
    order: {
      _id: orderId,
      reference: 'INV-1',
      brandName: 'VAAD Limited',
      industry: 'Food & Beverage',
      campaignObjective: 'Brand Awareness',
      documents: ['https://bucket.s3.amazonaws.com/doc/brief.doc'],
      discount: '100000',
      status: PaymentStatusEnum.COMPLETED,
      subtotal: 500000,
      serviceFee: 0,
      vat: 50000,
      totalAmount: 450000,
    },
    ...overrides,
  };
}

function build(row: unknown = booking()) {
  const bookings = {
    findOne: jest.fn(() => chain(row)),
    aggregate: jest.fn(() => chain([])),
  };
  const transactions = {
    find: jest.fn(() =>
      chain([
        {
          reference: 'TXN-123456',
          method: 'card',
          status: TransactionStatusEnum.PAID,
          paidAt: NOW,
        },
      ]),
    ),
  };
  const fileService = {
    toReadableUrls: jest.fn((urls: string[]) =>
      Promise.resolve(urls.map((url) => `${url}?signed`)),
    ),
    toStoredUrls: jest.fn((urls: string[]) =>
      urls.map((url) => url.split('?')[0]),
    ),
    toDownloadUrls: jest.fn((urls: string[], names: string[]) =>
      Promise.resolve(urls.map((url, i) => `${url}?download=${names[i]}`)),
    ),
    findStored: jest.fn(() =>
      Promise.resolve({
        name: 'Document example.doc',
        size: 5976883,
        contentType: 'application/msword',
      }),
    ),
  };
  const orderService = { cancelByCustomer: jest.fn(() => Promise.resolve()) };
  const campaignReports = { getReport: jest.fn() };
  const service = new UserBookingService(
    bookings as never,
    transactions as never,
    fileService as never,
    orderService as never,
    campaignReports as never,
  );
  return { service, bookings, orderService, campaignReports };
}

describe('UserBookingService', () => {
  it('counts the four cards from the status groups', async () => {
    const { service, bookings } = build();
    bookings.aggregate.mockReturnValueOnce(
      chain([
        { _id: OrderStatusEnum.PENDING, count: 2 },
        { _id: OrderStatusEnum.CHECKING, count: 1 },
        { _id: OrderStatusEnum.RESERVED, count: 1 },
        { _id: OrderStatusEnum.CONFIRMED, count: 5 },
        { _id: OrderStatusEnum.CANCELLED, count: 3 },
      ]),
    );
    await expect(service.getStats(String(userId))).resolves.toEqual({
      totalBookings: 12,
      pendingConfirmation: 4,
      confirmed: 5,
      cancelled: 3,
    });
  });

  it('shows a pending paid booking with Cancel available', async () => {
    const { service, bookings } = build();
    const details = await service.getOne(
      String(userId),
      String(bookingId),
      NOW,
    );
    expect(bookings.findOne).toHaveBeenCalledWith({
      _id: String(bookingId),
      user: String(userId),
    });
    expect(details).toMatchObject({
      reference: 'ORD-00124',
      paymentStatus: 'PAID',
      campaign: { status: 'NOT_LIVE', label: 'Not Live' },
      cancellation: null,
      brand: {
        brandName: 'VAAD Limited',
        artworks: [{ name: 'Document example.doc', size: 5976883 }],
      },
      billboard: { productName: 'Unipole', size: '48x12 ft' },
      payment: {
        discount: 100000,
        totalAmount: 450000,
        method: 'card',
        transactionId: 'TXN-123456',
      },
      actions: {
        canTrack: false,
        canCancel: true,
        canRenew: false,
        canPay: false,
      },
      renewWith: null,
    });
  });

  it('lets an unpaid booking be paid until its start day ends', async () => {
    const base = booking();
    const { service } = build(
      booking({
        order: { ...base.order, status: PaymentStatusEnum.PENDING },
      }),
    );
    const details = await service.getOne(
      String(userId),
      String(bookingId),
      NOW,
    );
    expect(details.paymentStatus).toBe('AWAITING_PAYMENT');
    expect(details.actions.canPay).toBe(true);
  });

  it('offers tracking, report and renewal once live', async () => {
    const { service } = build(
      booking({
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.LIVE,
        deploymentHistory: [{ status: DeploymentStatusEnum.LIVE, at: NOW }],
      }),
    );
    const details = await service.getOne(
      String(userId),
      String(bookingId),
      NOW,
    );
    expect(details.campaign).toMatchObject({ status: 'LIVE', liveAt: NOW });
    expect(details.actions).toMatchObject({
      canTrack: true,
      canViewReport: true,
      canRenew: true,
      canCancel: false,
    });
    expect(details.renewWith).toMatchObject({
      billboardId: boardId,
      durationInMonths: 3,
    });
  });

  it('says who cancelled and why', async () => {
    const { service } = build(
      booking({
        status: OrderStatusEnum.CANCELLED,
        cancelledAt: NOW,
        cancellationReason: BookingCancellationReasonEnum.CUSTOMER_REQUESTED,
        cancellationNote: 'Dates changed',
        cancelledByRole: CancelledByEnum.CUSTOMER,
      }),
    );
    const details = await service.getOne(
      String(userId),
      String(bookingId),
      NOW,
    );
    expect(details.cancellation).toEqual({
      cancelledAt: NOW,
      cancelledBy: 'CUSTOMER',
      reason: 'CUSTOMER_REQUESTED',
      reasonLabel: 'Dates changed',
      note: 'Dates changed',
    });
    expect(details.campaign.status).toBe('CANCELLED');
  });

  it('treats older cancellations as by an admin', async () => {
    const { service } = build(
      booking({
        status: OrderStatusEnum.CANCELLED,
        cancellationReason: BookingCancellationReasonEnum.BOARD_UNAVAILABLE,
      }),
    );
    const details = await service.getOne(
      String(userId),
      String(bookingId),
      NOW,
    );
    expect(details.cancellation).toMatchObject({
      cancelledBy: 'ADMIN',
      reasonLabel: 'Board unavailable',
    });
  });

  it('404s for another customer or a bad id', async () => {
    const { service } = build(null);
    await expect(
      service.getOne(String(userId), String(bookingId)),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getOne(String(userId), 'nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('tracks a confirmed campaign with planned dates and buttons', async () => {
    const at = new Date('2026-10-31T12:00:00.000Z');
    const { service } = build(
      booking({
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.DISPATCH_TO_SITE,
        deploymentHistory: [
          { status: DeploymentStatusEnum.AWAITING_DEPLOYMENT, at },
          { status: DeploymentStatusEnum.DISPATCH_TO_SITE, at },
        ],
      }),
    );
    const tracker = await service.track(String(userId), String(bookingId));
    expect(tracker).toMatchObject({
      available: true,
      canViewReport: false,
      canRenew: true,
      renewWith: { billboardId: boardId, durationInMonths: 3 },
      progress: { step: 2, total: 6 },
    });
    expect(tracker.stages.map((stage) => stage.state)).toEqual([
      'COMPLETED',
      'CURRENT',
      'UPCOMING',
      'UPCOMING',
      'UPCOMING',
      'UPCOMING',
    ]);
    const start = new Date('2026-11-05T00:00:00.000Z');
    expect(tracker.stages[1]).toMatchObject({ date: at, expectedDate: start });
    expect(tracker.stages[3]).toMatchObject({
      date: null,
      expectedDate: start,
    });
    expect(tracker.stages[5].expectedDate).toEqual(expect.any(Date));
    expect(tracker.stages[5].expectedDate).not.toEqual(start);
  });

  it('has no tracker until confirmed', async () => {
    const { service } = build();
    await expect(
      service.track(String(userId), String(bookingId)),
    ).resolves.toMatchObject({
      available: false,
      canViewReport: false,
      canRenew: false,
      renewWith: null,
      stages: [],
      progress: null,
    });
  });

  it('cancels through OrderService and returns the details', async () => {
    const { service, orderService } = build();
    await service.cancel(String(userId), String(bookingId), {
      reason: BookingCancellationReasonEnum.TIMELINE_CHANGED,
    });
    expect(orderService.cancelByCustomer).toHaveBeenCalledWith(
      String(bookingId),
      String(userId),
      {
        reason: BookingCancellationReasonEnum.TIMELINE_CHANGED,
        note: undefined,
      },
    );
  });

  it('hides admin-only report fields', async () => {
    const { service, campaignReports } = build(
      booking({
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.LIVE,
      }),
    );
    campaignReports.getReport.mockResolvedValueOnce({
      bookingId,
      reference: 'ORD-00124',
      bookingStatus: OrderStatusEnum.CONFIRMED,
      campaign: {
        bookingPeriod: { startDate: NOW, endDate: NOW },
        bookingDate: NOW,
        campaignStatus: DeploymentStatusEnum.LIVE,
        boardId,
        boardType: 'Digital Billboard - Unipole',
        boardLocation: 'Lekki, Lagos',
        partnerId: 'VAAD-P-1',
        mediaPartnerId: new Types.ObjectId(),
      },
      nextAction: 'COMPLETE',
      canGoLive: false,
      images: [
        {
          id: 'i1',
          url: 'https://b.s3.amazonaws.com/image/live.jpg?signed',
          note: null,
          label: 'Digital Billboard - Unipole',
          source: 'ADMIN',
          createdAt: NOW,
        },
      ],
      partnerImages: [],
    });
    const report = await service.report(String(userId), String(bookingId));
    expect(report).not.toHaveProperty('nextAction');
    expect(report).not.toHaveProperty('partnerImages');
    expect(report.campaign).not.toHaveProperty('partnerId');
    expect(report.available).toBe(true);
    expect(report.images).toEqual([
      {
        id: 'i1',
        url: 'https://b.s3.amazonaws.com/image/live.jpg?signed',
        downloadUrl:
          'https://b.s3.amazonaws.com/image/live.jpg?download=ORD-00124-1.jpg',
        label: 'Digital Billboard - Unipole',
        caption: REPORT_IMAGE_CAPTION,
        note: null,
        createdAt: NOW,
      },
    ]);
  });
});

describe('campaignStateOf', () => {
  it.each([
    [OrderStatusEnum.PENDING, undefined, CampaignStateEnum.NOT_LIVE],
    [
      OrderStatusEnum.CONFIRMED,
      DeploymentStatusEnum.INSTALLATION_ONGOING,
      CampaignStateEnum.NOT_LIVE,
    ],
    [
      OrderStatusEnum.CONFIRMED,
      DeploymentStatusEnum.MONITORING,
      CampaignStateEnum.LIVE,
    ],
    [
      OrderStatusEnum.CONFIRMED,
      DeploymentStatusEnum.COMPLETED,
      CampaignStateEnum.EXPIRED,
    ],
    [OrderStatusEnum.CANCELLED, undefined, CampaignStateEnum.CANCELLED],
  ])('%s / %s is %s', (status, deploymentStatus, expected) => {
    expect(campaignStateOf({ status, deploymentStatus })).toBe(expected);
  });
});
