import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DateTime } from 'luxon';
import { Model, mongo, QueryFilter, Types } from 'mongoose';
import { CacheService } from '@app/util/cache/service/cache.services';
import { OtpTypeEnum } from '@app/util/otp/dto/otp.dto';
import { OtpService } from '@app/util/otp/services/otp.service';
import { base64Encode, randomDigits } from '@app/util';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import {
  customerDeactivatedTemplate,
  customerNudgeTemplate,
  customerReactivatedTemplate,
} from 'src/notification/templates/account-emails';
import {
  BookingPeriodEnum,
  OPEN_BOOKING_STATUSES,
  UNPAID_BOOKING_STATUSES,
} from 'src/order/enum/order.enum';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import { lagosDay, TIME_ZONE } from 'src/order/service/booking-pricing';
import { TransactionRangeEnum } from 'src/transaction/dto/transaction.dto';
import {
  csvCell,
  MAX_EXPORT_ROWS,
  metric,
} from 'src/transaction/service/admin-transaction.service';
import { splitName } from 'src/media-partner/service/partner-admin.service';
import {
  DEACTIVATION_REASON_LABELS,
  DeactivationReasonEnum,
  NUDGE_REASON_LABELS,
  NudgeReasonEnum,
  UserStatusEnum,
} from 'src/users/dto/user.dto';
import { User } from 'src/users/schema/users.schema';
import {
  AdminUpdateCustomerDto,
  CustomerFilterDto,
  CustomerListDto,
  DeactivateCustomerDto,
  NudgeCustomerDto,
} from '../dto/customer.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

/** One nudge per customer per day, whatever the reason. */
export const CUSTOMER_NUDGE_GAP_MS = DAY_MS;

/** How long a verify link sent by a nudge works (as at sign-up). */
const VERIFY_MINUTES = 24 * 60;

/** Unpaid bookings listed in a payment nudge. */
const NUDGE_BOOKINGS_SHOWN = 5;

type UnpaidBooking = {
  reference: string;
  startDate?: Date;
  billboard?: {
    productType?: string;
    mediaType?: string;
    city?: string;
    state?: string;
  } | null;
};

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type CustomerRow = User & { _id: Types.ObjectId };

const STATUS_LABELS: Record<string, string> = {
  [UserStatusEnum.ACTIVE]: 'Active',
  [UserStatusEnum.DEACTIVATED]: 'Deactivated',
  [UserStatusEnum.AWAITING_EMAIL_VERIFICATION]: 'Awaiting email verification',
};

/** The reason as the customer and the activity log see it. */
const reasonText = (reason: DeactivationReasonEnum, note?: string | null) => {
  const label = DEACTIVATION_REASON_LABELS[reason];
  const typed = note?.trim();
  if (!typed) return label;
  return reason === DeactivationReasonEnum.CUSTOM
    ? typed
    : `${label}: ${typed}`;
};

/**
 * The admin Customers pages: cards, Sign up Rate, the table, Export CSV,
 * and Manage (Edit details, Deactivate / Activate Account, Delete). The
 * details page's information and history tables live in CustomerService.
 */
