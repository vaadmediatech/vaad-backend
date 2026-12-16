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
import { Model, QueryFilter, Types } from 'mongoose';
import { CacheService } from '@app/util/cache/service/cache.services';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { Billboard } from 'src/billboard/schema/billboard.schema';
import {
  accountReactivatedTemplate,
  accountSuspendedTemplate,
} from 'src/notification/templates/account-emails';
import { OPEN_BOOKING_STATUSES } from 'src/order/enum/order.enum';
import { Booking } from 'src/order/schema/booking.schema';
import { placeOf, TIME_ZONE } from 'src/order/service/booking-pricing';
import { TransactionRangeEnum } from 'src/transaction/dto/transaction.dto';
import {
  csvCell,
  MAX_EXPORT_ROWS,
  metric,
} from 'src/transaction/service/admin-transaction.service';
import { UserStatusEnum } from 'src/users/dto/user.dto';
import {
  AdminUpdatePartnerDto,
  DeletePartnerDto,
  PartnerBoardsDto,
  PartnerExportDto,
  PartnerFilterDto,
  PartnerListDto,
  SuspendPartnerDto,
} from '../dto/partner-admin.dto';
import {
  DELETION_REASON_LABELS,
  PartnerAccountStatusEnum,
  PartnerLocationEnum,
  PartnerVerificationStatusEnum,
  SUSPENSION_REASON_LABELS,
} from '../enum/partner-onboarding.enum';
import { MediaPartner } from '../schema/media-partner.schema';
import { PartnerCodeService } from './partner-code.service';
import {
  accountStatusOf,
  PartnerOnboardingService,
  SUSPENDED_STATUSES,
} from './partner-onboarding.service';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type PartnerRow = MediaPartner & { _id: Types.ObjectId };

const STATUS_LABELS: Record<PartnerAccountStatusEnum, string> = {
  [PartnerAccountStatusEnum.ACTIVE]: 'Active',
  [PartnerAccountStatusEnum.PENDING]: 'Pending',
  [PartnerAccountStatusEnum.INCOMPLETE]: 'Incomplete',
  [PartnerAccountStatusEnum.DECLINED]: 'Declined',
  [PartnerAccountStatusEnum.SUSPENDED]: 'Suspended',
};

/** "John Shawn Doe" -> ["John", "Shawn Doe"]. */
export function splitName(fullName?: string | null): [string, string] {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  return [parts[0] ?? '', parts.slice(1).join(' ')];
}

/** A reason's text: the dropdown label, or the typed note for Custom. */
const reasonText = (label: string, note?: string | null) =>
  note?.trim()
    ? label === 'Custom'
      ? note.trim()
      : `${label}: ${note.trim()}`
    : label;

/**
 * The admin Media Partners pages: cards, table, Export CSV, the details
 * page's boards, and Manage (Edit details, Suspend, Reactivate, Delete).
 * Review Application lives in PartnerOnboardingService.
 */
@Injectable()
export class PartnerAdminService {
  private readonly logger = new Logger(PartnerAdminService.name);

  constructor(
    @InjectModel(MediaPartner.name)
    private readonly partners: Model<MediaPartner>,
    @InjectModel(Billboard.name)
    private readonly boardModel: Model<Billboard>,
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    private readonly codes: PartnerCodeService,
    private readonly onboarding: PartnerOnboardingService,
    private readonly activityService: ActivityService,
    private readonly cacheService: CacheService,
    private readonly configService: ConfigService,
    @InjectQueue('EMAIL_QUEUE') private readonly emailQueue: Queue,
  ) {}

