import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { Model, PipelineStage, Types } from 'mongoose';
import { FileService } from 'src/file/service/file.service';
import { BookingPaymentStatusEnum } from 'src/order/dto/admin-booking.dto';
import {
  BOOKING_CANCELLATION_REASON_LABELS,
  BookingCancellationReasonEnum,
  CancelledByEnum,
  CUSTOMER_CANCELLATION_REASONS,
  DEPLOYMENT_STAGES,
  DEPLOYMENT_STATUS_LABELS,
  DeploymentStatusEnum,
  OrderStatusEnum,
  MAX_RENEWAL_MONTHS,
  RENEWAL_PERIOD_OPTIONS,
  UNPAID_BOOKING_STATUSES,
} from 'src/order/enum/order.enum';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { Booking } from 'src/order/schema/booking.schema';
import {
  boardSize,
  expiresInDays,
  paymentStatusOf,
} from 'src/order/service/admin-booking.service';
import {
  placeOf,
  TIME_ZONE,
  VAT_RATE,
} from 'src/order/service/booking-pricing';
import { CampaignReportService } from 'src/order/service/campaign-report.service';
import { OrderService } from 'src/order/service/order.service';
import { FeePayerEnum } from 'src/pricing/enum/pricing.enum';
import { TransactionStatusEnum } from 'src/transaction/enum/transaction.enum';
import { Transaction } from 'src/transaction/schema/transaction.schema';
import {
  CancelMyBookingDto,
  UserBookingFilterDto,
} from '../dto/user-booking.dto';
import {
  campaignProgressOf,
  endOf,
  payableUntil,
} from './user-dashboard.service';

/** The Campaign Status on the details page. */
export enum CampaignStateEnum {
  /** Not on the board yet (any stage before Live, or not confirmed). */
  NOT_LIVE = 'NOT_LIVE',
  /** Live or Monitoring / Compliance. */
  LIVE = 'LIVE',
  /** The campaign ran and ended. */
  EXPIRED = 'EXPIRED',
  CANCELLED = 'CANCELLED',
}

export const CAMPAIGN_STATE_LABELS: Record<CampaignStateEnum, string> = {
  [CampaignStateEnum.NOT_LIVE]: 'Not Live',
  [CampaignStateEnum.LIVE]: 'Live',
  [CampaignStateEnum.EXPIRED]: 'Expired',
  [CampaignStateEnum.CANCELLED]: 'Cancelled',
};

/** A YYYY-MM-DD date as the start of that day in Lagos. */
const lagosDayStart = (date: string) =>
  DateTime.fromISO(date, { zone: TIME_ZONE }).startOf('day');

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type BoardFields = {
  _id: Types.ObjectId;
  mediaType?: string;
  productType?: string;
  width?: number;
  height?: number;
  dimension?: string;
  size?: string;
  locationAddress?: string;
  city?: string;
  state?: string;
  photos?: string[];
};

type OrderFields = {
  _id: Types.ObjectId;
  reference?: string;
  bookingRef?: string;
  brandName?: string;
  industry?: string;
  campaignObjective?: string;
  additionalInfo?: string;
  documents?: string[];
  discount?: string;
  paymentType?: string;
  status?: PaymentStatusEnum;
  subtotal?: number;
  serviceFee?: number;
  serviceFeePaidBy?: string;
  vat?: number;
  totalAmount?: number;
  refundedAmount?: number;
};

type ListRow = Omit<Booking, 'billboard' | 'order'> & {
  _id: Types.ObjectId;
  createdAt: Date;
  board?: BoardFields;
  order?: Pick<OrderFields, '_id' | 'status' | 'brandName'>;
};

type DetailRow = Omit<Booking, 'billboard' | 'order'> & {
  _id: Types.ObjectId;
  createdAt: Date;
  billboard: BoardFields | null;
  order: OrderFields | null;
};

const BOARD_FIELDS =
  'mediaType productType width height dimension size locationAddress city state photos';
const ORDER_FIELDS =
  'reference bookingRef brandName industry campaignObjective additionalInfo documents discount paymentType status subtotal serviceFee serviceFeePaidBy vat totalAmount refundedAmount';

