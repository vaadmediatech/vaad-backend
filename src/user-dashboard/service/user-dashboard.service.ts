import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { Model, Types } from 'mongoose';
import {
  DEPLOYMENT_STAGES,
  DEPLOYMENT_STATUS_LABELS,
  DeploymentStatusEnum,
  OrderStatusEnum,
  UNPAID_BOOKING_STATUSES,
} from 'src/order/enum/order.enum';
import { FeePayerEnum } from 'src/pricing/enum/pricing.enum';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import {
  endDateOf,
  placeOf,
  TIME_ZONE,
  VAT_RATE,
} from 'src/order/service/booking-pricing';
import { paymentStatusOf } from 'src/order/service/admin-booking.service';
import { User } from 'src/users/schema/users.schema';
import { UserPageDto } from 'src/notification/dto/user-notification.dto';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Upcoming Campaign Expiration shows campaigns ending within this. */
export const EXPIRING_WITHIN_DAYS = 7;

type Board = {
  _id: Types.ObjectId;
  mediaType?: string;
  productType?: string;
  locationAddress?: string;
  city?: string;
  state?: string;
} | null;

type BookingRow = Omit<Booking, 'billboard'> & {
  _id: Types.ObjectId;
  billboard: Board;
  createdAt?: Date;
};

type OrderRow = Order & { _id: Types.ObjectId; createdAt: Date };

/** Campaigns underway: confirmed, deployment started and not ended. */
const UNDERWAY = {
  status: OrderStatusEnum.CONFIRMED,
  deploymentStatus: {
    $exists: true,
    $nin: [null, DeploymentStatusEnum.COMPLETED],
  },
};

const BOARD_FIELDS = 'mediaType productType locationAddress city state';

/** When a booking ends (older ones have no endDate: start + months). */
export function endOf(booking: {
  startDate?: Date;
  endDate?: Date;
  durationInMonths?: number;
}) {
  return (
    booking.endDate ??
    (booking.startDate
      ? endDateOf(booking.startDate, booking.durationInMonths ?? 0)
      : null)
  );
}

/**
 * Track Campaign: all six deployment stages, COMPLETED, CURRENT or
 * UPCOMING, with the date each was reached; step n of 6. expectedDate is
 * the planned date for rows not reached yet (the greyed dates): the
 * campaign start for every stage up to Monitoring, the end for Expired.
 */
export function campaignProgressOf(row: {
  deploymentStatus?: string | null;
  deploymentHistory?: { status: string; at: Date }[] | null;
  startDate?: Date;
  endDate?: Date;
  durationInMonths?: number;
}) {
  const current = row.deploymentStatus as DeploymentStatusEnum;
  const index = DEPLOYMENT_STAGES.indexOf(current);
  const reachedAt = new Map(
    (row.deploymentHistory ?? []).map((h) => [h.status, h.at]),
  );
  const start = row.startDate ?? null;
  const end = endOf(row);
  return {
    deploymentStatus: current,
    deploymentLabel: DEPLOYMENT_STATUS_LABELS[current],
    progress: { step: index + 1, total: DEPLOYMENT_STAGES.length },
    stages: DEPLOYMENT_STAGES.map((status, i) => ({
      status,
      label: DEPLOYMENT_STATUS_LABELS[status],
      state: i < index ? 'COMPLETED' : i === index ? 'CURRENT' : 'UPCOMING',
      date: i <= index ? (reachedAt.get(status) ?? null) : null,
      expectedDate: status === DeploymentStatusEnum.COMPLETED ? end : start,
    })),
  };
}

/**
 * When an unpaid booking can no longer be paid: Resume & Pay refuses a
 * start date in the past, so the end of its start day (Lagos).
 */
export function payableUntil(startDate: Date) {
  return DateTime.fromJSDate(startDate)
    .setZone(TIME_ZONE)
    .startOf('day')
    .plus({ days: 1 })
    .toJSDate();
}

function boardOf(board: Board) {
  return {
    billboardId: board?._id ?? null,
    name: board?.productType || board?.mediaType || null,
    mediaType: board?.mediaType ?? null,
    location: board
      ? placeOf(board.city || board.locationAddress, board.state) || null
      : null,
  };
}

/**
 * The customer dashboard: cards, Outstanding Payment and its invoice,
 * Upcoming Campaign Expiration and Active Campaigns. Recent Activity and
 * notifications are UserNotificationService's; the Watch Board List is
 * GET /watch-boards/me.
 */
