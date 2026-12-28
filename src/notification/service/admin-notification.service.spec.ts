import { NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import {
  AccessLevelEnum,
  AdminSectionEnum,
} from 'src/admin/enum/admin-access.enum';
import { AdminRole } from 'src/admin/schema/admin-role.schema';
import { Admin } from 'src/admin/schema/admin.schema';
import { AdminNotification } from '../schema/admin-notification.schema';
import { AdminNotificationService } from './admin-notification.service';

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

const ME = new Types.ObjectId();
const JOINED = new Date('2026-06-01T00:00:00Z');

function build({
  admin = { _id: ME, superAdmin: true, createdAt: JOINED } as Record<
    string,
    unknown
  > | null,
  permissions = [] as { section: AdminSectionEnum; access: AccessLevelEnum }[],
  rows = [] as Record<string, unknown>[],
  matched = 1,
} = {}) {
  const query = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(rows),
  };
  const notifications = {
    find: jest.fn<typeof query, [Record<string, any>]>(() => query),
    countDocuments: jest.fn<ReturnType<typeof exec>, [Record<string, any>]>(
      () => exec(rows.length),
    ),
    updateOne: jest.fn<
      ReturnType<typeof exec>,
      [Record<string, any>, unknown, unknown]
    >(() => exec({ matchedCount: matched })),
    updateMany: jest.fn<
      ReturnType<typeof exec>,
      [Record<string, any>, unknown, unknown]
    >(() => exec({ modifiedCount: 4 })),
  };
  const admins = {
    findById: jest.fn(() => ({
      select: () => ({ lean: () => exec(admin) }),
    })),
  };
  const roles = {
    findById: jest.fn(() => ({
      select: () => ({ lean: () => exec({ permissions }) }),
    })),
  };
  const service = new AdminNotificationService(
    notifications as unknown as Model<AdminNotification>,
    admins as unknown as Model<Admin>,
    roles as unknown as Model<AdminRole>,
  );
  return { service, notifications };
}

const teamMember = {
  admin: {
    _id: ME,
    superAdmin: false,
    role: new Types.ObjectId(),
    createdAt: JOINED,
  },
  permissions: [
    {
      section: AdminSectionEnum.BOOKINGS_ORDERS,
      access: AccessLevelEnum.VIEW,
    },
    { section: AdminSectionEnum.SERVICES, access: AccessLevelEnum.MANAGE },
  ],
};

describe('AdminNotificationService', () => {
  it('shows a Super Admin every section since they joined', async () => {
    const { service, notifications } = build();
    await service.list(String(ME), { page: 1, limit: 10 });
    const match = notifications.find.mock.calls[0][0];
    expect(match.section).toBeUndefined();
    expect(match.createdAt).toEqual({ $gte: JOINED });
  });

  it("limits a team member to their role's sections", async () => {
    const { service, notifications } = build(teamMember);
    await service.list(String(ME), { page: 1, limit: 10 });
    expect(notifications.find.mock.calls[0][0].section).toEqual({
      $in: [AdminSectionEnum.BOOKINGS_ORDERS, AdminSectionEnum.SERVICES],
    });
  });

  it('returns nothing for a section the role cannot open', async () => {
    const { service, notifications } = build(teamMember);
    const page = await service.list(String(ME), {
      section: AdminSectionEnum.TRANSACTIONS,
      page: 1,
      limit: 10,
    });
    expect(page.foundItems).toEqual([]);
    expect(notifications.find).not.toHaveBeenCalled();
  });

  it('marks read per admin and lists unread only on request', async () => {
    const other = new Types.ObjectId();
    const { service, notifications } = build({
      rows: [
        {
          _id: new Types.ObjectId(),
          title: 'New booking order',
          readBy: [other, ME],
          createdAt: new Date(),
        },
        {
          _id: new Types.ObjectId(),
          title: 'Payment received',
          readBy: [other],
          createdAt: new Date(),
        },
      ],
    });
    const page = await service.list(String(ME), {
      unread: true,
      page: 1,
      limit: 10,
    });
    expect(notifications.find.mock.calls[0][0].readBy).toEqual({ $ne: ME });
    expect(page.foundItems.map((i) => i.read)).toEqual([true, false]);
    expect(page.foundItems[0].subMessage).toBeNull();
  });

  it('marks one read only within what the admin can see', async () => {
    const { service, notifications } = build(teamMember);
    const id = new Types.ObjectId();
    await service.markRead(String(ME), String(id));
    const [filter, update] = notifications.updateOne.mock.calls[0];
    expect(filter._id).toEqual(id);
    expect(filter.section).toEqual({
      $in: [AdminSectionEnum.BOOKINGS_ORDERS, AdminSectionEnum.SERVICES],
    });
    expect(update).toEqual({ $addToSet: { readBy: ME } });
  });

  it('404s a notification the admin cannot see or that is gone', async () => {
    const { service } = build({ matched: 0 });
    await expect(
      service.markRead(String(ME), String(new Types.ObjectId())),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.markRead(String(ME), 'bad')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('marks all read for this admin only', async () => {
    const { service, notifications } = build();
    await expect(service.markAllRead(String(ME))).resolves.toEqual({
      updated: 4,
      unreadCount: 0,
    });
    const [filter, update] = notifications.updateMany.mock.calls[0];
    expect(filter.readBy).toEqual({ $ne: ME });
    expect(update).toEqual({ $addToSet: { readBy: ME } });
  });
});
