import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { Model, PipelineStage, Types } from 'mongoose';
import { FileService } from 'src/file/service/file.service';
import { TransactionStatusEnum } from 'src/transaction/enum/transaction.enum';
import { Transaction } from 'src/transaction/schema/transaction.schema';
import {
  AdminBookingFilterDto,
  BookingPaymentStatusEnum,
  BookingTabEnum,
} from '../dto/admin-booking.dto';
import {
  BOOKING_CANCELLATION_REASON_LABELS,
  BookingPeriodEnum,
  CancelledByEnum,
  DeploymentStatusEnum,
  OrderStatusEnum,
} from '../enum/order.enum';
import { PaymentStatusEnum } from '../enum/payment.enum';
import { Booking } from '../schema/booking.schema';
import {
  CampaignImage,
  CampaignImageSourceEnum,
} from '../schema/campaign-image.schema';
import { endDateOf, lagosDay, placeOf, TIME_ZONE } from './booking-pricing';
import { deploymentTrackerOf } from './deployment-tracker';
import { PartnerLinkService } from './partner-link.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/** A YYYY-MM-DD (or full ISO) date as the start of that day in Lagos. */
function lagosDayStart(date: string) {
  return DateTime.fromISO(date, { zone: TIME_ZONE }).startOf('day');
}

const UNITS: Record<string, string> = { feet: 'ft', meters: 'm' };

type BoardFields = {
  mediaType?: string;
  productType?: string;
  width?: number;
  height?: number;
  dimension?: string;
  size?: string;
};

type Row = {
  _id: Types.ObjectId;
  reference: string;
  status: OrderStatusEnum;
  deploymentStatus?: string;
  startDate?: Date;
  endDate?: Date;
  durationInMonths?: number;
  amount?: number;
  renewal?: boolean;
  createdAt: Date;
  customer?: { _id: Types.ObjectId; fullName?: string; email?: string };
  board?: BoardFields & { _id: Types.ObjectId };
  order?: { _id: Types.ObjectId; status?: PaymentStatusEnum };
};

/** "48x12 ft": the board's size as the table shows it. */
export function boardSize(board?: BoardFields | null) {
  if (!board) return null;
  if (board.size) return board.size;
  if (!board.width || !board.height) return null;
  const unit = UNITS[board.dimension ?? ''] ?? board.dimension ?? '';
  return `${board.width}x${board.height} ${unit}`.trim();
}

/** "Paid" once the order's payment is COMPLETED, "Refunded" after a full refund, else awaiting payment. */
export function paymentStatusOf(orderStatus?: PaymentStatusEnum) {
  if (orderStatus === PaymentStatusEnum.COMPLETED) {
    return BookingPaymentStatusEnum.PAID;
  }
  if (orderStatus === PaymentStatusEnum.REFUNDED) {
    return BookingPaymentStatusEnum.REFUNDED;
  }
  return BookingPaymentStatusEnum.AWAITING_PAYMENT;
}

/** Whole days until the campaign ends; 0 once it has; null with no dates. */
export function expiresInDays(
  booking: { startDate?: Date; endDate?: Date; durationInMonths?: number },
  now = new Date(),
) {
  const end =
    booking.endDate ??
    (booking.startDate
      ? endDateOf(booking.startDate, booking.durationInMonths ?? 0)
      : null);
  if (!end) return null;
  return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / DAY_MS));
}

