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
    } catch (error) {
      this.logger.error(
        `Could not record ${activity.type} activity`,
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