/** Not Live, Live, Expired or Cancelled, from the booking and its stage. */
export function campaignStateOf(booking: {
  status: OrderStatusEnum;
  deploymentStatus?: string | null;
}) {
  if (booking.status === OrderStatusEnum.CANCELLED) {
    return CampaignStateEnum.CANCELLED;
  }
  if (booking.status !== OrderStatusEnum.CONFIRMED) {
    return CampaignStateEnum.NOT_LIVE;
  }
  switch (booking.deploymentStatus) {
    case DeploymentStatusEnum.LIVE:
    case DeploymentStatusEnum.MONITORING:
      return CampaignStateEnum.LIVE;
    case DeploymentStatusEnum.COMPLETED:
      return CampaignStateEnum.EXPIRED;
    default:
      return CampaignStateEnum.NOT_LIVE;
  }
}

/** The caption under a report photo the team left no note on. */
export const REPORT_IMAGE_CAPTION =
  'Your campaign is now live. Here are the latest images from the billboard locations.';

/** Live or past it (Monitoring, Expired): the Campaign Report has photos. */
export function reachedLive(booking: {
  status: OrderStatusEnum;
  deploymentStatus?: string | null;
}) {
  return (
    booking.status === OrderStatusEnum.CONFIRMED &&
    DEPLOYMENT_STAGES.indexOf(
      booking.deploymentStatus as DeploymentStatusEnum,
    ) >= DEPLOYMENT_STAGES.indexOf(DeploymentStatusEnum.LIVE)
  );
}

/**
 * Renew Campaign: the same board again from the day the campaign ends
 * (Lagos), for as many months. null unless confirmed with dates and a board.
 */
function renewWithOf(booking: {
  status: OrderStatusEnum;
  startDate?: Date;
  endDate?: Date;
  durationInMonths?: number;
  billboard: { _id: Types.ObjectId } | null;
}) {
  const end = endOf(booking);
  if (
    booking.status !== OrderStatusEnum.CONFIRMED ||
    !end ||
    !booking.billboard
  ) {
    return null;
  }
  return {
    billboardId: booking.billboard._id,
    startDate: DateTime.fromJSDate(end).setZone(TIME_ZONE).toISODate(),
    durationInMonths: booking.durationInMonths ?? null,
  };
}

/** ".jpg" from a URL path, else "". */
function extensionOf(url: string) {
  const name = fileNameOf(url) ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot) : '';
}

/** "INV-123/campaign-brief.pdf" -> "campaign-brief.pdf". */
function fileNameOf(url: string) {
  try {
    const path = new URL(url).pathname;
    return decodeURIComponent(path.slice(path.lastIndexOf('/') + 1)) || null;
  } catch {
    return null;
  }
}

/** The customer's My Bookings page: cards, All Bookings and Details. */
@Injectable()
export class UserBookingService {
  constructor(
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(Transaction.name)
    private readonly transactions: Model<Transaction>,
    private readonly fileService: FileService,
    private readonly orderService: OrderService,
    private readonly campaignReports: CampaignReportService,
  ) {}

  /** The four cards. Pending Confirmation: PENDING, CHECKING or RESERVED. */
  async getStats(userId: string) {
    const user = String(this.id(userId));
    const groups = await this.bookings
      .aggregate<{
        _id: OrderStatusEnum;
        count: number;
      }>([
        { $match: { user: new Types.ObjectId(user) } },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ])
      .exec();
    const count = (statuses: OrderStatusEnum[]) =>
      groups
        .filter((group) => statuses.includes(group._id))
        .reduce((sum, group) => sum + group.count, 0);
    return {
      totalBookings: groups.reduce((sum, group) => sum + group.count, 0),
      pendingConfirmation: count(UNPAID_BOOKING_STATUSES),
      confirmed: count([OrderStatusEnum.CONFIRMED]),
      cancelled: count([OrderStatusEnum.CANCELLED]),
    };
  }