function escapeRegex(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The admin Bookings & Orders page: chart, table and booking details. */
@Injectable()
export class AdminBookingService {
  constructor(
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    private readonly fileService: FileService,
    @InjectModel(Transaction.name)
    private readonly transactions: Model<Transaction>,
    @InjectModel(CampaignImage.name)
    private readonly images: Model<CampaignImage>,
    private readonly partnerLinks: PartnerLinkService,
  ) {}

  /**
   * The Bookings chart: bookings made in each day of this week or month, or
   * each month of this year (Lagos time). Every day or month of the period
   * is listed, with 0 where there were none, so the line has no gaps.
   */
  async getChart(period: BookingPeriodEnum, now = new Date()) {
    const unit = period === BookingPeriodEnum.YEAR ? 'month' : 'day';
    const start = DateTime.fromJSDate(now).setZone(TIME_ZONE).startOf(period);
    const end = start.plus({ [`${period}s`]: 1 });

    const counted = await this.bookings
      .aggregate<{ _id: Date; count: number }>([
        {
          $match: {
            createdAt: { $gte: start.toJSDate(), $lt: end.toJSDate() },
          },
        },
        {
          $group: {
            _id: {
              $dateTrunc: { date: '$createdAt', unit, timezone: TIME_ZONE },
            },
            count: { $sum: 1 },
          },
        },
      ])
      .exec();
    const byDate = new Map(
      counted.map((point) => [lagosDay(point._id), point.count]),
    );

    const points: { date: string; count: number }[] = [];
    for (let at = start; at < end; at = at.plus({ [`${unit}s`]: 1 })) {
      const date = at.toISODate()!;
      points.push({ date, count: byDate.get(date) ?? 0 });
    }

    return {
      period,
      timezone: TIME_ZONE,
      from: start.toISODate(),
      to: end.minus({ days: 1 }).toISODate(),
      total: points.reduce((sum, point) => sum + point.count, 0),
      points,
    };
  }

  /**
   * The All Bookings & Orders table, newest first, in the shape of
   * paginateResult: { count, limit, totalPages, nextPage, currentPage,
   * foundItems }.
   */
  async list(filter: AdminBookingFilterDto, now = new Date()) {
    const { page = 1, limit = 10 } = filter;

    const match: Record<string, unknown> = {
      renewal: filter.tab === BookingTabEnum.RENEWED ? true : { $ne: true },
    };
    if (filter.status) match.status = filter.status;
    if (filter.from || filter.to) {
      match.createdAt = {
        ...(filter.from ? { $gte: lagosDayStart(filter.from).toJSDate() } : {}),
        ...(filter.to
          ? { $lt: lagosDayStart(filter.to).plus({ days: 1 }).toJSDate() }
          : {}),
      };
    }

    const joined: Record<string, unknown> = {};
    if (filter.mediaType) joined['board.mediaType'] = filter.mediaType;
    if (filter.paymentStatus === BookingPaymentStatusEnum.PAID) {
      joined['order.status'] = PaymentStatusEnum.COMPLETED;
    } else if (filter.paymentStatus === BookingPaymentStatusEnum.REFUNDED) {
      joined['order.status'] = PaymentStatusEnum.REFUNDED;
    } else if (filter.paymentStatus) {
      joined['order.status'] = {
        $nin: [PaymentStatusEnum.COMPLETED, PaymentStatusEnum.REFUNDED],
      };
    }
    const search = filter.search?.trim();
    if (search) {
      const pattern = { $regex: escapeRegex(search), $options: 'i' };
      joined.$or = [
        { reference: pattern },
        { 'customer.fullName': pattern },
        { 'customer.email': pattern },
        { 'order.brandName': pattern },
      ];
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
      { $sort: { createdAt: -1, _id: -1 } },
      ...this.lookup('users', 'user', 'customer', { fullName: 1, email: 1 }),
      ...this.lookup('billboards', 'billboard', 'board', {
        mediaType: 1,
        productType: 1,
        width: 1,
        height: 1,
        dimension: 1,
        size: 1,
      }),
      ...this.lookup('orders', 'order', 'order', { status: 1, brandName: 1 }),
      { $match: joined },
      {
        $facet: {
          rows: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          total: [{ $count: 'count' }],
        },
      },
    ];

    const [{ rows, total }] = await this.bookings
      .aggregate<{ rows: Row[]; total: { count: number }[] }>(pipeline)
      .exec();
    const count = total[0]?.count ?? 0;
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
        customer: row.customer
          ? {
              id: row.customer._id,
              name: row.customer.fullName ?? null,
              email: row.customer.email ?? null,
            }
          : null,
        mediaType: row.board?.mediaType ?? null,
        productType: row.board?.productType ?? null,
        size: boardSize(row.board),
        startDate: row.startDate ?? null,
        endDate:
          row.endDate ??
          (row.startDate
            ? endDateOf(row.startDate, row.durationInMonths ?? 0)
            : null),
        expiresInDays: expiresInDays(row, now),
        amount: row.amount ?? null,
        paymentStatus: paymentStatusOf(row.order?.status),
        bookingStatus: row.status,
        deploymentStatus: row.deploymentStatus ?? null,
        renewal: row.renewal === true,
        createdAt: row.createdAt,
      })),
    };
  }

  /** $lookup of one document by id, as `as`, or missing when deleted. */
  private lookup(
    from: string,
    localField: string,
    as: string,
    fields: Record<string, 1>,
  ): PipelineStage[] {
    return [
      {
        $lookup: {
          from,
          localField,
          foreignField: '_id',
          as,
          pipeline: [{ $project: fields }],
        },
      },
      { $unwind: { path: `$${as}`, preserveNullAndEmptyArrays: true } },
    ];
  }

  /**
   * The eye icon: one booking with its customer, board, the order's brand
   * details, artwork and payment, and the order's other bookings. Photo
   * and artwork links are signed, since the bucket is private.
   */
  async getOne(id: string, now = new Date()) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Booking not found');
    }

    type Populated = Omit<Booking, 'user' | 'billboard' | 'order'> & {
      _id: Types.ObjectId;
      createdAt: Date;
      updatedAt: Date;
      user: {
        _id: Types.ObjectId;
        fullName?: string;
        email?: string;
        phoneNumber?: string;
      } | null;
      billboard:
        | (BoardFields & {
            _id: Types.ObjectId;
            locationAddress?: string;
            city?: string;
            state?: string;
            photos?: string[];
            partnerId?: string;
            price?: number;
          })
        | null;
      order: {
        _id: Types.ObjectId;
        reference?: string;
        bookingRef?: string;
        brandName?: string;
        industry?: string;
        campaignObjective?: string;
        additionalInfo?: string;
        documents?: string[];
        couponCode?: string;
        paymentType?: string;
        status?: PaymentStatusEnum;
        subtotal?: number;
        serviceFee?: number;
        serviceFeePaidBy?: string;
        absorbedServiceFee?: number;
        vat?: number;
        totalAmount?: number;
        createdAt?: Date;
      } | null;
    };

    const booking = await this.bookings
      .findById(id)
      .populate('user', 'fullName email phoneNumber')
      .populate(
        'billboard',
        'mediaType productType width height dimension size locationAddress city state photos partnerId price',
      )
      .populate(
        'order',
        'reference bookingRef brandName industry campaignObjective additionalInfo documents couponCode paymentType status subtotal serviceFee serviceFeePaidBy absorbedServiceFee vat totalAmount createdAt',
      )
      .lean<Populated>()
      .exec();
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    const { user, billboard: board, order } = booking;
    const [otherBookings, transactions] = order
      ? await Promise.all([
          this.bookings
            .find({ order: order._id.toString(), _id: { $ne: booking._id } })
            .select('reference status')
            .lean()
            .exec(),
          // Newest first; the paid attempt wins over later failed ones.
          this.transactions
            .find({ order: order._id })
            .select('reference method status paidAt')
            .sort({ createdAt: -1 })
            .lean()
            .exec(),
        ])
      : [[], []];
    const transaction =
      transactions.find((t) => t.status === TransactionStatusEnum.PAID) ??
      transactions[0];
    // Only the step into Live needs an image, so only check then.
    const hasCampaignImage =
      booking.status === OrderStatusEnum.CONFIRMED &&
      booking.deploymentStatus === DeploymentStatusEnum.INSTALLATION_ONGOING
        ? Boolean(
            await this.images
              .exists({
                booking: booking._id,
                source: CampaignImageSourceEnum.ADMIN,
              })
              .exec(),
          )
        : false;

    return {
      bookingId: booking._id,
      reference: booking.reference,
      bookingStatus: booking.status,
      deploymentStatus: booking.deploymentStatus ?? null,
      renewal: booking.renewal === true,
      startDate: booking.startDate ?? null,
      endDate:
        booking.endDate ??
        (booking.startDate
          ? endDateOf(booking.startDate, booking.durationInMonths ?? 0)
          : null),
      durationInMonths: booking.durationInMonths ?? null,
      expiresInDays: expiresInDays(booking, now),
      pricePerMonth: booking.pricePerMonth ?? null,
      amount: booking.amount ?? null,
      // The platform's Booking Commission, kept when the booking was placed;
      // null for bookings from before commissions.
      commission:
        booking.commission == null
          ? null
          : {
              base: booking.commissionBase ?? null,
              amount: booking.commission,
              partnerEarning: booking.partnerEarning ?? null,
              commissionType: booking.commissionRule?.commissionType ?? null,
              rate: booking.commissionRule?.rate ?? null,
              calculatedOn: booking.commissionRule?.calculatedOn ?? null,
              applied: booking.commissionRule?.applied ?? null,
            },
      createdAt: booking.createdAt,
      customer: user
        ? {
            id: user._id,
            name: user.fullName ?? null,
            email: user.email ?? null,
            phoneNumber: user.phoneNumber ?? null,
          }
        : null,
      board: board
        ? {
            id: board._id,
            mediaType: board.mediaType ?? null,
            productType: board.productType ?? null,
            size: boardSize(board),
            location: placeOf(board.locationAddress, board.state),
            city: board.city ?? null,
            partnerId: board.partnerId ?? null,
            // The partner's account _id, for the Media Partner ID link.
            mediaPartnerId: await this.partnerLinks.accountIdOf(
              board.partnerId,
            ),
            price: board.price ?? null,
            photos: await this.fileService.toReadableUrls(board.photos ?? []),
          }
        : null,
      order: order
        ? {
            id: order._id,
            reference: order.reference ?? null,
            bookingRef: order.bookingRef ?? null,
            brandName: order.brandName ?? null,
            industry: order.industry ?? null,
            campaignObjective: order.campaignObjective ?? null,
            additionalInfo: order.additionalInfo ?? null,
            documents: await this.fileService.toReadableUrls(
              order.documents ?? [],
            ),
            couponCode: order.couponCode ?? null,
            paymentType: order.paymentType ?? null,
            paymentStatus: paymentStatusOf(order.status),
            subtotal: order.subtotal ?? null,
            serviceFee: order.serviceFee ?? null,
            serviceFeePaidBy: order.serviceFeePaidBy ?? null,
            absorbedServiceFee: order.absorbedServiceFee ?? null,
            vat: order.vat ?? null,
            totalAmount: order.totalAmount ?? null,
            otherBookings: otherBookings.map((other) => ({
              bookingId: other._id,
              reference: other.reference,
              bookingStatus: other.status,
            })),
          }
        : null,
      deploymentTracker: deploymentTrackerOf(booking, hasCampaignImage),
      // Set once the booking is cancelled through Cancel Booking.
      cancellation: booking.cancelledAt
        ? {
            reason: booking.cancellationReason ?? null,
            label: booking.cancellationReason
              ? BOOKING_CANCELLATION_REASON_LABELS[booking.cancellationReason]
              : null,
            note: booking.cancellationNote ?? null,
            cancelledAt: booking.cancelledAt,
            cancelledBy: booking.cancelledBy ?? null,
            // ADMIN or CUSTOMER; cancellations from before this are ADMIN.
            cancelledByRole: booking.cancelledByRole ?? CancelledByEnum.ADMIN,
          }
        : null,
      // The Payment Information card. method and transactionId are null
      // until the customer opens a Paystack payment link.
      payment: {
        status: order ? paymentStatusOf(order.status) : null,
        method: transaction?.method ?? null,
        transactionId: transaction?.reference ?? null,
        paidAt: transaction?.paidAt ?? null,
      },
    };
  }
}
