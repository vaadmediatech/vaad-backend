import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron } from '@nestjs/schedule';
import { Document, Model } from 'mongoose';
import { paginateResult } from '@app/util';
import { PaginationDto } from '@app/util/pagination/dto/paginate.dto';
import {
  BoardStatsService,
  dayFormatter,
  getLastWeekKey,
  TIME_ZONE,
  WEEK_MS,
} from 'src/billboard/service/board-stats.service';
import {
  AD_UP_DEPLOYMENT_STATUSES,
  DeploymentStatusEnum,
  OrderStatusEnum,
} from 'src/order/enum/order.enum';
import { PaymentStatusEnum, PaymentType } from 'src/order/enum/payment.enum';
import { BillBoardApprovalEnum } from 'src/billboard/enum/billboard.enum';
import { Billboard } from 'src/billboard/schema/billboard.schema';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import { DashboardSnapshot } from '../schema/dashboard-snapshot.schema';

export enum AttentionTypeEnum {
  PENDING_BOOKINGS = 'PENDING_BOOKINGS',
  PAYMENTS_AWAITING_VERIFICATION = 'PAYMENTS_AWAITING_VERIFICATION',
  BOARD_APPROVALS = 'BOARD_APPROVALS',
}

/** How full the card's progress bar is at each stage, out of 100. */
export const DEPLOYMENT_PROGRESS: Record<DeploymentStatusEnum, number> = {
  [DeploymentStatusEnum.AWAITING_DEPLOYMENT]: 0,
  [DeploymentStatusEnum.DISPATCH_TO_SITE]: 33,
  [DeploymentStatusEnum.INSTALLATION_ONGOING]: 66,
  [DeploymentStatusEnum.LIVE]: 100,
  [DeploymentStatusEnum.MONITORING]: 100,
  [DeploymentStatusEnum.COMPLETED]: 100,
};

type Figures = {
  activeCampaigns: number;
  pendingBookings: number;
  revenue: number;
};

export function metric(value: number, lastWeekValue: number | null) {
  const changePercent =
    lastWeekValue !== null && lastWeekValue > 0
      ? Number((((value - lastWeekValue) / lastWeekValue) * 100).toFixed(1))
      : null;

  return { value, lastWeekValue, changePercent };
}

