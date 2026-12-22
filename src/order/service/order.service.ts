import {
  Logger,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Order } from '../schema/order.schema';
import { Model, Types } from 'mongoose';
import { PaymentService } from './payment.service';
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
} from './booking-pricing';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { Booking } from '../schema/booking.schema';
import { DateTime } from 'luxon';
import {
  BookingPeriodEnum,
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

    return this.updateBookingStatus(
      bookingId,
      OrderStatusEnum.CANCELLED,
      extra,
    );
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
  private async priceOrder(orderItems: OrderItemDTO[], now = new Date()) {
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
      if (!board.bookable) {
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
    { orderItems, ...createOrderDto }: CreateOrderPaymentDTO,
    email: string,
  ) {
    const summary = await this.priceOrder(orderItems);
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
          renewal: bookedBefore.has(line.billboardId),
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
  async resumePayment(id: string, userId: string, email: string) {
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
