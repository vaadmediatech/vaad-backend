import { Model } from 'mongoose';
import { BoardStatsService } from 'src/billboard/service/board-stats.service';
import {
  DeploymentStatusEnum,
  OrderStatusEnum,
} from 'src/order/enum/order.enum';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import { DashboardSnapshot } from '../schema/dashboard-snapshot.schema';
import {
  AttentionTypeEnum,
  DEPLOYMENT_PROGRESS,
  DashboardService,
  metric,
} from './dashboard.service';
import { Billboard } from 'src/billboard/schema/billboard.schema';
import { BillBoardApprovalEnum } from 'src/billboard/enum/billboard.enum';
import { PaymentType } from 'src/order/enum/payment.enum';

// @nestjs/schedule ships as ESM only, which Jest cannot load here.
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

/** Bookings counted per call: [live, pending] now, then a week ago. */
function build({
  counts,
  revenue,
  snapshot,
}: {
  counts: number[];
  revenue: number[];
  snapshot: unknown;
}) {
  const bookings = { countDocuments: jest.fn() };
  counts.forEach((n) => bookings.countDocuments.mockReturnValueOnce(exec(n)));
  const orders = { aggregate: jest.fn() };
  revenue.forEach((total) =>
    orders.aggregate.mockReturnValueOnce(exec(total ? [{ total }] : [])),
  );
  const snapshots = {
    findById: jest.fn().mockReturnValue({ lean: () => exec(snapshot) }),
    updateOne: jest.fn().mockReturnValue(exec({})),
  };
  const boards = { countDocuments: jest.fn() };
  const boardStats = {
    getStats: jest.fn().mockResolvedValue({
      total: { count: 248, lastWeekCount: 241, changePercent: 2.9 },
    }),
  };

  const service = new DashboardService(
    boardStats as unknown as BoardStatsService,
    bookings as unknown as Model<Booking>,
    orders as unknown as Model<Order>,
    snapshots as unknown as Model<DashboardSnapshot>,
    boards as unknown as Model<Billboard>,
  );
  return { service, bookings, orders, snapshots, boards };
}