@Injectable()
export class UserDashboardService {
  constructor(
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  /** Total Bookings, Active Campaigns, Pending Confirmation, Completed. */
  async getStats(userId: string) {
    const user = this.id(userId);
    const count = (filter: Record<string, unknown>) =>
      this.bookings.countDocuments({ user: String(user), ...filter }).exec();
    const [totalBookings, activeCampaigns, pendingConfirmation, completed] =
      await Promise.all([
        count({}),
        count(UNDERWAY),
        count({ status: { $in: UNPAID_BOOKING_STATUSES } }),
        count({
          status: OrderStatusEnum.CONFIRMED,
          deploymentStatus: DeploymentStatusEnum.COMPLETED,
        }),
      ]);
    return { totalBookings, activeCampaigns, pendingConfirmation, completed };
  }

  /**
   * Outstanding Payment: the newest unpaid order that can still be paid
   * (it has bookings waiting, the earliest not yet started), or null.
   */
  async getOutstandingPayment(userId: string, now = new Date()) {
    const payable = await this.payableOrders(this.id(userId), now);
    const [first] = payable;
    if (!first) return { outstandingPayment: null };
    return {
      outstandingPayment: {
        orderId: first.order._id,
        bookingRef: first.order.bookingRef,
        invoiceNumber: first.order.reference,
        amount: first.order.totalAmount,
        bookingCount: first.bookings.length,
        dueAt: first.dueAt,
        expiresInHours: Math.max(
          0,
          Math.ceil((first.dueAt.getTime() - now.getTime()) / 3_600_000),
        ),
        otherOutstanding: payable.length - 1,
      },
    };
  }

  /** Upcoming Campaign Expiration: the campaign ending soonest within 7 days. */
  async getUpcomingExpiration(userId: string, now = new Date()) {
    const soon = await this.expiringCampaigns(this.id(userId), now);
    const [first] = soon;
    if (!first) return { upcomingExpiration: null };
    const end = endOf(first) as Date;
    const renewFrom = DateTime.fromJSDate(end).setZone(TIME_ZONE);
    return {
      upcomingExpiration: {
        bookingId: first._id,
        reference: first.reference,
        ...boardOf(first.billboard),
        endDate: end,
        expiresInDays: Math.max(
          0,
          Math.ceil((end.getTime() - now.getTime()) / DAY_MS),
        ),
        renewal: {
          billboardId: first.billboard?._id ?? null,
          startDate: renewFrom.toISODate(),
          durationInMonths: first.durationInMonths ?? null,
        },
        otherExpiring: soon.length - 1,
      },
    };
  }

  /** Active Campaigns (dashboard and View all), with deployment progress. */
  async getActiveCampaigns(
    userId: string,
    { page = 1, limit = 10 }: UserPageDto,
  ) {
    const filter = { user: String(this.id(userId)), ...UNDERWAY };
    const [rows, count] = await Promise.all([
      this.bookings
        .find(filter)
        .sort({ startDate: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('billboard', BOARD_FIELDS)
        .lean<BookingRow[]>()
        .exec(),
      this.bookings.countDocuments(filter).exec(),
    ]);
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: rows.map((row) => ({
        bookingId: row._id,
        reference: row.reference,
        orderId: row.order ?? null,
        ...boardOf(row.billboard),
        startDate: row.startDate ?? null,
        endDate: endOf(row),
        ...this.progressOf(row),
      })),
    };
  }

  /** View Invoice: one of the customer's orders as an invoice. */
  async getInvoice(userId: string, orderId: string, now = new Date()) {
    if (!Types.ObjectId.isValid(orderId)) {
      throw new NotFoundException('Invoice not found');
    }
    const user = this.id(userId);
    const [order, customer] = await Promise.all([
      this.orders
        .findOne({ _id: orderId, userId: String(user) })
        .lean<OrderRow>()
        .exec(),
      this.users.findById(user).select('fullName email').lean().exec(),
    ]);
    if (!order) throw new NotFoundException('Invoice not found');

    const bookings = await this.bookings
      .find({ order: String(order._id) })
      .sort({ startDate: 1, _id: 1 })
      .populate('billboard', BOARD_FIELDS)
      .lean<BookingRow[]>()
      .exec();
    const waiting = bookings.filter((b) =>
      UNPAID_BOOKING_STATUSES.includes(b.status),
    );
    const paymentStatus = paymentStatusOf(order.status);
    const dueAt =
      order.status === PaymentStatusEnum.PENDING && waiting.length
        ? this.dueOf(waiting)
        : null;
    const bank =
      order.bankAccount && new Date(order.bankAccount.expiresAt) > now
        ? order.bankAccount
        : null;

    return {
      orderId: order._id,
      invoiceNumber: order.reference,
      bookingReference: order.bookingRef,
      brandName: order.brandName ?? null,
      issuedAt: order.createdAt,
      dueAt,
      paymentStatus,
      canPay: dueAt !== null && dueAt > now,
      billTo: {
        name: customer?.fullName ?? null,
        email: customer?.email ?? null,
      },
      items: bookings.map((b) => ({
        bookingId: b._id,
        reference: b.reference,
        ...boardOf(b.billboard),
        durationInMonths: b.durationInMonths ?? null,
        startDate: b.startDate ?? null,
        endDate: endOf(b),
        pricePerMonth: b.pricePerMonth ?? null,
        amount: b.amount ?? null,
        status: b.status,
      })),
      subtotal: order.subtotal ?? null,
      // What the customer pays; a fee the platform absorbs is not theirs.
      serviceFee:
        order.serviceFeePaidBy === FeePayerEnum.PLATFORM
          ? 0
          : (order.serviceFee ?? 0),
      vatRate: VAT_RATE * 100,
      vat: order.vat ?? null,
      total: order.totalAmount,
      refundedAmount: order.refundedAmount ?? 0,
      bankTransfer: bank
        ? {
            bankName: bank.bankName,
            accountName: bank.accountName,
            accountNumber: bank.accountNumber,
            expiresAt: bank.expiresAt,
          }
        : null,
    };
  }

  /** Unpaid orders still payable, newest first, with their deadline. */
  async payableOrders(user: Types.ObjectId, now: Date) {
    const orders = await this.orders
      .find({ userId: String(user), status: PaymentStatusEnum.PENDING })
      .sort({ createdAt: -1, _id: -1 })
      .select('reference bookingRef totalAmount createdAt userId')
      .limit(50)
      .lean<OrderRow[]>()
      .exec();
    if (!orders.length) return [];
    const waiting = await this.bookings
      .find({
        order: { $in: orders.map((o) => String(o._id)) },
        status: { $in: UNPAID_BOOKING_STATUSES },
      })
      .select('order startDate status')
      .lean<BookingRow[]>()
      .exec();

    return orders
      .map((order) => {
        const own = waiting.filter(
          (b) => String(b.order) === String(order._id),
        );
        return {
          order,
          bookings: own,
          dueAt: own.length ? this.dueOf(own) : null,
        };
      })
      .filter(
        (o): o is { order: OrderRow; bookings: BookingRow[]; dueAt: Date } =>
          o.dueAt !== null && o.dueAt > now,
      );
  }

  /** Underway campaigns ending within 7 days, soonest first. */
  async expiringCampaigns(user: Types.ObjectId | null, now: Date) {
    const until = new Date(now.getTime() + EXPIRING_WITHIN_DAYS * DAY_MS);
    const rows = await this.bookings
      .find({
        ...(user ? { user: String(user) } : {}),
        ...UNDERWAY,
        // Started before the window ends: a 1-month campaign or longer.
        startDate: { $lte: until },
      })
      .populate('billboard', BOARD_FIELDS)
      .lean<BookingRow[]>()
      .exec();
    return rows
      .filter((row) => {
        const end = endOf(row);
        return end !== null && end > now && end <= until;
      })
      .sort((a, b) => +(endOf(a) as Date) - +(endOf(b) as Date));
  }

  private dueOf(bookings: { startDate?: Date }[]) {
    const starts = bookings
      .map((b) => b.startDate)
      .filter((d): d is Date => !!d)
      .map((d) => new Date(d).getTime());
    return starts.length
      ? payableUntil(new Date(Math.min(...starts)))
      : new Date(8.64e15);
  }

  /** Campaign deployment progress: every stage, how far it is. */
  private progressOf(row: BookingRow) {
    return campaignProgressOf(row);
  }

  private id(userId: string) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundException('Customer not found');
    }
    return new Types.ObjectId(userId);
  }
}