  /**
   * Total Partners, Active Partners, Pending Requests and Suspended
   * Partners, now and 7 days ago. The past figure is rebuilt from when
   * each partner joined, was approved, submitted, suspended or deleted.
   */
  async getStats(now = new Date()) {
    const weekAgo = new Date(now.getTime() - WEEK_MS);
    const counts = async (at: Date) => {
      const existed = {
        createdAt: { $lte: at },
        $or: [{ deletedAt: null }, { deletedAt: { $gt: at } }],
      };
      const suspendedThen = {
        status: { $in: SUSPENDED_STATUSES },
        $or: [
          { 'suspension.at': { $lte: at } },
          { 'suspension.at': { $exists: false } },
        ],
      };
      const notSuspendedThen = {
        $or: [
          { status: { $nin: SUSPENDED_STATUSES } },
          { 'suspension.at': { $gt: at } },
        ],
      };
      const [total, active, pending, suspended] = await Promise.all([
        this.partners.countDocuments(existed).exec(),
        this.partners
          .countDocuments({
            $and: [
              existed,
              notSuspendedThen,
              {
                $or: [
                  {
                    verificationStatus: PartnerVerificationStatusEnum.APPROVED,
                    verifiedAt: { $lte: at },
                  },
                  // From before self sign-up: counted as approved.
                  { verificationStatus: null },
                ],
              },
            ],
          })
          .exec(),
        this.partners
          .countDocuments({
            $and: [
              existed,
              notSuspendedThen,
              { submittedAt: { $lte: at } },
              {
                $or: [
                  { verificationStatus: PartnerVerificationStatusEnum.PENDING },
                  { verifiedAt: { $gt: at } },
                ],
              },
            ],
          })
          .exec(),
        this.partners.countDocuments({ $and: [existed, suspendedThen] }).exec(),
      ]);
      return { total, active, pending, suspended };
    };
    const [current, lastWeek] = await Promise.all([
      counts(now),
      counts(weekAgo),
    ]);
    return {
      totalPartners: metric(current.total, lastWeek.total),
      activePartners: metric(current.active, lastWeek.active),
      pendingRequests: metric(current.pending, lastWeek.pending),
      suspendedPartners: metric(current.suspended, lastWeek.suspended),
    };
  }