  /** All Bookings: newest first, paged, with Search and Filter. */
  async list(userId: string, filter: UserBookingFilterDto, now = new Date()) {
    const { page = 1, limit = 10 } = filter;
    const match: Record<string, unknown> = { user: this.id(userId) };
    if (filter.status === OrderStatusEnum.PENDING) {
      match.status = {
        $in: [OrderStatusEnum.PENDING, OrderStatusEnum.CHECKING],
      };
    } else if (filter.status) {
      match.status = filter.status;
    }
    if (filter.from || filter.to) {
      if (filter.from && filter.to && filter.from > filter.to) {
        throw new BadRequestException('from must be on or before to');
      }
      match.createdAt = {
        ...(filter.from ? { $gte: lagosDayStart(filter.from).toJSDate() } : {}),
        ...(filter.to
          ? { $lt: lagosDayStart(filter.to).plus({ days: 1 }).toJSDate() }
          : {}),
      };
    }

    const joined: Record<string, unknown> = {};
    if (filter.mediaType) {
      joined['board.mediaType'] = {
        $regex: `^${escapeRegex(filter.mediaType.trim())}$`,
        $options: 'i',
      };
    }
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
        { 'board.productType': pattern },
        { 'board.mediaType': pattern },
        { 'board.city': pattern },
        { 'board.state': pattern },
        { 'board.locationAddress': pattern },
        { 'order.brandName': pattern },
      ];
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
      { $sort: { createdAt: -1, _id: -1 } },
      ...this.lookup('billboards', 'billboard', 'board', {
        mediaType: 1,
        productType: 1,
        width: 1,
        height: 1,
        dimension: 1,
        size: 1,
        locationAddress: 1,
        city: 1,
        state: 1,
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
      .aggregate<{ rows: ListRow[]; total: { count: number }[] }>(pipeline)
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
        productName: row.board?.productType || row.board?.mediaType || null,
        mediaType: row.board?.mediaType ?? null,
        size: boardSize(row.board),
        location: row.board
          ? placeOf(
              row.board.city || row.board.locationAddress,
              row.board.state,
            ) || null
          : null,
        brandName: row.order?.brandName ?? null,
        amount: row.amount ?? null,
        startDate: row.startDate ?? null,
        endDate: endOf(row),
        expiresInDays: expiresInDays(row, now),
        paymentStatus: paymentStatusOf(row.order?.status),
        bookingStatus: row.status,
        campaignStatus: campaignStateOf(row),
        createdAt: row.createdAt,
      })),
    };
  }

  /** Details: the booking, brand, board and payment cards, and Manage. */
  async getOne(userId: string, bookingId: string, now = new Date()) {
    const booking = await this.findOwn(userId, bookingId);
    const { billboard: board, order } = booking;

    const transactions = order
      ? await this.transactions
          .find({ order: order._id })
          .select('reference method status paidAt')
          .sort({ createdAt: -1 })
          .lean()
          .exec()
      : [];
    // The paid attempt wins over later failed ones.
    const transaction =
      transactions.find((t) => t.status === TransactionStatusEnum.PAID) ??
      transactions[0];

    const documents = order?.documents ?? [];
    const [signedDocs, storedDocs, photos] = await Promise.all([
      this.fileService.toReadableUrls(documents),
      Promise.all(documents.map((url) => this.fileService.findStored(url))),
      this.fileService.toReadableUrls(board?.photos ?? []),
    ]);

    const endDate = endOf(booking);
    const state = campaignStateOf(booking);
    const paymentStatus = paymentStatusOf(order?.status);
    const reachedAt = new Map(
      (booking.deploymentHistory ?? []).map((h) => [h.status, h.at]),
    );
    const confirmed = booking.status === OrderStatusEnum.CONFIRMED;
    const tracking = confirmed && !!booking.deploymentStatus;
    const unpaid = UNPAID_BOOKING_STATUSES.includes(booking.status);
    const canPay =
      unpaid &&
      paymentStatus === BookingPaymentStatusEnum.AWAITING_PAYMENT &&
      !!booking.startDate &&
      payableUntil(booking.startDate) > now;
    const renewWith = renewWithOf(booking);
    const discount = Number(order?.discount);

    return {
      bookingId: booking._id,
      reference: booking.reference,
      bookingStatus: booking.status,
      paymentStatus,
      requestedAt: booking.createdAt,
      renewal: booking.renewal === true,
      campaign: {
        status: state,
        label: CAMPAIGN_STATE_LABELS[state],
        deploymentStatus: booking.deploymentStatus ?? null,
        deploymentLabel: booking.deploymentStatus
          ? DEPLOYMENT_STATUS_LABELS[booking.deploymentStatus]
          : null,
        startDate: booking.startDate ?? null,
        endDate,
        durationInMonths: booking.durationInMonths ?? null,
        expiresInDays: expiresInDays(booking, now),
        liveAt: reachedAt.get(DeploymentStatusEnum.LIVE) ?? null,
        endedAt: reachedAt.get(DeploymentStatusEnum.COMPLETED) ?? null,
      },
      cancellation:
        booking.status === OrderStatusEnum.CANCELLED
          ? {
              cancelledAt: booking.cancelledAt ?? null,
              cancelledBy: booking.cancelledByRole ?? CancelledByEnum.ADMIN,
              reason: booking.cancellationReason ?? null,
              reasonLabel: this.reasonLabel(booking),
              note: booking.cancellationNote ?? null,
            }
          : null,
      brand: {
        brandName: order?.brandName ?? null,
        industry: order?.industry ?? null,
        campaignObjective: order?.campaignObjective ?? null,
        additionalInfo: order?.additionalInfo ?? null,
        artworks: documents.map((url, index) => ({
          url: signedDocs[index],
          name: storedDocs[index]?.name ?? fileNameOf(url),
          size: storedDocs[index]?.size ?? null,
          contentType: storedDocs[index]?.contentType ?? null,
        })),
      },
      billboard: board
        ? {
            billboardId: board._id,
            productName: board.productType || board.mediaType || null,
            mediaType: board.mediaType ?? null,
            size: boardSize(board),
            location:
              placeOf(board.city || board.locationAddress, board.state) || null,
            address: board.locationAddress ?? null,
            photos,
          }
        : null,
      payment: {
        orderId: order?._id ?? null,
        invoiceNumber: order?.reference ?? null,
        bookingAmount: booking.amount ?? null,
        subtotal: order?.subtotal ?? null,
        discount: Number.isFinite(discount) ? discount : 0,
        serviceFee:
          order?.serviceFeePaidBy === FeePayerEnum.PLATFORM
            ? 0
            : (order?.serviceFee ?? 0),
        vatRate: VAT_RATE * 100,
        vat: order?.vat ?? null,
        totalAmount: order?.totalAmount ?? null,
        refundedAmount: order?.refundedAmount ?? 0,
        status: paymentStatus,
        method: transaction?.method ?? null,
        transactionId: transaction?.reference ?? null,
        paidAt: transaction?.paidAt ?? null,
      },
      actions: {
        canTrack: tracking,
        canViewReport: reachedLive(booking),
        canRenew: renewWith !== null,
        canViewBoard: !!board,
        canCancel: unpaid,
        canPay,
      },
      renewWith,
    };
  }

  /** Track Campaign: the six stages, or available false until confirmed. */
  async track(userId: string, bookingId: string) {
    const booking = await this.findOwn(userId, bookingId);
    const tracking =
      booking.status === OrderStatusEnum.CONFIRMED &&
      !!booking.deploymentStatus;
    const state = campaignStateOf(booking);
    const renewWith = renewWithOf(booking);
    return {
      bookingId: booking._id,
      reference: booking.reference,
      available: tracking,
      campaignStatus: state,
      campaignLabel: CAMPAIGN_STATE_LABELS[state],
      // The View report button (photos exist from Live on).
      canViewReport: reachedLive(booking),
      // The Renew Campaign button under the tracker.
      canRenew: renewWith !== null,
      renewWith,
      ...(tracking
        ? campaignProgressOf(booking)
        : {
            deploymentStatus: null,
            deploymentLabel: null,
            progress: null,
            stages: [],
          }),
    };
  }

  /** Campaign Report: the campaign and the team's photos of the live board. */
  async report(userId: string, bookingId: string) {
    const booking = await this.findOwn(userId, bookingId);
    const report = await this.campaignReports.getReport(String(booking._id));
    const state = campaignStateOf(booking);
    // Download links save the photo instead of opening it.
    const plain = this.fileService.toStoredUrls(
      report.images.map((image) => image.url),
    );
    const downloads = await this.fileService.toDownloadUrls(
      plain,
      plain.map(
        (url, index) => `${report.reference}-${index + 1}${extensionOf(url)}`,
      ),
    );
    return {
      bookingId: report.bookingId,
      reference: report.reference,
      bookingStatus: report.bookingStatus,
      campaignStatus: state,
      campaignLabel: CAMPAIGN_STATE_LABELS[state],
      available: reachedLive(booking),
      campaign: {
        bookingPeriod: report.campaign.bookingPeriod,
        bookingDate: report.campaign.bookingDate,
        deploymentStatus: report.campaign.campaignStatus,
        deploymentLabel: report.campaign.campaignStatus
          ? DEPLOYMENT_STATUS_LABELS[report.campaign.campaignStatus]
          : null,
        billboardId: report.campaign.boardId,
        boardType: report.campaign.boardType,
        boardLocation: report.campaign.boardLocation,
      },
      images: report.images.map((image, index) => ({
        id: image.id,
        url: image.url,
        downloadUrl: downloads[index],
        // The tag on the photo, e.g. "Digital Billboard - Static".
        label: image.label,
        caption: image.note || REPORT_IMAGE_CAPTION,
        note: image.note,
        createdAt: image.createdAt,
      })),
    };
  }

  /** Cancel Booking > Reason for cancellation (the dropdown). */
  cancellationReasons() {
    return CUSTOMER_CANCELLATION_REASONS;
  }

  /** Cancel Booking: until it is confirmed; then the updated details. */
  async cancel(userId: string, bookingId: string, dto: CancelMyBookingDto) {
    await this.findOwn(userId, bookingId);
    await this.orderService.cancelByCustomer(bookingId, userId, {
      reason: dto.reason,
      note: dto.note,
    });
    return this.getOne(userId, bookingId);
  }

  /** Renew Campaign: the card, the period options and the cost estimate. */
  async renewalEstimate(
    userId: string,
    bookingId: string,
    durationInMonths: number,
  ) {
    const estimate = await this.orderService.renewalEstimate(
      this.idString(userId),
      bookingId,
      durationInMonths,
    );
    return {
      ...estimate,
      periodOptions: RENEWAL_PERIOD_OPTIONS.map((months) => ({
        value: months,
        label: `${months} Month${months === 1 ? '' : 's'}`,
      })),
      maxDurationInMonths: MAX_RENEWAL_MONTHS,
      canSubmit: estimate.pendingRenewal === null,
    };
  }

  /** Submit Renewal Request. */
  requestRenewal(
    userId: string,
    email: string,
    bookingId: string,
    durationInMonths: number,
  ) {
    return this.orderService.requestRenewal(
      this.idString(userId),
      email,
      bookingId,
      durationInMonths,
    );
  }

  private async findOwn(userId: string, bookingId: string) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new NotFoundException('Booking not found');
    }
    const booking = await this.bookings
      .findOne({ _id: bookingId, user: String(this.id(userId)) })
      .populate('billboard', BOARD_FIELDS)
      .populate('order', ORDER_FIELDS)
      .lean<DetailRow>()
      .exec();
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }

  /** What the customer reads as Reason: the words written, else the label. */
  private reasonLabel(booking: {
    cancellationReason?: BookingCancellationReasonEnum;
    cancellationNote?: string;
  }) {
    if (booking.cancellationNote) return booking.cancellationNote;
    return booking.cancellationReason &&
      booking.cancellationReason !== BookingCancellationReasonEnum.CUSTOM
      ? BOOKING_CANCELLATION_REASON_LABELS[booking.cancellationReason]
      : null;
  }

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

  private idString(userId: string) {
    return String(this.id(userId));
  }

  private id(userId: string) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundException('Customer not found');
    }
    return new Types.ObjectId(userId);
  }
}
