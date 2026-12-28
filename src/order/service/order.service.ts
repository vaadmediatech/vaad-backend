import {
  Logger,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Order } from '../schema/order.schema';
import { Model, Types } from 'mongoose';
import { PaymentService, type PaymentUrls } from './payment.service';
import { PaymentStatusEnum, PaymentType } from '../enum/payment.enum';
import {
  CancelBookingDTO,
  CreateOrderPaymentDTO,
  OrderItemDTO,
} from '../dto/order.dto';
import {
  endDateOf,
  lagosDay,
  paymentTotals,
  placeOf,
  roundMoney,
  TIME_ZONE,
} from './booking-pricing';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { BillBoardApprovalEnum } from 'src/billboard/enum/billboard.enum';
import { boardSize } from './admin-booking.service';
import { Booking } from '../schema/booking.schema';
import { DateTime } from 'luxon';
import {
  BookingCancellationReasonEnum,
  BookingPeriodEnum,
  CancelledByEnum,
  DeploymentStatusEnum,
  OrderStatusEnum,
  UNPAID_BOOKING_STATUSES,
} from '../enum/order.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { CartService } from './cart.service';
import { FileService } from 'src/file/service/file.service';
import { PricingSettingsService } from 'src/pricing/service/pricing-settings.service';
import { bookingCommissionOf } from 'src/pricing/pricing';
import { CommissionScopeEnum } from 'src/pricing/enum/pricing.enum';
import { PartnerLinkService } from './partner-link.service';
import { TransactionService } from 'src/transaction/service/transaction.service';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';

/** Board fields shown with an order: what the summary pages need, nothing internal. */
const ORDER_BOARD_FIELDS = 'mediaType productType locationAddress city state';

/** Confirming, and moving a campaign on, need the order to be paid. */
export const BOOKING_AWAITING_PAYMENT =
  'This booking is awaiting payment. It can be confirmed once the customer has paid';
export const CONFIRMED_CANCEL_BY_SUPPORT =
  'This booking is confirmed. Contact support to cancel it';

export const RENEWAL_NEEDS_CONFIRMED =
  'Only a confirmed campaign can be renewed';
export const RENEWAL_ALREADY_REQUESTED =
  'You have already asked to renew this campaign';

export const CAMPAIGN_AWAITING_PAYMENT =
  'This booking is awaiting payment. The campaign can start once the customer has paid';

/** Booking fields kept for the platform, never shown to the customer. */
const HIDDEN_BOOKING_FIELDS = [
  'commission',
  'commissionBase',
  'commissionRule',
  'partnerEarning',
  'listPricePerMonth',
  'mediaPartner',
];

/** A copy of value without the keys given. */
function without<T extends object, K extends string>(
  value: T,
  keys: readonly K[],
): Omit<T, K> {
  const copy = { ...value } as Record<string, unknown>;
  for (const key of keys) delete copy[key];
  return copy as Omit<T, K>;
}

/** "Brand - reference" for the Activity History, or just the reference. */
function campaignLabel(brandName: string | undefined, reference: string) {
  return brandName ? `${brandName} - ${reference}` : reference;
}

@Injectable()
export class OrderService {
  private readonly logger = new Logger(OrderService.name);

  constructor(
    @InjectModel(Order.name) private readonly OrderModel: Model<Order>,
    private readonly billboardService: BillboardService,
    private readonly paymentService: PaymentService,
    @InjectModel(Booking.name) private readonly BookingModel: Model<Booking>,
    private readonly activityService: ActivityService,
    private readonly cartService: CartService,
    private readonly transactionService: TransactionService,
    private readonly fileService: FileService,
    private readonly pricing: PricingSettingsService,
    private readonly partnerLinks: PartnerLinkService,
  ) {}

  /**
   * The order as the customer sees it: documents are signed links that work
   * for 1 hour (the bucket is private). The database keeps the plain links.
   */
  private async withReadableDocuments(order: unknown): Promise<Order> {
    const doc = order as { toJSON?: () => Record<string, any> };
    const json = doc.toJSON ? doc.toJSON() : (order as Record<string, any>);
    // The platform's commission and what the partner earns are not the
    // customer's business.
    return {
      ...without(json, ['absorbedServiceFee']),
      ...(Array.isArray(json.bookings) && {
        bookings: (json.bookings as Record<string, unknown>[]).map((booking) =>
          without(booking, HIDDEN_BOOKING_FIELDS),
        ),
      }),
      documents: await this.fileService.toReadableUrls(json.documents ?? []),
    } as unknown as Order;
  }

