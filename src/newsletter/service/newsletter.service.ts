import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { Model, QueryFilter, Types } from 'mongoose';
import { WEEK_MS } from 'src/billboard/service/board-stats.service';
import { TIME_ZONE } from 'src/order/service/booking-pricing';
import { TransactionRangeEnum } from 'src/transaction/dto/transaction.dto';
import {
  csvCell,
  MAX_EXPORT_ROWS,
  metric,
} from 'src/transaction/service/admin-transaction.service';
import {
  SUBSCRIBER_STATUS_LABELS,
  SubscriberFilterDto,
  SubscriberListDto,
  SubscriberStatusEnum,
} from '../dto/newsletter.dto';
import { Newsletter } from '../schema/newsletter.schema';

type SubscriberRow = Newsletter & { _id: Types.ObjectId };

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const statusOf = (row: SubscriberRow) =>
  row.active === false
    ? SubscriberStatusEnum.EXPIRED
    : SubscriberStatusEnum.ACTIVE;

const subscribedOn = (row: SubscriberRow) =>
  row.subscribedAt ?? row.createdAt ?? null;

@Injectable()
export class NewsletterService implements OnModuleInit {
  private readonly logger = new Logger(NewsletterService.name);

  constructor(
    @InjectModel(Newsletter.name) readonly NewsletterModel: Model<Newsletter>,
  ) {}

  /**
   * Subscribers saved before subscribedAt existed get their createdAt, so
   * Date Subscribed, its filters and the sort work for everyone.
   */
  async onModuleInit() {
    try {
      const missing = await this.NewsletterModel.find(
        { subscribedAt: { $exists: false } },
        { createdAt: 1 },
      )
        .lean<{ _id: Types.ObjectId; createdAt?: Date }[]>()
        .exec();
      if (!missing.length) return;
      await this.NewsletterModel.bulkWrite(
        missing.map((row) => ({
          updateOne: {
            filter: { _id: row._id, subscribedAt: { $exists: false } },
            update: {
              $set: {
                subscribedAt: row.createdAt ?? row._id.getTimestamp(),
              },
            },
            timestamps: false,
          },
        })),
      );
      this.logger.log(`Set subscribedAt on ${missing.length} subscribers`);
    } catch (error) {
      this.logger.error(
        'Could not set subscribedAt on older subscribers',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Subscribe. A new email is saved as active; an expired one is active
   * again with a new subscribedAt; an active one is left as it is.
   */
  async joinNewsletter(email: string, now = new Date()) {
    const address = email.trim().toLowerCase();
    await this.NewsletterModel.updateOne(
      { email: address, active: false },
      { $set: { active: true, subscribedAt: now } },
    ).exec();
    return this.NewsletterModel.findOneAndUpdate(
      { email: address },
      { $setOnInsert: { email: address, active: true, subscribedAt: now } },
      { upsert: true, returnDocument: 'after' },
    ).exec();
  }

  /**
   * Unsubscribe: the subscriber stays on the admin page as Expired. Returns
   * the subscriber, or null if the email was never subscribed.
   */
  async leaveNewsletter(email: string, now = new Date()) {
    const address = email.trim().toLowerCase();
    // Leaving twice keeps the first unsubscribedAt.
    await this.NewsletterModel.updateOne(
      { email: address, active: { $ne: false } },
      { $set: { active: false, unsubscribedAt: now } },
    ).exec();
    return this.NewsletterModel.findOne({ email: address }).exec();
  }

  /**
   * Total, Active and Expired subscribers, now and 7 days ago. The past
   * figures come from when each one subscribed and unsubscribed; a
   * subscriber deleted by an admin is not counted in either.
   */
  async getStats(now = new Date()) {
    const counts = async (at: Date) => {
      const existed = {
        $or: [
          { createdAt: { $lte: at } },
          { createdAt: { $exists: false }, subscribedAt: { $lte: at } },
        ],
      };
      // Unsubscribed by then, and not subscribed again since.
      const expiredThen = {
        unsubscribedAt: { $lte: at },
        $or: [{ active: false }, { subscribedAt: { $gt: at } }],
      };
      const [total, expired] = await Promise.all([
        this.NewsletterModel.countDocuments(existed).exec(),
        this.NewsletterModel.countDocuments({
          $and: [existed, expiredThen],
        }).exec(),
      ]);
      return { total, active: total - expired, expired };
    };
    const [current, lastWeek] = await Promise.all([
      counts(now),
      counts(new Date(now.getTime() - WEEK_MS)),
    ]);
    return {
      totalSubscribers: metric(current.total, lastWeek.total),
      activeSubscribers: metric(current.active, lastWeek.active),
      expiredSubscribers: metric(current.expired, lastWeek.expired),
    };
  }

  /** The All Subscribers table: newest subscription first, paged. */
  async list(dto: SubscriberListDto, now = new Date()) {
    const { page = 1, limit = 10 } = dto;
    const match = this.match(dto, now);
    const [rows, count] = await Promise.all([
      this.NewsletterModel.find(match)
        .sort({ subscribedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<SubscriberRow[]>()
        .exec(),
      this.NewsletterModel.countDocuments(match).exec(),
    ]);
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: rows.map((row) => ({
        subscriberId: row._id,
        email: row.email,
        dateSubscribed: subscribedOn(row),
        status: statusOf(row),
        unsubscribedAt: row.active === false ? row.unsubscribedAt : null,
      })),
    };
  }

  /** Export Subscribers List > Download. */
  async exportCsv(dto: SubscriberFilterDto, now = new Date()) {
    const rows = await this.NewsletterModel.find(this.match(dto, now))
      .sort({ subscribedAt: -1, _id: -1 })
      .limit(MAX_EXPORT_ROWS)
      .lean<SubscriberRow[]>()
      .exec();
    const header = ['Email Address', 'Account Status', 'Date Subscribed'];
    const lines = rows.map((row) => {
      const date = subscribedOn(row);
      return [
        row.email,
        SUBSCRIBER_STATUS_LABELS[statusOf(row)],
        date
          ? DateTime.fromJSDate(date).setZone(TIME_ZONE).toFormat('yyyy-MM-dd')
          : '',
      ]
        .map(csvCell)
        .join(',');
    });
    const day = DateTime.fromJSDate(now)
      .setZone(TIME_ZONE)
      .toFormat('yyyyMMdd');
    return {
      filename: `subscribers-${day}.csv`,
      content: [header.join(','), ...lines].join('\r\n') + '\r\n',
    };
  }

  /** The bin icon: removes the subscriber for good. */
  async remove(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Subscriber not found');
    }
    const row = await this.NewsletterModel.findByIdAndDelete(id)
      .lean<SubscriberRow>()
      .exec();
    if (!row) throw new NotFoundException('Subscriber not found');
    return { subscriberId: row._id, email: row.email, deleted: true };
  }

  private match(dto: SubscriberFilterDto, now: Date) {
    const and: QueryFilter<Newsletter>[] = [];
    if (dto.status === SubscriberStatusEnum.ACTIVE) {
      and.push({ active: { $ne: false } });
    }
    if (dto.status === SubscriberStatusEnum.EXPIRED) {
      and.push({ active: false });
    }
    const subscribed = this.dateRange(dto, now);
    if (subscribed) and.push({ subscribedAt: subscribed });
    const search = dto.search?.trim();
    if (search) {
      and.push({ email: new RegExp(escapeRegex(search), 'i') });
    }
    return (and.length ? { $and: and } : {}) as QueryFilter<Newsletter>;
  }

  /** Whole Lagos days; a preset range wins over from/to. */
  private dateRange(dto: SubscriberFilterDto, now: Date) {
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
}