@Injectable()
export class CustomerAdminService {
  private readonly logger = new Logger(CustomerAdminService.name);

  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    private readonly activityService: ActivityService,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService,
    private readonly otpService: OtpService,
    @InjectQueue('EMAIL_QUEUE') private readonly emailQueue: Queue,
  ) {}

  /**
   * Total, Active, Inactive (deactivated or not yet verified) and New This
   * Month, now and 7 days ago. The past figures are rebuilt from when each
   * customer joined, verified, was deactivated, activated or deleted.
   */
  async getStats(now = new Date()) {
    const weekAgo = new Date(now.getTime() - WEEK_MS);
    const counts = async (at: Date) => {
      const existed = {
        createdAt: { $lte: at },
        $or: [{ deletedAt: null }, { deletedAt: { $gt: at } }],
      };
      const activeThen = {
        $or: [
          {
            status: UserStatusEnum.ACTIVE,
            $and: [
              {
                $or: [
                  { verifiedAt: { $exists: false } },
                  { verifiedAt: { $lte: at } },
                ],
              },
              {
                $or: [
                  { reactivatedAt: { $exists: false } },
                  { reactivatedAt: { $lte: at } },
                ],
              },
            ],
          },
          // Deactivated since then, and active before it.
          {
            status: UserStatusEnum.DEACTIVATED,
            'deactivation.at': { $gt: at },
            'deactivation.previousStatus': UserStatusEnum.ACTIVE,
          },
        ],
      };
      const monthStart = DateTime.fromJSDate(at)
        .setZone(TIME_ZONE)
        .startOf('month')
        .toJSDate();
      const [total, active, newThisMonth] = await Promise.all([
        this.users.countDocuments(existed).exec(),
        this.users.countDocuments({ $and: [existed, activeThen] }).exec(),
        this.users
          .countDocuments({
            $and: [existed, { createdAt: { $gte: monthStart, $lte: at } }],
          })
          .exec(),
      ]);
      return { total, active, inactive: total - active, newThisMonth };
    };
    const [current, lastWeek] = await Promise.all([
      counts(now),
      counts(weekAgo),
    ]);
    return {
      totalCustomers: metric(current.total, lastWeek.total),
      activeCustomers: metric(current.active, lastWeek.active),
      inactiveCustomers: metric(current.inactive, lastWeek.inactive),
      newThisMonth: metric(current.newThisMonth, lastWeek.newThisMonth),
    };
  }

  /**
   * Sign up Rate: sign-ups in each day of this week or month, or each month
   * of this year (Lagos time), with 0 where there were none. Deleted
   * customers still count: they did sign up.
   */
  async getSignups(period: BookingPeriodEnum, now = new Date()) {
    const unit = period === BookingPeriodEnum.YEAR ? 'month' : 'day';
    const start = DateTime.fromJSDate(now).setZone(TIME_ZONE).startOf(period);
    const end = start.plus({ [`${period}s`]: 1 });
    const counted = await this.users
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

  /** The Customers table: newest first, paged. */
  async list(dto: CustomerListDto, now = new Date()) {
    const { page = 1, limit = 10 } = dto;
    const match = this.match(dto, now);
    const [customers, count] = await Promise.all([
      this.users
        .find(match)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<CustomerRow[]>()
        .exec(),
      this.users.countDocuments(match).exec(),
    ]);
    const bookingCounts = await this.bookingCounts(customers);
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: customers.map((customer) => ({
        customerId: customer._id,
        name: customer.fullName ?? null,
        email: customer.email,
        phoneNumber: customer.phoneNumber ?? null,
        totalBookings: bookingCounts.get(customer._id.toString()) ?? 0,
        dateJoined: customer.createdAt ?? null,
        status: customer.status,
      })),
    };
  }

  /** Export Customer List > Download. */
  async exportCsv(dto: CustomerFilterDto, now = new Date()) {
    const customers = await this.users
      .find(this.match(dto, now))
      .sort({ createdAt: -1, _id: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean<CustomerRow[]>()
      .exec();
    const [bookingCounts, spend] = await Promise.all([
      this.bookingCounts(customers),
      this.spend(customers),
    ]);

    const header = [
      'Customer ID',
      'First Name',
      'Last Name',
      'Email Address',
      'Phone Number',
      'Total Bookings',
      'Total Spend',
      'Account Status',
      'Date Joined',
    ];
    const lines = customers.map((customer) => {
      const id = customer._id.toString();
      const [first, last] = splitName(customer.fullName);
      return [
        id,
        first,
        last,
        customer.email,
        customer.phoneNumber,
        bookingCounts.get(id) ?? 0,
        spend.get(id) ?? 0,
        STATUS_LABELS[customer.status] ?? customer.status,
        customer.createdAt
          ? DateTime.fromJSDate(customer.createdAt)
              .setZone(TIME_ZONE)
              .toFormat('yyyy-MM-dd')
          : '',
      ]
        .map(csvCell)
        .join(',');
    });
    const day = DateTime.fromJSDate(now)
      .setZone(TIME_ZONE)
      .toFormat('yyyyMMdd');
    return {
      filename: `customers-${day}.csv`,
      content: [header.join(','), ...lines].join('\r\n') + '\r\n',
    };
  }

  /** Manage > Edit details. A new email must not belong to anyone else. */
  async update(id: string, dto: AdminUpdateCustomerDto, adminId?: string) {
    const customer = await this.find(id);
    const set: Partial<User> = {};
    if (dto.fullName !== undefined) set.fullName = dto.fullName.trim();
    if (dto.phoneNumber !== undefined) set.phoneNumber = dto.phoneNumber.trim();
    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (email !== customer.email) {
        const taken = await this.users
          .exists({ email, _id: { $ne: customer._id } })
          .exec();
        if (taken) {
          throw new ConflictException(
            'Another account already uses this email',
          );
        }
        set.email = email;
      }
    }

    if (!Object.keys(set).length) return this.view(customer);

    let updated: CustomerRow | null;
    try {
      updated = await this.users
        .findOneAndUpdate(
          { _id: customer._id, deletedAt: null },
          { $set: set },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<CustomerRow>()
        .exec();
    } catch (error: unknown) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        throw new ConflictException('Another account already uses this email');
      }
      throw error;
    }
    if (!updated) throw new NotFoundException('Customer not found');

    await this.record(ActivityTypeEnum.CUSTOMER_DETAILS_UPDATED, updated, {
      status: updated.status,
      adminId,
    });
    return this.view(updated);
  }

  /**
   * Deactivate: the customer cannot log in, and current sessions end.
   * Bookings and payments are kept. They get an email with the reason.
   */
  async deactivate(id: string, dto: DeactivateCustomerDto, adminId?: string) {
    const customer = await this.find(id);
    if (customer.status === UserStatusEnum.DEACTIVATED) {
      throw new BadRequestException('This account is already deactivated');
    }
    const note = dto.note?.trim();
    const updated = await this.users
      .findOneAndUpdate(
        {
          _id: customer._id,
          deletedAt: null,
          status: { $ne: UserStatusEnum.DEACTIVATED },
        },
        {
          $set: {
            status: UserStatusEnum.DEACTIVATED,
            deactivation: {
              reason: dto.reason,
              ...(note ? { note } : {}),
              at: new Date(),
              ...this.by(adminId),
              previousStatus: customer.status,
            },
          },
        },
        { returnDocument: 'after' },
      )
      .lean<CustomerRow>()
      .exec();
    if (!updated) {
      throw new BadRequestException(
        'This customer was just changed by someone else. Reload and try again',
      );
    }
    await this.endSessions(updated);

    const reason = reasonText(dto.reason, note);
    await this.record(ActivityTypeEnum.CUSTOMER_DEACTIVATED, updated, {
      status: reason,
      adminId,
    });
    await this.email(
      updated.email,
      'Your VAAD account has been deactivated',
      customerDeactivatedTemplate(updated.fullName, reason),
    );
    return this.view(updated);
  }

  /**
   * Activate Account: back to how it was before (ACTIVE, or awaiting
   * email verification if they never verified).
   */
  async reactivate(id: string, adminId?: string) {
    const customer = await this.find(id);
    if (customer.status !== UserStatusEnum.DEACTIVATED) {
      throw new BadRequestException('This account is not deactivated');
    }
    const previous = customer.deactivation?.previousStatus;
    const restored =
      previous === UserStatusEnum.AWAITING_EMAIL_VERIFICATION
        ? UserStatusEnum.AWAITING_EMAIL_VERIFICATION
        : UserStatusEnum.ACTIVE;
    const updated = await this.users
      .findOneAndUpdate(
        {
          _id: customer._id,
          deletedAt: null,
          status: UserStatusEnum.DEACTIVATED,
        },
        {
          $set: { status: restored, reactivatedAt: new Date() },
          $unset: { deactivation: 1 },
        },
        { returnDocument: 'after' },
      )
      .lean<CustomerRow>()
      .exec();
    if (!updated) {
      throw new BadRequestException(
        'This customer was just changed by someone else. Reload and try again',
      );
    }
    await this.record(ActivityTypeEnum.CUSTOMER_REACTIVATED, updated, {
      status: updated.status,
      adminId,
    });
    const base = this.configService.get<string>('FRONTEND_USER_BASEURL', '');
    await this.email(
      updated.email,
      'Your VAAD account is active again',
      customerReactivatedTemplate(updated.fullName, `${base}/auth/login`),
    );
    return this.view(updated);
  }

  /**
   * Delete (soft): the customer disappears from the pages and cannot log
   * in. Refused while they have an unpaid or confirmed booking that has
   * not ended. Their bookings and payments are kept for the records.
   */
  async remove(id: string, adminId?: string) {
    const customer = await this.find(id);
    const openFilter: Record<string, unknown> = {
      user: customer._id.toString(),
      status: { $in: OPEN_BOOKING_STATUSES },
      $expr: {
        $gte: [
          {
            $dateAdd: {
              startDate: '$startDate',
              unit: 'month',
              amount: { $ifNull: ['$durationInMonths', 0] },
            },
          },
          new Date(),
        ],
      },
    };
    const open = await this.bookings
      .exists(openFilter as QueryFilter<Booking>)
      .exec();
    if (open) {
      throw new ConflictException(
        'This customer has active or upcoming bookings. Cancel them or wait until they end before deleting the customer.',
      );
    }

    const updated = await this.users
      .findOneAndUpdate(
        { _id: customer._id, deletedAt: null },
        {
          $set: {
            deletedAt: new Date(),
            deletion: {
              at: new Date(),
              ...this.by(adminId),
              previousStatus: customer.status,
            },
          },
        },
        { returnDocument: 'after' },
      )
      .lean<CustomerRow>()
      .exec();
    if (!updated) throw new NotFoundException('Customer not found');
    await this.endSessions(updated);

    await this.record(ActivityTypeEnum.CUSTOMER_DELETED, updated, {
      status: 'Deleted',
      adminId,
    });
    return { customerId: updated._id, deleted: true };
  }

  /**
   * Manage > Nudge Customer, before sending: which reasons fit this
   * customer now, and whether the daily limit allows a nudge.
   */
  async nudgeOptions(id: string, now = new Date()) {
    const customer = await this.find(id);
    const unpaid = await this.unpaidBookingCount(customer);
    const verified =
      customer.status !== UserStatusEnum.AWAITING_EMAIL_VERIFICATION;
    const blocked = this.nudgeBlock(customer, now);
    const why: Record<NudgeReasonEnum, string | null> = {
      [NudgeReasonEnum.VERIFY_EMAIL]: verified
        ? 'This customer has already verified their email'
        : null,
      [NudgeReasonEnum.COMPLETE_PAYMENT]: !verified
        ? 'This customer has not verified their email yet'
        : unpaid
          ? null
          : 'This customer has no unpaid bookings',
      [NudgeReasonEnum.BOOK_BILLBOARD]: !verified
        ? 'This customer has not verified their email yet'
        : null,
      [NudgeReasonEnum.CUSTOM]: null,
    };
    const suggested = !verified
      ? NudgeReasonEnum.VERIFY_EMAIL
      : unpaid
        ? NudgeReasonEnum.COMPLETE_PAYMENT
        : NudgeReasonEnum.BOOK_BILLBOARD;
    return {
      customerId: customer._id,
      name: customer.fullName ?? null,
      email: customer.email,
      status: customer.status,
      canNudge: !blocked,
      cannotNudgeReason: blocked?.message ?? null,
      nextNudgeAt: blocked?.nextAt ?? null,
      unpaidBookings: unpaid,
      suggested: blocked?.permanent ? null : suggested,
      lastNudge: this.nudgeView(customer),
      nudgeCount: customer.nudgeCount ?? 0,
      reasons: Object.values(NudgeReasonEnum).map((value) => ({
        value,
        label: NUDGE_REASON_LABELS[value],
        needsMessage: value === NudgeReasonEnum.CUSTOM,
        available: !why[value],
        unavailableReason: why[value],
      })),
    };
  }

  /**
   * Manage > Nudge Customer: one email asking the customer to verify their
   * email (with a fresh link), pay for their unpaid bookings, book a
   * billboard, or the admin's own message. Once a day per customer; not
   * for deactivated accounts.
   */
  async nudge(
    id: string,
    dto: NudgeCustomerDto,
    adminId?: string,
    now = new Date(),
  ) {
    const customer = await this.find(id);
    const blocked = this.nudgeBlock(customer, now);
    if (blocked) throw new BadRequestException(blocked.message);

    const verified =
      customer.status !== UserStatusEnum.AWAITING_EMAIL_VERIFICATION;
    if (dto.reason === NudgeReasonEnum.VERIFY_EMAIL && verified) {
      throw new BadRequestException(
        'This customer has already verified their email',
      );
    }
    if (
      !verified &&
      (dto.reason === NudgeReasonEnum.COMPLETE_PAYMENT ||
        dto.reason === NudgeReasonEnum.BOOK_BILLBOARD)
    ) {
      throw new BadRequestException(
        'This customer has not verified their email yet. Nudge them to verify it first',
      );
    }
    let unpaid: UnpaidBooking[] = [];
    let unpaidCount = 0;
    if (dto.reason === NudgeReasonEnum.COMPLETE_PAYMENT) {
      [unpaid, unpaidCount] = await Promise.all([
        this.bookings
          .find(this.unpaidFilter(customer))
          .sort({ createdAt: -1 })
          .limit(NUDGE_BOOKINGS_SHOWN)
          .select('reference startDate billboard')
          .populate('billboard', 'productType mediaType city state')
          .lean<UnpaidBooking[]>()
          .exec(),
        this.unpaidBookingCount(customer),
      ]);
      if (!unpaidCount) {
        throw new BadRequestException('This customer has no unpaid bookings');
      }
    }

    const message = dto.message?.trim() || undefined;
    // Claimed in one update, so two admins cannot both send one.
    const cutoff = new Date(now.getTime() - CUSTOMER_NUDGE_GAP_MS);
    const updated = await this.users
      .findOneAndUpdate(
        {
          _id: customer._id,
          deletedAt: null,
          status: customer.status,
          $or: [
            { lastNudge: { $exists: false } },
            { lastNudge: null },
            { 'lastNudge.at': { $lte: cutoff } },
          ],
        },
        {
          $set: {
            lastNudge: {
              reason: dto.reason,
              ...(message ? { note: message } : {}),
              at: now,
              ...this.by(adminId),
            },
          },
          $inc: { nudgeCount: 1 },
        },
        { returnDocument: 'after' },
      )
      .lean<CustomerRow>()
      .exec();
    if (!updated) {
      throw new BadRequestException(
        'This customer was just nudged or changed by someone else. Reload and try again',
      );
    }

    const { subject, template } = await this.nudgeEmail(
      updated,
      dto.reason,
      message,
      unpaid,
      unpaidCount,
    );
    await this.email(updated.email, subject, template);
    await this.record(ActivityTypeEnum.CUSTOMER_NUDGED, updated, {
      status: NUDGE_REASON_LABELS[dto.reason],
      adminId,
    });
    return {
      customerId: updated._id,
      nudged: true,
      reason: dto.reason,
      reasonLabel: NUDGE_REASON_LABELS[dto.reason],
      message: message ?? null,
      subject,
      sentTo: updated.email,
      nudgedAt: now,
      nextNudgeAt: new Date(now.getTime() + CUSTOMER_NUDGE_GAP_MS),
      nudgeCount: updated.nudgeCount ?? 1,
    };
  }

  /** Why no nudge can be sent now, or null. */
  private nudgeBlock(customer: CustomerRow, now: Date) {
    if (customer.status === UserStatusEnum.DEACTIVATED) {
      return {
        message: 'Activate this account before nudging the customer',
        nextAt: null,
        permanent: true,
      };
    }
    const last = customer.lastNudge?.at?.getTime();
    if (last && now.getTime() - last < CUSTOMER_NUDGE_GAP_MS) {
      return {
        message: 'This customer was nudged in the last 24 hours',
        nextAt: new Date(last + CUSTOMER_NUDGE_GAP_MS),
        permanent: false,
      };
    }
    return null;
  }

  private nudgeView(customer: CustomerRow) {
    const last = customer.lastNudge;
    if (!last) return null;
    return {
      reason: last.reason ?? null,
      reasonLabel: NUDGE_REASON_LABELS[last.reason as NudgeReasonEnum] ?? null,
      message: last.note ?? null,
      at: last.at,
    };
  }

  private unpaidFilter(customer: CustomerRow) {
    return {
      user: customer._id.toString(),
      status: { $in: UNPAID_BOOKING_STATUSES },
    } as QueryFilter<Booking>;
  }

  private unpaidBookingCount(customer: CustomerRow) {
    return this.bookings.countDocuments(this.unpaidFilter(customer)).exec();
  }

  private async nudgeEmail(
    customer: CustomerRow,
    reason: NudgeReasonEnum,
    message: string | undefined,
    unpaid: UnpaidBooking[],
    unpaidCount: number,
  ) {
    const base = this.configService.get<string>('FRONTEND_USER_BASEURL', '');
    const name = customer.fullName;
    switch (reason) {
      case NudgeReasonEnum.VERIFY_EMAIL: {
        // A fresh link: the one from sign-up may have expired.
        const token = randomDigits(10);
        await this.otpService.hashAndSaveOtp(
          { email: customer.email, code: token, type: OtpTypeEnum.SIGN_UP },
          VERIFY_MINUTES,
        );
        const link = `${base}/auth/verify-email?data=${base64Encode(
          JSON.stringify({ token, email: customer.email }),
        )}`;
        return {
          subject: 'Verify your VAAD email to start booking',
          template: customerNudgeTemplate({
            name,
            title: 'Verify your email',
            intro:
              'You signed up for VAAD but have not confirmed your email yet. Confirm it to log in and start booking billboards.',
            message,
            link,
            label: 'Verify email',
            footnote:
              'This link works for 24 hours. Any earlier verify link no longer works.',
          }),
        };
      }
      case NudgeReasonEnum.COMPLETE_PAYMENT: {
        const items = unpaid.map((booking) => {
          const board = booking.billboard;
          const where = [board?.city, board?.state].filter(Boolean).join(', ');
          const what = board?.productType || board?.mediaType || 'A billboard';
          const from = booking.startDate
            ? `, from ${DateTime.fromJSDate(booking.startDate).setZone(TIME_ZONE).toFormat('d LLL yyyy')}`
            : '';
          return `${booking.reference}: ${what}${where ? ` in ${where}` : ''}${from}`;
        });
        const more = unpaidCount - items.length;
        if (more > 0) items.push(`and ${more} more`);
        return {
          subject: 'Your billboard booking is waiting for payment',
          template: customerNudgeTemplate({
            name,
            title: 'Finish your booking',
            intro:
              unpaidCount === 1
                ? 'You have a booking on VAAD that is not paid yet:'
                : 'You have bookings on VAAD that are not paid yet:',
            items,
            message,
            link: `${base}/bookings`,
            label: 'Pay now',
            footnote: 'Boards are only held for you once payment is confirmed.',
          }),
        };
      }
      case NudgeReasonEnum.BOOK_BILLBOARD:
        return {
          subject: 'Find the right billboard for your next campaign',
          template: customerNudgeTemplate({
            name,
            title: 'Ready for your next campaign?',
            intro:
              'Billboards across Nigeria are available to book on VAAD. Browse by location, type and price, and book in a few steps.',
            message,
            link: `${base}/billboards`,
            label: 'Browse billboards',
          }),
        };
      default:
        return {
          subject: 'A message from the VAAD team',
          template: customerNudgeTemplate({
            name,
            title: 'A message from the VAAD team',
            message,
            link: base || '/',
            label: 'Open VAAD',
          }),
        };
    }
  }

  /** The customer after a Manage action, as the details page shows them. */
  private view(customer: CustomerRow) {
    return {
      customerId: customer._id,
      name: customer.fullName ?? null,
      email: customer.email,
      phoneNumber: customer.phoneNumber ?? null,
      status: customer.status,
      dateJoined: customer.createdAt ?? null,
      deactivation: customer.deactivation
        ? {
            reason: customer.deactivation.reason,
            reasonLabel:
              DEACTIVATION_REASON_LABELS[
                customer.deactivation.reason as DeactivationReasonEnum
              ] ?? null,
            note: customer.deactivation.note ?? null,
            at: customer.deactivation.at,
          }
        : null,
    };
  }

  private async bookingCounts(customers: CustomerRow[]) {
    const result = new Map<string, number>();
    if (!customers.length) return result;
    const rows = await this.bookings
      .aggregate<{ _id: string; count: number }>([
        {
          $match: {
            // An aggregate is not cast: match the stored ObjectIds.
            user: { $in: customers.map((c) => c._id) },
          },
        },
        { $group: { _id: { $toString: '$user' }, count: { $sum: 1 } } },
      ])
      .exec();
    for (const row of rows) result.set(row._id, row.count);
    return result;
  }

  /** What each customer paid minus refunds, like Total Spend on the profile. */
  private async spend(customers: CustomerRow[]) {
    const result = new Map<string, number>();
    if (!customers.length) return result;
    const rows = await this.orders
      .aggregate<{ _id: Types.ObjectId; total: number }>([
        {
          $match: {
            userId: { $in: customers.map((c) => c._id) },
            status: PaymentStatusEnum.COMPLETED,
          },
        },
        {
          $group: {
            _id: '$userId',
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
      .exec();
    for (const row of rows) result.set(String(row._id), row.total);
    return result;
  }

  private match(dto: CustomerFilterDto, now: Date) {
    const and: QueryFilter<User>[] = [{ deletedAt: null }];
    if (dto.status) and.push({ status: dto.status });
    const joined = this.dateRange(dto, now);
    if (joined) and.push({ createdAt: joined });
    const search = dto.search?.trim();
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      and.push({
        $or: [
          { fullName: pattern },
          { email: pattern },
          { phoneNumber: pattern },
        ],
      });
    }
    return { $and: and } as QueryFilter<User>;
  }

  /** Whole Lagos days; a preset range wins over from/to. */
  private dateRange(dto: CustomerFilterDto, now: Date) {
    const today = DateTime.fromJSDate(now).setZone(TIME_ZONE).startOf('day');
    if (dto.range === TransactionRangeEnum.LAST_7_DAYS) {
      return { $gte: today.minus({ days: 6 }).toJSDate() };
    }
    if (dto.range === TransactionRangeEnum.LAST_30_DAYS) {
      return { $gte: today.minus({ days: 29 }).toJSDate() };
    }
    if (dto.range === TransactionRangeEnum.ALL) return null;
    if (!dto.from && !dto.to) return null;
    if (dto.from && dto.to && dto.from > dto.to) {
      throw new BadRequestException('from must be on or before to');
    }
    const day = (date: string) =>
      DateTime.fromISO(date, { zone: TIME_ZONE }).startOf('day');
    return {
      ...(dto.from ? { $gte: day(dto.from).toJSDate() } : {}),
      ...(dto.to ? { $lt: day(dto.to).plus({ days: 1 }).toJSDate() } : {}),
    };
  }

  private async find(id: string): Promise<CustomerRow> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Customer not found');
    }
    const customer = await this.users
      .findOne({ _id: id, deletedAt: null })
      .lean<CustomerRow>()
      .exec();
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  private by(adminId?: string) {
    return adminId && Types.ObjectId.isValid(adminId)
      ? { by: new Types.ObjectId(adminId) }
      : {};
  }

  /** Logged-in sessions live in the cache under the customer id. */
  private async endSessions(customer: CustomerRow) {
    try {
      await this.cacheService.delete(customer._id.toString());
    } catch (error) {
      this.logger.error(
        `Could not end the customer's sessions: ${String(error)}`,
      );
    }
  }

  private record(
    type: ActivityTypeEnum,
    customer: CustomerRow,
    { status, adminId }: { status: string; adminId?: string },
  ) {
    return this.activityService.record({
      type,
      description: customer.fullName || customer.email,
      subDescription: customer.email,
      status,
      entityType: ActivityEntityEnum.CUSTOMER,
      entityId: customer._id,
      ...(adminId && Types.ObjectId.isValid(adminId)
        ? { actor: new Types.ObjectId(adminId) }
        : {}),
    });
  }

  private async email(to: string, subject: string, template: string) {
    await this.emailQueue
      .add('send-email', { email: to, subject, template })
      .catch((error: unknown) =>
        this.logger.error(`Could not queue the email: ${String(error)}`),
      );
  }
}