  /** All Media Partners: newest first, paged. */
  async list(dto: PartnerListDto, now = new Date()) {
    const { page = 1, limit = 10 } = dto;
    const match = await this.match(dto, now);
    const [rows, count] = await Promise.all([
      this.partners
        .find(match)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<PartnerRow[]>()
        .exec(),
      this.partners.countDocuments(match).exec(),
    ]);
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: await this.rows(rows),
    };
  }

  /** Export Media Partner's List > Download. */
  async exportCsv(dto: PartnerExportDto, now = new Date()) {
    const match = await this.match(dto, now);
    if (dto.mediaPartnerId) {
      match._id = new Types.ObjectId(dto.mediaPartnerId);
    }
    const partners = await this.partners
      .find(match)
      .sort({ createdAt: -1, _id: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean<PartnerRow[]>()
      .exec();
    const rows = await this.rows(partners);

    const header = [
      'Partner ID',
      'First Name',
      'Last Name',
      'Email Address',
      'Contact Person',
      'No of Boards',
      'Account Status',
      'Date Joined',
    ];
    const lines = rows.map((row) => {
      const [first, last] = splitName(row.fullName);
      return [
        row.partnerCode,
        first,
        last,
        row.email,
        row.primaryContact,
        row.boardCount,
        STATUS_LABELS[row.status],
        row.dateJoined
          ? DateTime.fromJSDate(row.dateJoined)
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
      filename: `media-partners-${day}.csv`,
      content: [header.join(','), ...lines].join('\r\n') + '\r\n',
    };
  }

  /** Associated boards: the boards under the partner's Partner IDs. */
  async boards(partnerId: string, dto: PartnerBoardsDto) {
    const partner = await this.find(partnerId);
    const { page = 1, limit = 5 } = dto;
    const codes =
      (await this.codes.codesFor([partner])).get(partner._id.toString()) ?? [];
    const filter = { partnerId: { $in: codes } };
    const [boards, count] = await Promise.all([
      codes.length
        ? this.boardModel
            .find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean()
            .exec()
        : [],
      codes.length ? this.boardModel.countDocuments(filter).exec() : 0,
    ]);
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: boards.map((board) => ({
        boardId: board._id,
        name:
          [board.mediaType, board.productType].filter(Boolean).join(' - ') ||
          null,
        partnerCode: board.partnerId ?? null,
        location:
          placeOf(board.locationAddress, board.city ?? board.state) || null,
        /** Approved, Pending or Declined. */
        status: board.approvalStatus,
      })),
    };
  }

  /** Manage > Edit details. Works whatever the review state. */
  async update(
    partnerId: string,
    dto: AdminUpdatePartnerDto,
    adminId?: string,
  ) {
    const partner = await this.find(partnerId);
    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};

    for (const field of [
      'fullName',
      'businessName',
      'businessType',
      'address',
    ] as const) {
      if (dto[field] !== undefined) set[field] = dto[field].trim();
    }
    if (dto.primaryContact) set.primaryContact = dto.primaryContact;
    if (dto.secondaryContact) set.secondaryContact = dto.secondaryContact;
    if (dto.secondaryContact === null) unset.secondaryContact = 1;

    if (dto.locations !== undefined) {
      const locations = [...new Set(dto.locations)];
      const other = dto.otherLocation?.trim() || partner.otherLocation;
      if (locations.includes(PartnerLocationEnum.OTHER)) {
        if (!other) {
          throw new BadRequestException('Enter the other city or location');
        }
        set.otherLocation = other;
      } else {
        unset.otherLocation = 1;
      }
      set.locations = locations;
    } else if (dto.otherLocation !== undefined) {
      set.otherLocation = dto.otherLocation.trim();
    }

    if (!Object.keys(set).length && !Object.keys(unset).length) {
      return this.onboarding.present(partner, { admin: true });
    }
    const updated = await this.partners
      .findOneAndUpdate(
        { _id: partner._id, deletedAt: null },
        {
          ...(Object.keys(set).length ? { $set: set } : {}),
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
        },
        { returnDocument: 'after', runValidators: true },
      )
      .lean<PartnerRow>()
      .exec();
    if (!updated) throw new NotFoundException('Media partner not found');

    await this.record(ActivityTypeEnum.PARTNER_DETAILS_UPDATED, updated, {
      status: accountStatusOf(updated),
      adminId,
    });
    return this.onboarding.present(updated, { admin: true });
  }

  /**
   * Suspend: blocks logging in (and ends current sessions), so the partner
   * cannot upload or manage listings. Records, boards, bookings and
   * transactions are kept.
   */
  async suspend(partnerId: string, dto: SuspendPartnerDto, adminId?: string) {
    const partner = await this.find(partnerId);
    if (SUSPENDED_STATUSES.includes(partner.status)) {
      throw new BadRequestException('This account is already suspended');
    }
    const updated = await this.partners
      .findOneAndUpdate(
        {
          _id: partner._id,
          deletedAt: null,
          status: { $nin: SUSPENDED_STATUSES },
        },
        {
          $set: {
            status: UserStatusEnum.SUSPENDED,
            suspension: {
              reason: dto.reason,
              ...(dto.note?.trim() ? { note: dto.note.trim() } : {}),
              at: new Date(),
              ...this.by(adminId),
              previousStatus: partner.status,
            },
          },
        },
        { returnDocument: 'after' },
      )
      .lean<PartnerRow>()
      .exec();
    if (!updated) {
      throw new BadRequestException(
        'This partner was just changed by someone else. Reload and try again',
      );
    }
    await this.endSessions(updated);

    const reason = reasonText(SUSPENSION_REASON_LABELS[dto.reason], dto.note);
    await this.record(ActivityTypeEnum.PARTNER_SUSPENDED, updated, {
      status: PartnerAccountStatusEnum.SUSPENDED,
      adminId,
    });
    await this.email(
      updated.email,
      'Your VAAD account has been suspended',
      accountSuspendedTemplate(updated.fullName, reason),
    );
    return this.onboarding.present(updated, { admin: true });
  }

  /** Lift a suspension: the account goes back to how it was. */
  async reactivate(partnerId: string, adminId?: string) {
    const partner = await this.find(partnerId);
    if (!SUSPENDED_STATUSES.includes(partner.status)) {
      throw new BadRequestException('This account is not suspended');
    }
    const previous = partner.suspension?.previousStatus as
      | UserStatusEnum
      | undefined;
    const restored =
      previous && !SUSPENDED_STATUSES.includes(previous)
        ? previous
        : UserStatusEnum.ACTIVE;
    const updated = await this.partners
      .findOneAndUpdate(
        {
          _id: partner._id,
          deletedAt: null,
          status: { $in: SUSPENDED_STATUSES },
        },
        { $set: { status: restored }, $unset: { suspension: 1 } },
        { returnDocument: 'after' },
      )
      .lean<PartnerRow>()
      .exec();
    if (!updated) {
      throw new BadRequestException(
        'This partner was just changed by someone else. Reload and try again',
      );
    }
    await this.record(ActivityTypeEnum.PARTNER_REACTIVATED, updated, {
      status: accountStatusOf(updated),
      adminId,
    });
    const base = this.configService.get<string>(
      'FRONTEND_MEDIA_PARTNER_BASEURL',
      '',
    );
    await this.email(
      updated.email,
      'Your VAAD account is active again',
      accountReactivatedTemplate(updated.fullName, `${base}/auth/login`),
    );
    return this.onboarding.present(updated, { admin: true });
  }

  /**
   * Delete (soft): the partner disappears from the pages and cannot log
   * in. Refused while any of their boards has an unpaid or confirmed
   * booking that has not ended. Boards, bookings and payments are kept.
   */
  async remove(partnerId: string, dto: DeletePartnerDto, adminId?: string) {
    const partner = await this.find(partnerId);
    const codes =
      (await this.codes.codesFor([partner])).get(partner._id.toString()) ?? [];
    const boardIds = codes.length
      ? (
          await this.boardModel
            .find({ partnerId: { $in: codes } })
            .select('_id')
            .lean()
            .exec()
        ).map((board) => board._id)
      : [];
    // Booking.billboard / mediaPartner are typed loosely; ids are cast.
    const openFilter: Record<string, unknown> = {
      $or: [
        ...(boardIds.length ? [{ billboard: { $in: boardIds } }] : []),
        { mediaPartner: partner._id },
      ],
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
    const openBooking = await this.bookings
      .exists(openFilter as QueryFilter<Booking>)
      .exec();
    if (openBooking) {
      throw new ConflictException(
        "This partner's boards have active or upcoming bookings. Resolve them before deleting the partner.",
      );
    }

    const updated = await this.partners
      .findOneAndUpdate(
        { _id: partner._id, deletedAt: null },
        {
          $set: {
            deletedAt: new Date(),
            deletion: {
              reason: dto.reason,
              ...(dto.note?.trim() ? { note: dto.note.trim() } : {}),
              at: new Date(),
              ...this.by(adminId),
            },
          },
        },
        { returnDocument: 'after' },
      )
      .lean<PartnerRow>()
      .exec();
    if (!updated) throw new NotFoundException('Media partner not found');
    await this.endSessions(updated);

    await this.record(ActivityTypeEnum.PARTNER_DELETED, updated, {
      status: reasonText(DELETION_REASON_LABELS[dto.reason], dto.note),
      adminId,
    });
    return { partnerId: updated._id, deleted: true };
  }

  /** Table rows with Partner ID and board counts, for a page of partners. */
  private async rows(partners: PartnerRow[]) {
    const codes = await this.codes.codesFor(partners);
    const boardCounts = await this.codes.boardCounts(codes);
    return partners.map((partner) => {
      const id = partner._id.toString();
      return {
        partnerId: partner._id,
        /** The Media Partner column. */
        mediaPartner: partner.businessName || partner.fullName || partner.email,
        businessName: partner.businessName ?? null,
        fullName: partner.fullName ?? null,
        email: partner.email,
        partnerCode: codes.get(id)?.[0] ?? null,
        primaryContact: partner.primaryContact?.fullName ?? null,
        dateJoined: partner.createdAt ?? null,
        boardCount: boardCounts.get(id) ?? 0,
        status: accountStatusOf(partner),
      };
    });
  }

  private async match(dto: PartnerFilterDto, now: Date) {
    const and: QueryFilter<MediaPartner>[] = [{ deletedAt: null }];

    switch (dto.status) {
      case PartnerAccountStatusEnum.SUSPENDED:
        and.push({ status: { $in: SUSPENDED_STATUSES } });
        break;
      case undefined:
        break;
      default:
        and.push({
          status: { $nin: SUSPENDED_STATUSES },
          verificationStatus: {
            [PartnerAccountStatusEnum.ACTIVE]: {
              $in: [PartnerVerificationStatusEnum.APPROVED, null],
            },
            [PartnerAccountStatusEnum.PENDING]:
              PartnerVerificationStatusEnum.PENDING,
            [PartnerAccountStatusEnum.DECLINED]:
              PartnerVerificationStatusEnum.REJECTED,
            [PartnerAccountStatusEnum.INCOMPLETE]:
              PartnerVerificationStatusEnum.NOT_SUBMITTED,
          }[dto.status],
        });
    }

    const joined = this.dateRange(dto, now);
    if (joined) and.push({ createdAt: joined });

    const search = dto.search?.trim();
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      const withCode = await this.codes.partnersWithCode(pattern);
      and.push({
        $or: [
          { businessName: pattern },
          { fullName: pattern },
          { email: pattern },
          { 'primaryContact.fullName': pattern },
          { partnerId: pattern },
          ...(withCode.length ? [{ _id: { $in: withCode } }] : []),
        ],
      });
    }
    return { $and: and } as QueryFilter<MediaPartner>;
  }

  /** Whole Lagos days; a preset range wins over from/to. */
  private dateRange(dto: PartnerFilterDto, now: Date) {
    const today = DateTime.fromJSDate(now).setZone(TIME_ZONE).startOf('day');
    if (dto.range === TransactionRangeEnum.LAST_7_DAYS) {
      return { $gte: today.minus({ days: 6 }).toJSDate() };
    }
    if (dto.range === TransactionRangeEnum.LAST_30_DAYS) {
      return { $gte: today.minus({ days: 29 }).toJSDate() };
    }
    if (dto.range === TransactionRangeEnum.ALL) return null;
    if (!dto.from && !dto.to) return null;
    const day = (date: string) =>
      DateTime.fromISO(date, { zone: TIME_ZONE }).startOf('day');
    return {
      ...(dto.from ? { $gte: day(dto.from).toJSDate() } : {}),
      ...(dto.to ? { $lt: day(dto.to).plus({ days: 1 }).toJSDate() } : {}),
    };
  }

  private async find(partnerId: string): Promise<PartnerRow> {
    if (!Types.ObjectId.isValid(partnerId)) {
      throw new NotFoundException('Media partner not found');
    }
    const partner = await this.partners
      .findOne({ _id: partnerId, deletedAt: null })
      .lean<PartnerRow>()
      .exec();
    if (!partner) throw new NotFoundException('Media partner not found');
    return partner;
  }

  private by(adminId?: string) {
    return adminId && Types.ObjectId.isValid(adminId)
      ? { by: new Types.ObjectId(adminId) }
      : {};
  }

  /** Logged-in sessions live in the cache under the partner id. */
  private async endSessions(partner: PartnerRow) {
    try {
      await this.cacheService.delete(partner._id.toString());
    } catch (error) {
      this.logger.error(
        `Could not end the partner's sessions: ${String(error)}`,
      );
    }
  }

  private record(
    type: ActivityTypeEnum,
    partner: PartnerRow,
    { status, adminId }: { status: string; adminId?: string },
  ) {
    return this.activityService.record({
      type,
      description: partner.businessName || partner.email,
      subDescription: partner.fullName ?? undefined,
      status,
      entityType: ActivityEntityEnum.MEDIA_PARTNER,
      entityId: partner._id,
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
