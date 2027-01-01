import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { ActivityEntityEnum } from 'src/activity/enum/activity.enum';
import {
  UserNotificationFilterDto,
  UserPageDto,
} from '../dto/user-notification.dto';
import {
  USER_NOTIFICATION_CATEGORIES,
  UserNotificationActionEnum,
  UserNotificationTypeEnum,
} from '../enum/user-notification.enum';
import { UserNotification } from '../schema/user-notification.schema';

type Row = UserNotification & { _id: Types.ObjectId };

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A reminder the daily job sends once (see dedupeKey). */
export type Reminder = {
  user: Types.ObjectId | string;
  type: UserNotificationTypeEnum;
  title: string;
  message: string;
  action: UserNotificationActionEnum;
  entityType: ActivityEntityEnum;
  entityId: Types.ObjectId | string;
  dedupeKey: string;
};

/**
 * The customer's notifications (bell and Notification & Updates) and the
 * dashboard's Recent Activity (the same records, reminders left out).
 * Events are written by ActivityService; reminders by the daily job.
 */
@Injectable()
export class UserNotificationService {
  private readonly logger = new Logger(UserNotificationService.name);

  constructor(
    @InjectModel(UserNotification.name)
    private readonly notifications: Model<UserNotification>,
  ) {}

  async list(userId: string, filter: UserNotificationFilterDto) {
    const me = this.id(userId);
    const match: QueryFilter<UserNotification> = { user: me };
    if (filter.unread) match.readAt = null;
    if (filter.category) match.category = filter.category;
    const search = filter.search?.trim();
    if (search) {
      const pattern = { $regex: escapeRegex(search), $options: 'i' };
      match.$or = [{ title: pattern }, { message: pattern }];
    }
    const [result, unreadCount] = await Promise.all([
      this.page(match, filter),
      this.count(me),
    ]);
    return { ...result, unreadCount };
  }

  /** Recent Activity: what happened, newest first (no reminders). */
  activities(userId: string, query: UserPageDto) {
    return this.page({ user: this.id(userId), reminder: false }, query);
  }

  async unreadCount(userId: string) {
    return { unreadCount: await this.count(this.id(userId)) };
  }

  async markRead(userId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Notification not found');
    }
    const me = this.id(userId);
    const mine = { _id: new Types.ObjectId(id), user: me };
    // Only an unread one changes, so readAt keeps the first time it was read.
    // (No pipeline update: Mongoose 9 refuses those without updatePipeline.)
    const result = await this.notifications
      .updateOne(
        { ...mine, readAt: null },
        { $set: { readAt: new Date() } },
        { timestamps: false },
      )
      .exec();
    if (!result.matchedCount && !(await this.notifications.exists(mine))) {
      throw new NotFoundException('Notification not found');
    }
    return { unreadCount: await this.count(me) };
  }

  async markAllRead(userId: string) {
    const result = await this.notifications
      .updateMany(
        { user: this.id(userId), readAt: null },
        { $set: { readAt: new Date() } },
        { timestamps: false },
      )
      .exec();
    return { updated: result.modifiedCount, unreadCount: 0 };
  }

  /** Sends a reminder once per dedupeKey. True if it was new. */
  async remind(reminder: Reminder): Promise<boolean> {
    try {
      const result = await this.notifications
        .updateOne(
          { dedupeKey: reminder.dedupeKey },
          {
            $setOnInsert: {
              ...reminder,
              user: new Types.ObjectId(String(reminder.user)),
              entityId: new Types.ObjectId(String(reminder.entityId)),
              category: USER_NOTIFICATION_CATEGORIES[reminder.type],
              reminder: true,
            },
          },
          { upsert: true },
        )
        .exec();
      return result.upsertedCount > 0;
    } catch (error) {
      this.logger.error(
        `Could not send reminder ${reminder.dedupeKey}`,
        error instanceof Error ? error.stack : String(error),
      );
      return false;
    }
  }

  private async page(
    match: QueryFilter<UserNotification>,
    { page = 1, limit = 10 }: UserPageDto,
  ) {
    const [rows, count] = await Promise.all([
      this.notifications
        .find(match)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<Row[]>()
        .exec(),
      this.notifications.countDocuments(match).exec(),
    ]);
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: rows.map((row) => ({
        notificationId: row._id,
        type: row.type,
        category: row.category,
        title: row.title,
        message: row.message,
        action: row.action ?? null,
        entityType: row.entityType ?? null,
        entityId: row.entityId ?? null,
        read: !!row.readAt,
        createdAt: row.createdAt,
      })),
    };
  }

  private count(me: Types.ObjectId) {
    return this.notifications.countDocuments({ user: me, readAt: null }).exec();
  }

  private id(userId: string) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundException('Customer not found');
    }
    return new Types.ObjectId(userId);
  }
}
