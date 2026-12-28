import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, QueryFilter, Types } from 'mongoose';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import { AdminRole } from 'src/admin/schema/admin-role.schema';
import { Admin, isSuperAdmin } from 'src/admin/schema/admin.schema';
import { AdminNotificationFilterDto } from '../dto/admin-notification.dto';
import { AdminNotification } from '../schema/admin-notification.schema';

type AdminRow = Pick<Admin, 'superAdmin' | 'role'> & {
  _id: Types.ObjectId;
  createdAt?: Date;
};
type NotificationRow = AdminNotification & { _id: Types.ObjectId };

/**
 * The admin bell and Notification page. An admin sees the notifications of
 * the sections their role can open (Super Admins: all), made since they
 * were added to the team.
 */
@Injectable()
export class AdminNotificationService {
  constructor(
    @InjectModel(AdminNotification.name)
    private readonly notifications: Model<AdminNotification>,
    @InjectModel(Admin.name) private readonly admins: Model<Admin>,
    @InjectModel(AdminRole.name) private readonly roles: Model<AdminRole>,
  ) {}

  /** Newest first, paged, with the unread count for the badge. */
  async list(adminId: string, filter: AdminNotificationFilterDto) {
    const { page = 1, limit = 10 } = filter;
    const { visible, me } = await this.visibleTo(adminId);
    const unread = { ...visible, readBy: { $ne: me } };
    const match: QueryFilter<AdminNotification> = {
      ...(filter.unread ? unread : visible),
      ...(filter.section ? { section: filter.section } : {}),
    };
    if (filter.section && !this.allows(visible, filter.section)) {
      return this.page([], 0, page, limit, await this.count(unread));
    }

    const [rows, count, unreadCount] = await Promise.all([
      this.notifications
        .find(match)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<NotificationRow[]>()
        .exec(),
      this.notifications.countDocuments(match).exec(),
      this.count(unread),
    ]);
    return this.page(
      rows.map((row) => this.toItem(row, me)),
      count,
      page,
      limit,
      unreadCount,
    );
  }

  /** The bell's badge. */
  async unreadCount(adminId: string) {
    const { visible, me } = await this.visibleTo(adminId);
    return {
      unreadCount: await this.count({ ...visible, readBy: { $ne: me } }),
    };
  }

  /** Clicking a notification. */
  async markRead(adminId: string, id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Notification not found');
    }
    const { visible, me } = await this.visibleTo(adminId);
    const result = await this.notifications
      .updateOne(
        { ...visible, _id: new Types.ObjectId(id) },
        { $addToSet: { readBy: me } },
        { timestamps: false },
      )
      .exec();
    if (!result.matchedCount) {
      throw new NotFoundException('Notification not found');
    }
    return this.unreadCount(adminId);
  }

  /** Mark all as read. */
  async markAllRead(adminId: string) {
    const { visible, me } = await this.visibleTo(adminId);
    const result = await this.notifications
      .updateMany(
        { ...visible, readBy: { $ne: me } },
        { $addToSet: { readBy: me } },
        { timestamps: false },
      )
      .exec();
    return { updated: result.modifiedCount, unreadCount: 0 };
  }

  /** What this admin may see: their role's sections, since they joined. */
  private async visibleTo(adminId: string) {
    const admin = Types.ObjectId.isValid(adminId)
      ? await this.admins
          .findById(adminId)
          .select('superAdmin role createdAt')
          .lean<AdminRow>()
          .exec()
      : null;
    if (!admin) throw new NotFoundException('Admin not found');

    let sections: AdminSectionEnum[] | null = null;
    if (!isSuperAdmin(admin)) {
      const role = admin.role
        ? await this.roles
            .findById(admin.role)
            .select('permissions')
            .lean<Pick<AdminRole, 'permissions'>>()
            .exec()
        : null;
      sections = (role?.permissions ?? []).map((p) => p.section);
    }

    const visible: QueryFilter<AdminNotification> = {
      ...(sections ? { section: { $in: sections } } : {}),
      ...(admin.createdAt ? { createdAt: { $gte: admin.createdAt } } : {}),
    };
    return { visible, me: admin._id };
  }

  private allows(
    visible: QueryFilter<AdminNotification>,
    section: AdminSectionEnum,
  ) {
    const allowed = (visible.section as { $in?: AdminSectionEnum[] })?.$in;
    return !allowed || allowed.includes(section);
  }

  private count(match: QueryFilter<AdminNotification>) {
    return this.notifications.countDocuments(match).exec();
  }

  private toItem(row: NotificationRow, me: Types.ObjectId) {
    return {
      notificationId: row._id,
      type: row.type,
      section: row.section,
      title: row.title,
      message: row.message,
      subMessage: row.subMessage ?? null,
      entityType: row.entityType,
      entityId: row.entityId,
      read: (row.readBy ?? []).some((id) => id.equals(me)),
      createdAt: row.createdAt,
    };
  }

  private page<T>(
    items: T[],
    count: number,
    page: number,
    limit: number,
    unreadCount: number,
  ) {
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      unreadCount,
      foundItems: items,
    };
  }
}