describe('DashboardService.getSummary', () => {
  it('compares each card with last week’s snapshot', async () => {
    const { service, bookings } = build({
      counts: [34, 12],
      revenue: [8_400_000],
      snapshot: { activeCampaigns: 33, pendingBookings: 0, revenue: 8_000_000 },
    });

    await expect(service.getSummary()).resolves.toEqual({
      totalBillboards: {
        value: 248,
        lastWeekValue: 241,
        changePercent: 2.9,
      },
      activeCampaigns: { value: 34, lastWeekValue: 33, changePercent: 3 },
      pendingBookings: { value: 12, lastWeekValue: 0, changePercent: null },
      revenue: {
        value: 8_400_000,
        lastWeekValue: 8_000_000,
        changePercent: 5,
      },
    });
    // No snapshot fallback needed: only the current figures were counted.
    expect(bookings.countDocuments).toHaveBeenCalledTimes(2);
  });

  it('rebuilds last week from createdAt when there is no snapshot', async () => {
    const { service, bookings, orders } = build({
      counts: [10, 4, 8, 5],
      revenue: [500, 0],
      snapshot: null,
    });

    const summary = await service.getSummary();

    expect(summary.activeCampaigns).toEqual({
      value: 10,
      lastWeekValue: 8,
      changePercent: 25,
    });
    expect(summary.pendingBookings.lastWeekValue).toBe(5);
    expect(summary.revenue).toEqual({
      value: 500,
      lastWeekValue: 0,
      changePercent: null,
    });

    const [, , [liveLastWeek], [pendingLastWeek]] =
      bookings.countDocuments.mock.calls;
    expect(liveLastWeek.deploymentStatus).toEqual({
      $in: [DeploymentStatusEnum.LIVE, DeploymentStatusEnum.MONITORING],
    });
    expect(pendingLastWeek.status).toBe(OrderStatusEnum.PENDING);
    expect(liveLastWeek.createdAt.$lte.getTime()).toBeLessThan(Date.now());
    expect(orders.aggregate.mock.calls[0][0][0].$match.status).toBe(
      PaymentStatusEnum.COMPLETED,
    );
  });

  it('snapshots the current figures once per day', async () => {
    const { service, snapshots } = build({
      counts: [3, 2],
      revenue: [100],
      snapshot: null,
    });

    await service.captureDailySnapshot();

    const [filter, update, options] = snapshots.updateOne.mock.calls[0];
    expect(filter._id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(update.$setOnInsert).toMatchObject({
      activeCampaigns: 3,
      pendingBookings: 2,
      revenue: 100,
    });
    expect(options).toEqual({ upsert: true });
  });
});

describe('DashboardService.getBookingStats', () => {
  it('shows the Bookings & Orders cards against last week', async () => {
    // [live, pending] now, then [all bookings, bookings made by a week ago].
    const { service, bookings } = build({
      counts: [34, 12, 120, 100],
      revenue: [8_400_000],
      snapshot: {
        activeCampaigns: 30,
        pendingBookings: 15,
        revenue: 8_000_000,
      },
    });

    await expect(service.getBookingStats()).resolves.toEqual({
      totalBookings: { value: 120, lastWeekValue: 100, changePercent: 20 },
      pendingBookings: { value: 12, lastWeekValue: 15, changePercent: -20 },
      liveCampaigns: { value: 34, lastWeekValue: 30, changePercent: 13.3 },
      totalRevenue: {
        value: 8_400_000,
        lastWeekValue: 8_000_000,
        changePercent: 5,
      },
    });

    const [, , [all], [byLastWeek]] = bookings.countDocuments.mock.calls;
    expect(all).toBeUndefined();
    expect(byLastWeek.createdAt.$lte.getTime()).toBeLessThan(Date.now());
  });
});

describe('metric', () => {
  it('rounds the change to one decimal', () => {
    expect(metric(84, 81).changePercent).toBe(3.7);
  });

  it('reports drops as negative', () => {
    expect(metric(5, 10).changePercent).toBe(-50);
  });
});

describe('DashboardService.getBookingOverview', () => {
  const withGroups = (groups: { _id: string | null; count: number }[]) => {
    const { service, bookings } = build({
      counts: [],
      revenue: [],
      snapshot: null,
    });
    Object.assign(bookings, {
      aggregate: jest.fn().mockReturnValue(exec(groups)),
    });
    return service;
  };

  it('splits bookings into confirmed, pending and other', async () => {
    const service = withGroups([
      { _id: OrderStatusEnum.CONFIRMED, count: 58 },
      { _id: OrderStatusEnum.PENDING, count: 12 },
      { _id: OrderStatusEnum.CANCELLED, count: 14 },
    ]);

    await expect(service.getBookingOverview()).resolves.toEqual({
      total: 84,
      confirmed: 58,
      pending: 12,
      other: 14,
    });
  });

  it('counts bookings with no status as other', async () => {
    const service = withGroups([
      { _id: OrderStatusEnum.PENDING, count: 2 },
      { _id: null, count: 1 },
    ]);

    await expect(service.getBookingOverview()).resolves.toEqual({
      total: 3,
      confirmed: 0,
      pending: 2,
      other: 1,
    });
  });

  it('returns zeros when there are no bookings', async () => {
    await expect(withGroups([]).getBookingOverview()).resolves.toEqual({
      total: 0,
      confirmed: 0,
      pending: 0,
      other: 0,
    });
  });
});

describe('DashboardService.getAttention', () => {
  const withCounts = (bookings: number, payments: number, boards: number) => {
    const built = build({ counts: [bookings], revenue: [], snapshot: null });
    Object.assign(built.orders, {
      countDocuments: jest.fn().mockReturnValue(exec(payments)),
    });
    built.boards.countDocuments.mockReturnValue(exec(boards));
    return built;
  };

  it('lists what is waiting, largest first', async () => {
    const { service, bookings, orders, boards } = withCounts(12, 5, 2);

    await expect(service.getAttention()).resolves.toEqual({
      totalItems: 3,
      items: [
        { type: AttentionTypeEnum.PENDING_BOOKINGS, count: 12 },
        { type: AttentionTypeEnum.PAYMENTS_AWAITING_VERIFICATION, count: 5 },
        { type: AttentionTypeEnum.BOARD_APPROVALS, count: 2 },
      ],
    });
    expect(bookings.countDocuments).toHaveBeenCalledWith({
      status: OrderStatusEnum.PENDING,
    });
    expect(
      (orders as unknown as { countDocuments: jest.Mock }).countDocuments,
    ).toHaveBeenCalledWith({
      paymentType: PaymentType.PAY_LATER,
      status: PaymentStatusEnum.PENDING,
    });
    expect(boards.countDocuments).toHaveBeenCalledWith({
      approvalStatus: BillBoardApprovalEnum.PENDING,
    });
  });

  it('leaves out rows with nothing waiting', async () => {
    const { service } = withCounts(0, 3, 0);

    await expect(service.getAttention()).resolves.toEqual({
      totalItems: 1,
      items: [
        { type: AttentionTypeEnum.PAYMENTS_AWAITING_VERIFICATION, count: 3 },
      ],
    });
  });

  it('is empty when nothing is waiting', async () => {
    const { service } = withCounts(0, 0, 0);
    await expect(service.getAttention()).resolves.toEqual({
      totalItems: 0,
      items: [],
    });
  });
});

describe('DashboardService.getDeployments', () => {
  const booking = (overrides: Record<string, unknown>) => ({
    _id: 'b1',
    reference: 'ORD-1',
    order: { brandName: 'Glow beauty campaign' },
    billboard: {
      city: 'Lekki phase 1',
      locationAddress: '1 Admiralty Way',
      state: 'Lagos',
    },
    deploymentStatus: DeploymentStatusEnum.INSTALLATION_ONGOING,
    updatedAt: new Date('2026-12-01'),
    ...overrides,
  });

  const withBookings = (rows: unknown[], count = rows.length) => {
    const built = build({ counts: [], revenue: [], snapshot: null });
    const query = {
      skip: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      populate: jest.fn().mockResolvedValue(rows),
    };
    built.bookings.countDocuments.mockResolvedValue(count);
    Object.assign(built.bookings, { find: jest.fn().mockReturnValue(query) });
    return { ...built, query };
  };

  it('maps bookings to card rows, most recently changed first', async () => {
    const { service, bookings, query } = withBookings([booking({})], 7);

    const result = await service.getDeployments({ page: 1, limit: 6 });

    expect(result).toMatchObject({ count: 7, totalPages: 2, nextPage: 2 });
    expect(result.foundItems).toEqual([
      {
        bookingId: 'b1',
        reference: 'ORD-1',
        campaignName: 'Glow beauty campaign',
        location: 'Lekki phase 1',
        state: 'Lagos',
        deploymentStatus: DeploymentStatusEnum.INSTALLATION_ONGOING,
        progress:
          DEPLOYMENT_PROGRESS[DeploymentStatusEnum.INSTALLATION_ONGOING],
        updatedAt: new Date('2026-12-01'),
      },
    ]);
    expect(
      (bookings as unknown as { find: jest.Mock }).find,
    ).toHaveBeenCalledWith({
      deploymentStatus: { $nin: [null, DeploymentStatusEnum.COMPLETED] },
    });
    expect(query.sort).toHaveBeenCalledWith({ updatedAt: -1, _id: -1 });
  });

  it('filters to one stage when asked', async () => {
    const { service, bookings } = withBookings([]);

    await service.getDeployments(
      { page: 1, limit: 6 },
      DeploymentStatusEnum.COMPLETED,
    );

    expect(
      (bookings as unknown as { find: jest.Mock }).find,
    ).toHaveBeenCalledWith({
      deploymentStatus: DeploymentStatusEnum.COMPLETED,
    });
  });

  it('falls back to the street address, and copes with deleted refs', async () => {
    const { service } = withBookings([
      booking({ billboard: { locationAddress: '1 Admiralty Way' } }),
      booking({ order: null, billboard: null }),
    ]);

    const { foundItems } = await service.getDeployments({ page: 1, limit: 6 });

    expect(foundItems[0].location).toBe('1 Admiralty Way');
    expect(foundItems[1]).toMatchObject({
      campaignName: null,
      location: null,
      state: null,
    });
  });

  it('fills the bar further at each stage', () => {
    const stages = [
      DeploymentStatusEnum.AWAITING_DEPLOYMENT,
      DeploymentStatusEnum.DISPATCH_TO_SITE,
      DeploymentStatusEnum.INSTALLATION_ONGOING,
      DeploymentStatusEnum.LIVE,
    ].map((s) => DEPLOYMENT_PROGRESS[s]);
    expect(stages).toEqual([...stages].sort((a, b) => a - b));
    expect(new Set(stages).size).toBe(stages.length);
  });
});
