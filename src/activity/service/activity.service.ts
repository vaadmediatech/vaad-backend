import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { User } from 'src/users/schema/users.schema';
import { ActivityFilterDto } from '../dto/activity-filter.dto';
import {
  ACTIVITY_TYPES,
  ActivityEntityEnum,
  ActivityTypeEnum,
} from '../enum/activity.enum';
import { Activity } from '../schema/activity.schema';
import { currentAdminId } from 'src/admin/admin-context';
import { NOTIFICATION_SECTIONS } from 'src/notification/enum/admin-notification.enum';
import { AdminNotification } from 'src/notification/schema/admin-notification.schema';
import { USER_NOTIFICATION_CATEGORIES } from 'src/notification/enum/user-notification.enum';
import { customerNotificationOf } from 'src/notification/enum/user-notification.from-activity';
import { UserNotification } from 'src/notification/schema/user-notification.schema';
import { Order } from 'src/order/schema/order.schema';

type Id = string | Types.ObjectId;

export type RecordActivity = {
  type: ActivityTypeEnum;
  description: string;
  /** Left out with an actor, it becomes the actor's full name. */
  subDescription?: string;
  status?: string;
  entityType: ActivityEntityEnum;
  entityId: Id;
  actor?: Id;
};

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);

  constructor(
    @InjectModel(Activity.name) private readonly activities: Model<Activity>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(AdminNotification.name)
    private readonly notifications: Model<AdminNotification>,
    @InjectModel(UserNotification.name)
    private readonly userNotifications: Model<UserNotification>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
  ) {}

  /**
   * Adds a line to the Activity History. Never throws: a failure is logged
   * and swallowed, so recording history can't break the action itself.
   */
  async record(activity: RecordActivity): Promise<void> {
    try {
      let { subDescription } = activity;
      if (subDescription === undefined && activity.actor) {
        const user = await this.users
          .findById(activity.actor)
          .select('fullName')
          .lean()
          .exec();
        subDescription = user?.fullName || undefined;
      }

      const adminId = currentAdminId();
      await this.activities.create({
        ...activity,
        ...(adminId && Types.ObjectId.isValid(adminId)
          ? { admin: new Types.ObjectId(adminId) }
          : {}),
        subDescription,
        category: ACTIVITY_TYPES[activity.type].category,
      });
      // A team member's own action needs no notification: they know.
      if (!adminId) await this.notify(activity, subDescription);
      // The customer it concerns hears about it, whoever caused it.
      if (activity.actor) await this.notifyCustomer(activity);
    } catch (error) {
      this.logger.error(
        `Could not record ${activity.type} activity`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** The admin notification for an activity a customer, partner or the system caused. */
  private async notify(activity: RecordActivity, subMessage?: string) {
    try {
      await this.notifications.create({
        type: activity.type,
        section: NOTIFICATION_SECTIONS[activity.type],
        title: ACTIVITY_TYPES[activity.type].title,
        message: activity.description,
        subMessage,
        entityType: activity.entityType,
        entityId: activity.entityId,
      });
    } catch (error) {
      this.logger.error(
        `Could not notify admins of ${activity.type}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /** The customer's own notification (bell, Recent Activity), if it is for them. */
  private async notifyCustomer(activity: RecordActivity) {
    try {
      let paid: { amount?: number; bookingRef?: string } | undefined;
      if (
        activity.type === ActivityTypeEnum.PAYMENT_RECEIVED &&
        activity.entityType === ActivityEntityEnum.ORDER
      ) {
        const order = await this.orders
          .findById(activity.entityId)
          .select('totalAmount bookingRef')
          .lean()
          .exec();
        paid = { amount: order?.totalAmount, bookingRef: order?.bookingRef };
      }
      const text = customerNotificationOf(activity, paid);
      if (!text) return;
      await this.userNotifications.create({
        ...text,
        user: activity.actor,
        category: USER_NOTIFICATION_CATEGORIES[text.type],
        entityType: activity.entityType,
        entityId: activity.entityId,
      });
    } catch (error) {
      this.logger.error(
        `Could not notify the customer of ${activity.type}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * A team member's Activity Log: what they did in the dashboard, and what
   * was done to their account. Newest first, paged.
   */
  async listForAdmin(adminId: Types.ObjectId, page: number, limit: number) {
    const filter: QueryFilter<Activity> = {
      $or: [
        { admin: adminId },
        { entityType: ActivityEntityEnum.ADMIN, entityId: adminId },
      ],
    };
    const [count, rows] = await Promise.all([
      this.activities.countDocuments(filter).exec(),
      this.activities
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
    ]);
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      nextPage: page + 1 > totalPages ? null : page + 1,
      currentPage: page,
      foundItems: rows.map((row) => ({
        id: row._id,
        type: row.type,
        activity: ACTIVITY_TYPES[row.type].title,
        details: row.subDescription
          ? `${row.description} - ${row.subDescription}`
          : row.description,
        status: row.status ?? null,
        entityType: row.entityType,
        entityId: row.entityId,
        createdAt: (row as { createdAt?: Date }).createdAt,
      })),
    };
  }

  /** Newest first, with the tab, filters and search applied. */
  async list({
    category,
    type,
    status,
    search,
    from,
    to,
    page,
    limit,
  }: ActivityFilterDto) {
    const filter: QueryFilter<Activity> = {};
    if (category) filter.category = category;
    if (type) filter.type = type;
    if (status) filter.status = status;
    if (from || to) {
      filter.createdAt = {
        ...(from ? { $gte: from } : {}),
        ...(to ? { $lt: to } : {}),
      };
    }

    const term = search?.trim();
    if (term) {
      const pattern = new RegExp(escapeRegex(term), 'i');
      filter.$or = [{ description: pattern }, { subDescription: pattern }];
    }

    const [count, rows] = await Promise.all([
      this.activities.countDocuments(filter).exec(),
      this.activities
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
    ]);

    const totalPages = Math.ceil(count / limit);

    return {
      count,
      limit,
      totalPages,
      nextPage: page + 1 > totalPages ? null : page + 1,
      currentPage: page,
      foundItems: rows.map((row) => ({
        id: row._id,
        type: row.type,
        category: row.category,
        title: ACTIVITY_TYPES[row.type].title,
        description: row.description,
        subDescription: row.subDescription ?? null,
        status: row.status ?? null,
        entityType: row.entityType,
        entityId: row.entityId,
        createdAt: (row as { createdAt?: Date }).createdAt,
      })),
    };
  }
}