/**
 * The dashboard's top cards:
 * - activeCampaigns: bookings whose deploymentStatus is LIVE;
 * - pendingBookings: bookings whose status is PENDING;
 * - revenue: the sum of totalAmount over orders whose payment is COMPLETED.
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly boardStats: BoardStatsService,
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(DashboardSnapshot.name)
    private readonly snapshots: Model<DashboardSnapshot>,
    @InjectModel(Billboard.name) private readonly boards: Model<Billboard>,
  ) {}

  /**
   * The figures at `asOf`, counting only bookings and orders created by
   * then. Each keeps its current status, so for a past `asOf` this is an
   * estimate: the daily snapshot is preferred when there is one.
   */
  private async countFigures(asOf: Date): Promise<Figures> {
    const existed = { createdAt: { $lte: asOf } };

    const [activeCampaigns, pendingBookings, [paid]] = await Promise.all([
      this.bookings
        .countDocuments({
          ...existed,
          deploymentStatus: { $in: AD_UP_DEPLOYMENT_STATUSES },
        })
        .exec(),
      this.bookings
        .countDocuments({ ...existed, status: OrderStatusEnum.PENDING })
        .exec(),
      this.orders
        .aggregate<{
          total: number;
        }>([
          { $match: { ...existed, status: PaymentStatusEnum.COMPLETED } },
          {
            $group: {
              _id: null,
              // Partial refunds come off; fully refunded orders are REFUNDED.
              total: {
                $sum: {
                  $subtract: [
                    '$totalAmount',
                    { $ifNull: ['$refundedAmount', 0] },
                  ],
                },
              },
            },
          },
        ])
        .exec(),
    ]);

    return { activeCampaigns, pendingBookings, revenue: paid?.total ?? 0 };
  }

  @Cron('0 0 * * *', { timeZone: TIME_ZONE })
  async captureDailySnapshot(): Promise<void> {
    const now = new Date();
    const figures = await this.countFigures(now);

    await this.snapshots
      .updateOne(
        { _id: dayFormatter.format(now) },
        { $setOnInsert: { capturedAt: now, ...figures } },
        { upsert: true },
      )
      .exec();
  }

  /**
   * Each card now against seven days ago. changePercent is null when last
   * week's value is 0.
   */
  async getSummary() {
    const [boards, { current, lastWeek }] = await Promise.all([
      this.boardStats.getStats(),
      this.thisWeekAndLast(),
    ]);

    return {
      totalBillboards: metric(boards.total.count, boards.total.lastWeekCount),
      activeCampaigns: metric(
        current.activeCampaigns,
        lastWeek.activeCampaigns,
      ),
      pendingBookings: metric(
        current.pendingBookings,
        lastWeek.pendingBookings,
      ),
      revenue: metric(current.revenue, lastWeek.revenue),
    };
  }

  /** The figures now, and as they stood seven days ago. */
  private async thisWeekAndLast() {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - WEEK_MS);

    const [current, snapshot] = await Promise.all([
      this.countFigures(now),
      this.snapshots.findById(getLastWeekKey(now)).lean().exec(),
    ]);
    const lastWeek: Figures = snapshot ?? (await this.countFigures(weekAgo));

    return { weekAgo, current, lastWeek };
  }

  /**
   * The Bookings & Orders page's cards, each now against seven days ago:
   * - totalBookings: every booking made, whatever its status (exact for
   *   last week too, since it only depends on when bookings were made);
   * - pendingBookings, liveCampaigns, totalRevenue: the same figures as the
   *   dashboard's pending bookings, active campaigns and revenue cards.
   * changePercent is null when last week's value is 0.
   */
  async getBookingStats() {
    const { weekAgo, current, lastWeek } = await this.thisWeekAndLast();
    const [total, totalLastWeek] = await Promise.all([
      this.bookings.countDocuments().exec(),
      this.bookings.countDocuments({ createdAt: { $lte: weekAgo } }).exec(),
    ]);

    return {
      totalBookings: metric(total, totalLastWeek),
      pendingBookings: metric(
        current.pendingBookings,
        lastWeek.pendingBookings,
      ),
      liveCampaigns: metric(current.activeCampaigns, lastWeek.activeCampaigns),
      totalRevenue: metric(current.revenue, lastWeek.revenue),
    };
  }

  /**
   * All bookings ever made, split for the Booking overview bar. "other" is
   * everything not confirmed or pending (today, CANCELLED), so the three
   * parts always add up to total.
   */
  async getBookingOverview() {
    const groups = await this.bookings
      .aggregate<{
        _id: OrderStatusEnum | null;
        count: number;
      }>([{ $group: { _id: '$status', count: { $sum: 1 } } }])
      .exec();

    const countOf = (status: OrderStatusEnum) =>
      groups.find((g) => g._id === status)?.count ?? 0;
    const total = groups.reduce((sum, g) => sum + g.count, 0);
    const confirmed = countOf(OrderStatusEnum.CONFIRMED);
    const pending = countOf(OrderStatusEnum.PENDING);

    return { total, confirmed, pending, other: total - confirmed - pending };
  }

  /**
   * The Needs your attention card. Only rows with something waiting are
   * returned, largest first; totalItems is the number of rows.
   * - PENDING_BOOKINGS: bookings whose status is PENDING;
   * - PAYMENTS_AWAITING_VERIFICATION: pay-later (bank transfer) orders whose
   *   payment is still PENDING;
   * - BOARD_APPROVALS: billboards whose approvalStatus is Pending.
   */
  async getAttention() {
    const [pendingBookings, pendingPayments, boardApprovals] =
      await Promise.all([
        this.bookings
          .countDocuments({ status: OrderStatusEnum.PENDING })
          .exec(),
        this.orders
          .countDocuments({
            paymentType: PaymentType.PAY_LATER,
            status: PaymentStatusEnum.PENDING,
          })
          .exec(),
        this.boards
          .countDocuments({ approvalStatus: BillBoardApprovalEnum.PENDING })
          .exec(),
      ]);

    const items = [
      { type: AttentionTypeEnum.PENDING_BOOKINGS, count: pendingBookings },
      {
        type: AttentionTypeEnum.PAYMENTS_AWAITING_VERIFICATION,
        count: pendingPayments,
      },
      { type: AttentionTypeEnum.BOARD_APPROVALS, count: boardApprovals },
    ]
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count);

    return { totalItems: items.length, items };
  }

  /**
   * The Campaign deployment card: one row per booking in deployment, most
   * recently changed first. Finished (COMPLETED) bookings are left out
   * unless asked for by status. campaignName is the order's brandName;
   * location is the board's city, else its street address.
   */
  async getDeployments(
    pg: PaginationDto,
    deploymentStatus?: DeploymentStatusEnum,
  ) {
    const page = await paginateResult<Booking>(
      pg,
      {
        deploymentStatus: deploymentStatus ?? {
          $nin: [null, DeploymentStatusEnum.COMPLETED],
        },
      },
      this.bookings as unknown as Model<Booking & Document>,
      [
        { path: 'order', select: 'brandName' },
        { path: 'billboard', select: 'city locationAddress state' },
      ],
      { updatedAt: -1, _id: -1 },
    );

    return {
      ...page,
      foundItems: page.foundItems.map((booking) => {
        const order = booking.order as unknown as Pick<
          Order,
          'brandName'
        > | null;
        const board = booking.billboard as Pick<
          Billboard,
          'city' | 'locationAddress' | 'state'
        > | null;
        const status = booking.deploymentStatus!;

        return {
          bookingId: booking._id,
          reference: booking.reference,
          campaignName: order?.brandName ?? null,
          location: board?.city || board?.locationAddress || null,
          state: board?.state ?? null,
          deploymentStatus: status,
          progress: DEPLOYMENT_PROGRESS[status],
          updatedAt: (booking as unknown as { updatedAt?: Date }).updatedAt,
        };
      }),
    };
  }
}