  async getBookings(status?: OrderStatusEnum) {
    return this.BookingModel.find(status === undefined ? {} : { status })
      .sort({ createdAt: -1, _id: -1 })
      .populate('user')
      .populate('order')
      .exec();
  }

  /**
   * The admin deployment routes: a campaign cannot start or move on while
   * its order is unpaid (bookings confirmed before payment was required).
   * 404 for a missing booking.
   */
  async assertBookingPaid(bookingId: string) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new BadRequestException('Invalid booking id');
    }
    const booking = await this.BookingModel.findById(bookingId)
      .select('order')
      .lean()
      .orFail(new NotFoundException('Booking not found'))
      .exec();
    await this.assertOrderPaid(booking.order, CAMPAIGN_AWAITING_PAYMENT);
  }

  /** 400 with message unless the order has been paid. */
  private async assertOrderPaid(orderId: unknown, message: string) {
    const order = orderId
      ? await this.OrderModel.findById(orderId).select('status').lean().exec()
      : null;
    if (order?.status !== PaymentStatusEnum.COMPLETED) {
      throw new BadRequestException(message);
    }
  }

  /** Move a confirmed booking to another deployment stage. */
  async updateDeploymentStatus(
    bookingId: string,
    deploymentStatus: DeploymentStatusEnum,
    /** Only move from this stage (the tracker's Complete), else 400. */
    from?: DeploymentStatusEnum,
  ) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new BadRequestException('Invalid booking id');
    }

    const booking = await this.BookingModel.findOneAndUpdate(
      {
        _id: bookingId,
        status: OrderStatusEnum.CONFIRMED,
        ...(from ? { deploymentStatus: from } : {}),
      },
      { $set: { deploymentStatus } },
      { returnDocument: 'after', runValidators: true },
    ).exec();
    if (booking) {
      const order = await this.OrderModel.findById(booking.order)
        .select('brandName')
        .lean()
        .exec()
        .catch(() => null);
      await this.activityService.record({
        type: ActivityTypeEnum.DEPLOYMENT_STATUS_CHANGED,
        description: campaignLabel(order?.brandName, booking.reference),
        status: deploymentStatus,
        entityType: ActivityEntityEnum.BOOKING,
        entityId: booking._id,
        actor: booking.user,
      });
      return booking;
    }

    if (
      from &&
      (await this.BookingModel.exists({
        _id: bookingId,
        status: OrderStatusEnum.CONFIRMED,
      }))
    ) {
      throw new BadRequestException(
        'This campaign was just updated by someone else. Reload and try again',
      );
    }
    // Tell a missing booking apart from one that is not confirmed yet.
    if (await this.BookingModel.exists({ _id: bookingId })) {
      throw new BadRequestException('Only confirmed bookings can be deployed');
    }
    throw new NotFoundException('Booking not found');
  }

  /**
   * The Booking Status dropdown on the admin Bookings & Orders page.
   * - Cancelled is final; a confirmed booking can only be cancelled.
   * - Confirming checks no other confirmed booking holds the board on
   *   those dates, then starts the deployment (see the booking schema).
   * - Cancelling a confirmed booking takes it out of deployment.
   * Confirming and cancelling are logged in the Activity History.
   */
  async updateBookingStatus(
    bookingId: string,
    status: OrderStatusEnum,
    extraSet: Partial<Booking> = {},
  ) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new NotFoundException('Booking not found');
    }

    const booking = await this.BookingModel.findById(bookingId)
      .populate<{
        billboard: { productType?: string; mediaType?: string } | null;
      }>('billboard', 'productType mediaType')
      .orFail(new NotFoundException('Booking not found'))
      .exec();
    const current = booking.status;

    if (current === status) {
      return booking;
    }
    if (current === OrderStatusEnum.CANCELLED) {
      throw new BadRequestException('Cancelled bookings cannot be changed');
    }
    if (
      current === OrderStatusEnum.CONFIRMED &&
      status !== OrderStatusEnum.CANCELLED
    ) {
      throw new BadRequestException('Confirmed bookings can only be cancelled');
    }

    if (status === OrderStatusEnum.CONFIRMED) {
      await this.assertOrderPaid(booking.order, BOOKING_AWAITING_PAYMENT);
      await this.assertNotAlreadyBooked([
        {
          billboardId: String(booking.populated('billboard') ?? ''),
          name:
            booking.billboard?.productType ||
            booking.billboard?.mediaType ||
            'This board',
          startDate: booking.startDate,
          endDate:
            booking.endDate ??
            endDateOf(booking.startDate, booking.durationInMonths ?? 0),
        },
      ]);
    }

    const update: Record<string, unknown> = { $set: { ...extraSet, status } };
    if (status === OrderStatusEnum.CANCELLED) {
      update.$unset = { deploymentStatus: 1 };
    }

    // Matching the status read above: two admins can't both change it.
    const updated = await this.BookingModel.findOneAndUpdate(
      { _id: bookingId, status: current },
      update,
      { returnDocument: 'after', runValidators: true },
    ).exec();
    if (!updated) {
      throw new BadRequestException(
        'This booking was just changed by someone else. Reload and try again',
      );
    }

    const type = {
      [OrderStatusEnum.CONFIRMED]: ActivityTypeEnum.BOOKING_CONFIRMED,
      [OrderStatusEnum.CANCELLED]: ActivityTypeEnum.BOOKING_CANCELLED,
    }[status as string];
    if (type) {
      const order = await this.OrderModel.findById(updated.order)
        .select('brandName')
        .lean()
        .exec()
        .catch(() => null);
      await this.activityService.record({
        type,
        description: campaignLabel(order?.brandName, updated.reference),
        status,
        entityType: ActivityEntityEnum.BOOKING,
        entityId: updated._id,
        actor: updated.user,
      });
    }

    return updated;
  }

  /**
   * The Cancel Booking dialog. Same rules as choosing CANCELLED in the
   * status dropdown (final; leaves deployment), and keeps the reason. A
   * cancelled booking no longer holds its board, so the dates can be
   * booked again. Payments are not refunded here: use Transactions.
   */
  async cancelBooking(
    bookingId: string,
    { reason, note }: CancelBookingDTO,
    adminId?: string,
  ) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new NotFoundException('Booking not found');
    }
    const booking = await this.BookingModel.findById(bookingId)
      .select('status')
      .lean()
      .orFail(new NotFoundException('Booking not found'))
      .exec();
    if (booking.status === OrderStatusEnum.CANCELLED) {
      throw new BadRequestException('This booking is already cancelled');
    }

    const extra: Partial<Booking> = {
      cancellationReason: reason,
      cancelledAt: new Date(),
    };
    const trimmed = note?.trim();
    if (trimmed) extra.cancellationNote = trimmed;
    if (adminId && Types.ObjectId.isValid(adminId)) {
      extra.cancelledBy = new Types.ObjectId(adminId);
    }
    extra.cancelledByRole = CancelledByEnum.ADMIN;

    return this.updateBookingStatus(
      bookingId,
      OrderStatusEnum.CANCELLED,
      extra,
    );
  }

  /**
   * My Bookings > Cancel Booking. A customer can cancel their own booking
   * until it is confirmed (a confirmed campaign goes through support). The
   * board is freed as with an admin cancel, and the team is notified; a
   * paid order is not refunded here (refunds go through Transactions).
   */
  async cancelByCustomer(
    bookingId: string,
    userId: string,
    {
      reason = BookingCancellationReasonEnum.CUSTOMER_REQUESTED,
      note,
    }: { reason?: BookingCancellationReasonEnum; note?: string } = {},
  ) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new NotFoundException('Booking not found');
    }
    const booking = await this.BookingModel.findOne({
      _id: bookingId,
      user: String(userId),
    })
      .select('status')
      .lean()
      .orFail(new NotFoundException('Booking not found'))
      .exec();
    if (booking.status === OrderStatusEnum.CANCELLED) {
      throw new BadRequestException('This booking is already cancelled');
    }
    if (booking.status === OrderStatusEnum.CONFIRMED) {
      throw new BadRequestException(CONFIRMED_CANCEL_BY_SUPPORT);
    }

    const extra: Partial<Booking> = {
      cancellationReason: reason,
      cancelledAt: new Date(),
      cancelledByRole: CancelledByEnum.CUSTOMER,
    };
    const trimmed = note?.trim();
    if (trimmed) extra.cancellationNote = trimmed;

    return this.updateBookingStatus(
      bookingId,
      OrderStatusEnum.CANCELLED,
      extra,
    );
  }

  /**
   * Renew Campaign: the board card, the renewal dates and the Renewal Cost
   * Estimate for durationInMonths, at today's price and checkout fee. An
   * estimate only: it does not check the dates are free (the team does,
   * and Submit Renewal Request checks again). pendingRenewal is the renewal
   * already asked for, if any.
   */
  async renewalEstimate(
    userId: string,
    bookingId: string,
    durationInMonths: number,
    now = new Date(),
  ) {
    const source = await this.renewalSource(userId, bookingId);
    const [found] = await this.billboardService.getBillboardsByIds([
      (source.billboard as unknown as Types.ObjectId).toString(),
    ]);
    if (!found) throw new NotFoundException('Billboard not found');
    const [board] = await this.billboardService.presentBoards([found], now);

    const currentEnd =
      source.endDate ??
      endDateOf(source.startDate, source.durationInMonths ?? 0);
    const startDate = this.renewalStart(currentEnd, now);
    const start = DateTime.fromISO(startDate, { zone: TIME_ZONE }).toJSDate();
    const pricePerMonth = board.currentPrice;
    const pending = await this.pendingRenewal(source._id);

    return {
      bookingId: source._id,
      reference: source.reference,
      board: {
        billboardId: board._id,
        name: board.productType || board.mediaType || 'Billboard',
        mediaType: board.mediaType ?? null,
        size: boardSize(board),
        location: placeOf(board.locationAddress, board.state),
        photo: board.photos[0] ?? null,
        pricePerMonth,
      },
      currentEndDate: currentEnd,
      expiresInDays: Math.max(
        0,
        Math.ceil((currentEnd.getTime() - now.getTime()) / (24 * 3600 * 1000)),
      ),
      renewal: {
        startDate,
        endDate: endDateOf(start, durationInMonths),
        durationInMonths,
      },
      estimate: {
        pricePerMonth,
        durationInMonths,
        ...paymentTotals(
          [roundMoney(pricePerMonth * durationInMonths)],
          await this.pricing.checkoutFee(),
        ),
      },
      pendingRenewal: pending,
    };
  }

  /**
   * Submit Renewal Request: books the same board again from the day the
   * campaign ends (today if it has ended), for durationInMonths, as a Pay
   * Later order with the campaign's brand details and artwork. The new
   * booking is PENDING and marked as a renewal of this one: the team checks
   * availability with the media partner and confirms it once it is paid
   * (POST /orders/{orderId}/pay). One open renewal per campaign.
   */
  async requestRenewal(
    userId: string,
    email: string,
    bookingId: string,
    durationInMonths: number,
    now = new Date(),
  ) {
    const source = await this.renewalSource(userId, bookingId);
    if (await this.pendingRenewal(source._id)) {
      throw new BadRequestException(RENEWAL_ALREADY_REQUESTED);
    }
    const order = source.order;
    const currentEnd =
      source.endDate ??
      endDateOf(source.startDate, source.durationInMonths ?? 0);
    const startDate = this.renewalStart(currentEnd, now);

    const saved = await this.initiateOrderPayment(
      userId,
      {
        orderItems: [
          {
            billboardId: (
              source.billboard as unknown as Types.ObjectId
            ).toString(),
            durationInMonths,
            startDate: startDate as unknown as Date,
          },
        ],
        brandName: order?.brandName ?? '',
        industry: order?.industry ?? '',
        campaignObjective: order?.campaignObjective ?? '',
        additionalInfo: order?.additionalInfo,
        documents: order?.documents ?? [],
        paymentType: PaymentType.PAY_LATER,
        // Accepted when the campaign was first booked.
        acceptTermsAndConditions: true,
      },
      email,
      source._id,
    );
    const json = saved as unknown as {
      _id: Types.ObjectId;
      bookingRef?: string;
      totalAmount: number;
      bookings: {
        _id: Types.ObjectId;
        reference: string;
        status: string;
        startDate: Date;
        endDate?: Date;
        durationInMonths: number;
      }[];
    };
    const booking = json.bookings[0];
    return {
      orderId: json._id,
      bookingRef: json.bookingRef ?? null,
      bookingId: booking?._id ?? null,
      reference: booking?.reference ?? null,
      bookingStatus: booking?.status ?? OrderStatusEnum.PENDING,
      renewedFrom: source._id,
      currentEndDate: currentEnd,
      startDate: booking?.startDate ?? null,
      endDate: booking?.endDate ?? null,
      durationInMonths,
      totalAmount: json.totalAmount,
    };
  }

  /** The campaign to renew: the customer's own confirmed booking. */
  private async renewalSource(userId: string, bookingId: string) {
    if (!Types.ObjectId.isValid(bookingId)) {
      throw new NotFoundException('Booking not found');
    }
    const booking = await this.BookingModel.findOne({
      _id: bookingId,
      user: String(userId),
    })
      .select(
        'reference status billboard startDate endDate durationInMonths order',
      )
      .populate<{
        order: {
          brandName?: string;
          industry?: string;
          campaignObjective?: string;
          additionalInfo?: string;
          documents?: string[];
        } | null;
      }>(
        'order',
        'brandName industry campaignObjective additionalInfo documents',
      )
      .lean<
        Omit<Booking, 'order'> & {
          _id: Types.ObjectId;
          order: {
            brandName?: string;
            industry?: string;
            campaignObjective?: string;
            additionalInfo?: string;
            documents?: string[];
          } | null;
        }
      >()
      .exec();
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.status !== OrderStatusEnum.CONFIRMED || !booking.billboard) {
      throw new BadRequestException(RENEWAL_NEEDS_CONFIRMED);
    }
    return booking;
  }

  /** The first day of a renewal: when the campaign ends, or today. */
  private renewalStart(currentEnd: Date, now: Date) {
    const endDay = lagosDay(currentEnd) as string;
    const today = lagosDay(now) as string;
    return endDay > today ? endDay : today;
  }

  /** The renewal of this campaign still open (not cancelled), if any. */
  private async pendingRenewal(bookingId: Types.ObjectId) {
    const open = await this.BookingModel.findOne({
      renewedFrom: bookingId,
      status: { $ne: OrderStatusEnum.CANCELLED },
    })
      .select('reference status startDate durationInMonths order')
      .lean()
      .exec();
    return open
      ? {
          bookingId: open._id,
          reference: open.reference,
          bookingStatus: open.status,
          startDate: open.startDate ?? null,
          durationInMonths: open.durationInMonths ?? null,
          orderId: open.order ?? null,
        }
      : null;
  }

  async getBookingTotals(period: BookingPeriodEnum = BookingPeriodEnum.WEEK) {
    const timezone = 'Africa/Lagos';
    const groups = await this.BookingModel.aggregate<{
      start: Date;
      total: number;
    }>([
      { $match: { createdAt: { $type: 'date' } } },
      {
        $group: {
          _id: {
            $dateTrunc: {
              date: '$createdAt',
              unit: period,
              timezone,
              ...(period === BookingPeriodEnum.WEEK
                ? { startOfWeek: 'monday' }
                : {}),
            },
          },
          total: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, start: '$_id', total: 1 } },
    ]).exec();

    return { period, timezone, groups };
  }

  async getWeeklyBookingComparison(status?: OrderStatusEnum) {
    const statusFilter = status === undefined ? {} : { status };
    const now = DateTime.now().setZone('Africa/Lagos');
    const thisWeekStart = now.startOf('week').toJSDate();
    const lastWeekStart = now.startOf('week').minus({ weeks: 1 }).toJSDate();
    const asOf = now.toJSDate();
    const [thisWeekTotal, lastWeekTotal] = await Promise.all([
      this.BookingModel.countDocuments({
        ...statusFilter,
        createdAt: { $gte: thisWeekStart, $lt: asOf },
      }).exec(),
      this.BookingModel.countDocuments({
        ...statusFilter,
        createdAt: { $gte: lastWeekStart, $lt: thisWeekStart },
      }).exec(),
    ]);
    const difference = thisWeekTotal - lastWeekTotal;

    return {
      timezone: 'Africa/Lagos',
      thisWeek: { start: thisWeekStart, end: asOf, total: thisWeekTotal },
      lastWeek: {
        start: lastWeekStart,
        end: thisWeekStart,
        total: lastWeekTotal,
      },
      difference,
      percentageChange:
        lastWeekTotal === 0
          ? thisWeekTotal === 0
            ? 0
            : null
          : Number(((difference / lastWeekTotal) * 100).toFixed(2)),
    };
  }

  async getPayLaterOrders(userId: string) {
    const orders = await this.OrderModel.find({
      userId,
      paymentType: PaymentType.PAY_LATER,
    })
      .sort({ createdAt: -1, _id: -1 })
      .exec();
    return Promise.all(
      orders.map((order) => this.withReadableDocuments(order)),
    );
  }

  async getOrderById(id: string, userId: string) {
    if (!Types.ObjectId.isValid(id)) {
      const error = new BadRequestException('Invalid order ID');
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }

    // Board names and places for the success and saved booking pages.
    const order = await this.OrderModel.findOne({ _id: id, userId })
      .populate({
        path: 'bookings.billboard',
        select: ORDER_BOARD_FIELDS,
      })
      .exec();
    if (!order) {
      const error = new NotFoundException('Order not found');
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }
    return this.withReadableDocuments(order);
  }

  /**
   * The Booking Summary and Payment Information panels: one line per board
   * with its dates and amount, then subtotal, service fee, VAT and total.
   * Throws when a board can't be booked as asked, so the page can show why
   * before the customer pays. initiateOrderPayment charges exactly this.
   */
  async getBookingSummary(orderItems: OrderItemDTO[], now = new Date()) {
    const { items, ...totals } = await this.priceOrder(orderItems, now);
    return {
      ...totals,
      // The board's normal price and its partner stay internal.
      items: items.map((line) =>
        without(line, ['listPricePerMonth', 'partnerCode']),
      ),
    };
  }

  /**
   * getBookingSummary with what placing the order also needs: each board's
   * normal price (for the commission) and its Media Partner ID code.
   */
  private async priceOrder(
    orderItems: OrderItemDTO[],
    now = new Date(),
    renewal = false,
  ) {
    const ids = orderItems.map((item) => item.billboardId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Each board can only be booked once');
    }

    const found = await this.billboardService.getBillboardsByIds(ids);
    const boards = new Map(
      (await this.billboardService.presentBoards(found, now)).map((board) => [
        String(board._id),
        board,
      ]),
    );

    const lines = orderItems.map((item) => {
      const board = boards.get(item.billboardId);
      if (!board) {
        throw new NotFoundException('Billboard not found');
      }

      const name = board.productType || board.mediaType || 'Billboard';
      // A renewal books the board the customer is on now, so it only needs
      // the board to be open for booking; the dates are checked below.
      if (renewal) {
        if (board.approvalStatus !== BillBoardApprovalEnum.Approved) {
          throw new BadRequestException(
            `${name}: This board is not open for booking`,
          );
        }
      } else if (!board.bookable) {
        throw new BadRequestException(`${name}: ${board.unavailableReason}`);
      }
      if (!item.startDate) {
        throw new BadRequestException(`Pick a start date for ${name}`);
      }

      const startDate = new Date(item.startDate);
      if (lagosDay(startDate)! < lagosDay(now)!) {
        throw new BadRequestException(
          `${name}: start date cannot be in the past`,
        );
      }

      return {
        billboardId: item.billboardId,
        name,
        mediaType: board.mediaType,
        location: placeOf(board.locationAddress, board.state),
        photo: board.photos[0] ?? null,
        startDate,
        endDate: endDateOf(startDate, item.durationInMonths),
        durationInMonths: item.durationInMonths,
        pricePerMonth: board.currentPrice,
        amount: roundMoney(board.currentPrice * item.durationInMonths),
        listPricePerMonth:
          (board.price as number | undefined) ?? board.currentPrice,
        partnerCode: board.partnerId ?? null,
      };
    });

    await this.assertNotAlreadyBooked(lines);

    return {
      count: lines.length,
      items: lines,
      ...paymentTotals(
        lines.map((line) => line.amount),
        await this.pricing.checkoutFee(),
      ),
    };
  }

  /**
   * The Booking Commission of each line, with the settings of now, and the
   * media partner account of each board (null when its Media Partner ID
   * isn't linked to an account).
   */
  private async commissionsOf(
    lines: {
      listPricePerMonth: number;
      durationInMonths: number;
      amount: number;
      partnerCode: string | null;
    }[],
  ) {
    const config = await this.pricing.bookingCommission();
    const codes = [
      ...new Set(lines.map((line) => line.partnerCode).filter(Boolean)),
    ] as string[];
    const accounts = new Map(
      await Promise.all(
        codes.map(
          async (code) =>
            [code, await this.partnerLinks.accountIdOf(code)] as const,
        ),
      ),
    );

    return lines.map((line) => {
      const mediaPartner = line.partnerCode
        ? (accounts.get(line.partnerCode) ?? null)
        : null;
      const result = bookingCommissionOf(
        { ...line, mediaPartnerId: mediaPartner ? String(mediaPartner) : null },
        config,
      );
      const applied =
        config.appliesTo === CommissionScopeEnum.ALL_BOOKINGS ||
        (!!mediaPartner &&
          config.mediaPartnerIds.includes(String(mediaPartner)));
      return {
        mediaPartner,
        ...result,
        commissionRule: {
          commissionType: config.commissionType,
          rate: config.rate,
          calculatedOn: config.calculatedOn,
          applied,
        },
      };
    });
  }

  /**
   * Refuses dates that overlap a confirmed booking of the same board.
   * Bookings from before endDate was stored get it worked out here.
   */
  private async assertNotAlreadyBooked(
    lines: {
      billboardId: string;
      name: string;
      startDate: Date;
      endDate: Date;
    }[],
  ) {
    const confirmed = await this.BookingModel.find({
      billboard: { $in: lines.map((line) => line.billboardId) },
      status: OrderStatusEnum.CONFIRMED,
      startDate: { $lt: new Date(Math.max(...lines.map((l) => +l.endDate))) },
    })
      .select('billboard startDate endDate durationInMonths')
      .lean()
      .exec();

    for (const line of lines) {
      const clash = confirmed.find((booking) => {
        if (
          (booking.billboard as unknown as Types.ObjectId).toString() !==
          line.billboardId
        )
          return false;
        const end =
          booking.endDate ??
          endDateOf(booking.startDate, booking.durationInMonths ?? 0);
        return booking.startDate < line.endDate && end > line.startDate;
      });

      if (clash) {
        const until =
          clash.endDate ??
          endDateOf(clash.startDate, clash.durationInMonths ?? 0);
        throw new BadRequestException(
          `${line.name} is already booked until ${lagosDay(until)}. Pick a later start date`,
        );
      }
    }
  }

  async initiateOrderPayment(
    userId: string,
    // The URLs only go to Paystack; they are not saved with the order.
    {
      orderItems,
      redirect_url,
      cancel_url,
      ...createOrderDto
    }: CreateOrderPaymentDTO,
    email: string,
    // Set by Renew Campaign: the campaign the new booking renews.
    renewedFrom?: Types.ObjectId,
  ) {
    const summary = await this.priceOrder(
      orderItems,
      new Date(),
      !!renewedFrom,
    );
    const billboardIds = summary.items.map((line) => line.billboardId);
    const commissions = await this.commissionsOf(summary.items);

    const oderId = new Types.ObjectId();

    // Boards this customer booked before: those bookings are renewals.
    const bookedBefore = new Set(
      (
        await this.BookingModel.distinct('billboard', {
          user: userId,
          billboard: { $in: billboardIds },
          status: { $ne: OrderStatusEnum.CANCELLED },
        }).exec()
      ).map(String),
    );

    const session = await this.OrderModel.startSession();
    try {
      session.startTransaction();
      const bookings = await this.BookingModel.insertMany(
        summary.items.map((line, index) => ({
          billboard: line.billboardId,
          startDate: line.startDate,
          endDate: line.endDate,
          durationInMonths: line.durationInMonths,
          pricePerMonth: line.pricePerMonth,
          amount: line.amount,
          listPricePerMonth: line.listPricePerMonth,
          ...commissions[index],
          // Unknown partner: leave the field out rather than store null.
          mediaPartner: commissions[index].mediaPartner ?? undefined,
          renewal: !!renewedFrom || bookedBefore.has(line.billboardId),
          ...(renewedFrom ? { renewedFrom } : {}),
          user: userId,
          order: oderId,
        })),
        { session },
      );

      const order = new this.OrderModel({
        _id: oderId,
        ...createOrderDto,
        // Signed links sent back are saved as their plain links.
        ...(createOrderDto.documents && {
          documents: this.fileService.toStoredUrls(createOrderDto.documents),
        }),
        userId,
        bookings,
        subtotal: summary.subtotal,
        serviceFee: summary.serviceFee,
        serviceFeePaidBy: summary.serviceFeePaidBy,
        absorbedServiceFee: summary.absorbedServiceFee,
        vat: summary.vat,
        totalAmount: summary.total,
      });

      // Pay Later only saves the booking: Paystack is called when the
      // customer clicks Resume & Pay (see resumePayment), so saving never
      // fails because of Paystack.
      if (order.paymentType !== PaymentType.PAY_LATER) {
        order.paymentReference = order.reference;
        order.paymentLink = await this.paymentService.initializePayment(
          email,
          order.totalAmount,
          order.paymentReference,
          { redirect_url, cancel_url },
        );
      }
      order.status = PaymentStatusEnum.PENDING;

      await order.save({ session });
      if (order.paymentReference) {
        await this.transactionService.start(
          {
            orderId: order._id,
            userId,
            amount: order.totalAmount,
            paymentReference: order.paymentReference,
          },
          session,
        );
      }
      await order.populate({
        path: 'bookings.billboard',
        select: ORDER_BOARD_FIELDS,
        options: { session },
      });
      await session.commitTransaction();
      await this.activityService.record({
        type: ActivityTypeEnum.NEW_BOOKING_ORDER,
        description: campaignLabel(order.brandName, order.bookingRef),
        status: OrderStatusEnum.PENDING,
        entityType: ActivityEntityEnum.ORDER,
        entityId: order._id,
        actor: userId,
      });
      // The order is saved: a cart that fails to clear must not fail it.
      await this.cartService
        .removeBoards(userId, billboardIds)
        .catch((error: unknown) =>
          this.logger.error(
            'Could not remove booked boards from the cart',
            error instanceof Error ? error.stack : String(error),
          ),
        );
      return this.withReadableDocuments(order);
    } catch (error) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }
      throw error;
    } finally {
      await session.endSession();
    }
  }

  /**
   * Resume & Pay for a saved Pay Later booking. Unpaid bookings don't hold
   * their boards, so this checks again that every board can still be booked
   * for its dates (first to pay wins), then creates a Paystack link for the
   * amount saved with the booking. Returns { paymentLink, paymentReference }.
   */
  async resumePayment(
    id: string,
    userId: string,
    email: string,
    urls: PaymentUrls = {},
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Order not found');
    }

    const order = await this.OrderModel.findOne({ _id: id, userId })
      .orFail(new NotFoundException('Order not found'))
      .exec();

    if (order.status === PaymentStatusEnum.COMPLETED) {
      throw new BadRequestException('This booking is already paid');
    }
    if (order.status === PaymentStatusEnum.REFUNDED) {
      throw new BadRequestException('This booking was refunded');
    }

    const bookings = await this.BookingModel.find({
      order: order._id.toString(),
    })
      .lean()
      .exec();
    if (
      !bookings.length ||
      bookings.some(
        (booking) => !UNPAID_BOOKING_STATUSES.includes(booking.status),
      )
    ) {
      throw new BadRequestException('This booking can no longer be paid');
    }

    await this.getBookingSummary(
      bookings.map((booking) => ({
        billboardId: (
          booking.billboard as unknown as Types.ObjectId
        ).toString(),
        durationInMonths: booking.durationInMonths,
        startDate: booking.startDate,
      })),
    );

    // Paystack takes each reference once, so every attempt gets its own.
    order.paymentReference = `${order.reference}-${Date.now().toString(36)}`;
    order.paymentLink = await this.paymentService.initializePayment(
      email,
      order.totalAmount,
      order.paymentReference,
      urls,
    );
    await order.save();
    await this.transactionService.start({
      orderId: order._id,
      userId,
      amount: order.totalAmount,
      paymentReference: order.paymentReference,
    });

    return {
      paymentLink: order.paymentLink,
      paymentReference: order.paymentReference,
    };
  }
}
