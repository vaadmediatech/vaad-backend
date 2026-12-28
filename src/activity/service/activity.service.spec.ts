import { Model } from 'mongoose';
import { adminContext } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import { AdminNotification } from 'src/notification/schema/admin-notification.schema';
import {
  UserNotificationCategoryEnum,
  UserNotificationTypeEnum,
} from 'src/notification/enum/user-notification.enum';
import { UserNotification } from 'src/notification/schema/user-notification.schema';
import { Order } from 'src/order/schema/order.schema';
import { User } from 'src/users/schema/users.schema';
import { ActivityFilterDto } from '../dto/activity-filter.dto';
import {
  ActivityCategoryEnum,
  ActivityEntityEnum,
  ActivityTypeEnum,
} from '../enum/activity.enum';
import { Activity } from '../schema/activity.schema';
import { ActivityService } from './activity.service';

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

function build(rows: unknown[] = [], count = rows.length) {
  const query = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(rows),
  };
  const activities = {
    create: jest.fn().mockResolvedValue({}),
    countDocuments: jest.fn().mockReturnValue(exec(count)),
    find: jest.fn().mockReturnValue(query),
  };
  const users = {
    findById: jest.fn().mockReturnValue({
      select: () => ({ lean: () => exec({ fullName: 'Esther Adeola' }) }),
    }),
  };
  const notifications = { create: jest.fn().mockResolvedValue({}) };
  const userNotifications = { create: jest.fn().mockResolvedValue({}) };
  const orders = {
    findById: jest.fn().mockReturnValue({
      select: () => ({
        lean: () => exec({ totalAmount: 450000, bookingRef: 'VAAD-BK-0082' }),
      }),
    }),
  };
  const service = new ActivityService(
    activities as unknown as Model<Activity>,
    users as unknown as Model<User>,
    notifications as unknown as Model<AdminNotification>,
    userNotifications as unknown as Model<UserNotification>,
    orders as unknown as Model<Order>,
  );
  return {
    service,
    activities,
    users,
    query,
    notifications,
    userNotifications,
    orders,
  };
}

describe('ActivityService customer notifications', () => {
  const entityId = '507f1f77bcf86cd799439011';

  it('tells the customer their payment went through, with the amount', async () => {
    const { service, userNotifications } = build();
    await service.record({
      type: ActivityTypeEnum.PAYMENT_RECEIVED,
      description: 'Acme - INV-1',
      actor: '507f1f77bcf86cd799439099',
      entityType: ActivityEntityEnum.ORDER,
      entityId,
    });
    expect(userNotifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        user: '507f1f77bcf86cd799439099',
        type: UserNotificationTypeEnum.PAYMENT_SUCCESSFUL,
        category: UserNotificationCategoryEnum.PAYMENTS,
        title: 'Payment successful',
        message: 'Your payment of ₦450,000 for VAAD-BK-0082 was successful.',
        entityId,
      }),
    );
  });

  it('notifies the customer even when an admin made the change', async () => {
    const { service, userNotifications, notifications } = build();
    await adminContext.run({ adminId: '507f1f77bcf86cd799439012' }, () =>
      service.record({
        type: ActivityTypeEnum.DEPLOYMENT_STATUS_CHANGED,
        description: 'Acme - ORD-1',
        status: 'LIVE',
        actor: 'u1',
        entityType: ActivityEntityEnum.BOOKING,
        entityId,
      }),
    );
    expect(notifications.create).not.toHaveBeenCalled();
    expect(userNotifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        type: UserNotificationTypeEnum.CAMPAIGN_LIVE,
        message: 'Your campaign Acme - ORD-1 is now live!',
      }),
    );
  });

  it('skips activities that are not for the customer, or have no actor', async () => {
    const { service, userNotifications } = build();
    await service.record({
      type: ActivityTypeEnum.PARTNER_DETAILS_UPDATED,
      description: 'Skyline',
      actor: 'p1',
      entityType: ActivityEntityEnum.MEDIA_PARTNER,
      entityId,
    });
    await service.record({
      type: ActivityTypeEnum.BOOKING_CONFIRMED,
      description: 'Acme - ORD-1',
      subDescription: 'x',
      entityType: ActivityEntityEnum.BOOKING,
      entityId,
    });
    expect(userNotifications.create).not.toHaveBeenCalled();
  });
});

const filter = (f: Partial<ActivityFilterDto> = {}) =>
  ({ page: 1, limit: 10, ...f }) as ActivityFilterDto;

describe('ActivityService admin notifications', () => {
  const activity = {
    type: ActivityTypeEnum.NEW_BOOKING_ORDER,
    description: 'Acme - VAAD-BK-1098',
    actor: 'u1',
    entityType: ActivityEntityEnum.ORDER,
    entityId: '507f1f77bcf86cd799439011',
  };

  it("notifies the activity's section when a customer caused it", async () => {
    const { service, notifications } = build();
    await service.record(activity);
    expect(notifications.create).toHaveBeenCalledWith({
      type: ActivityTypeEnum.NEW_BOOKING_ORDER,
      section: AdminSectionEnum.BOOKINGS_ORDERS,
      title: 'New booking order',
      message: 'Acme - VAAD-BK-1098',
      subMessage: 'Esther Adeola',
      entityType: ActivityEntityEnum.ORDER,
      entityId: '507f1f77bcf86cd799439011',
    });
  });

  it("does not notify for a team member's own action", async () => {
    const { service, notifications } = build();
    await adminContext.run({ adminId: '507f1f77bcf86cd799439012' }, () =>
      service.record(activity),
    );
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('still records the activity when the notification fails', async () => {
    const { service, activities, notifications } = build();
    notifications.create.mockRejectedValue(new Error('db down'));
    await expect(service.record(activity)).resolves.toBeUndefined();
    expect(activities.create).toHaveBeenCalled();
  });
});

describe('ActivityService.record', () => {
  const entity = {
    entityType: ActivityEntityEnum.ORDER,
    entityId: '507f1f77bcf86cd799439011',
  };

  it('stores the tab with the type, and the actor’s name', async () => {
    const { service, activities } = build();

    await service.record({
      type: ActivityTypeEnum.NEW_BOOKING_ORDER,
      description: 'Acme - VAAD-BK-1098',
      status: 'PENDING',
      actor: 'u1',
      ...entity,
    });

    expect(activities.create).toHaveBeenCalledWith(
      expect.objectContaining({
        category: ActivityCategoryEnum.BOOKINGS_ORDERS,
        subDescription: 'Esther Adeola',
        status: 'PENDING',
      }),
    );
  });

  it('keeps a given subDescription without looking up the actor', async () => {
    const { service, activities, users } = build();

    await service.record({
      type: ActivityTypeEnum.BILLBOARD_ADDED,
      description: 'Unipole',
      subDescription: 'Ikeja, Lagos',
      actor: 'u1',
      ...entity,
    });

    expect(users.findById).not.toHaveBeenCalled();
    expect(activities.create).toHaveBeenCalledWith(
      expect.objectContaining({
        category: ActivityCategoryEnum.BOARDS,
        subDescription: 'Ikeja, Lagos',
      }),
    );
  });

  it('never throws, so the action it records still succeeds', async () => {
    const { service, activities } = build();
    activities.create.mockRejectedValue(new Error('db down'));

    await expect(
      service.record({
        type: ActivityTypeEnum.BILLBOARD_DELETED,
        description: 'Unipole',
        ...entity,
      }),
    ).resolves.toBeUndefined();
  });
});

describe('ActivityService.list', () => {
  it('pages newest first and labels each row', async () => {
    const createdAt = new Date('2026-02-28');
    const { service, query } = build(
      [
        {
          _id: 'a1',
          type: ActivityTypeEnum.PAYMENT_RECEIVED,
          category: ActivityCategoryEnum.PAYMENT,
          description: '₦56,900',
          entityType: ActivityEntityEnum.ORDER,
          entityId: 'o1',
          createdAt,
        },
      ],
      100,
    );

    const result = await service.list(filter({ page: 2 }));

    expect(result).toMatchObject({
      count: 100,
      totalPages: 10,
      currentPage: 2,
      nextPage: 3,
    });
    expect(result.foundItems[0]).toEqual({
      id: 'a1',
      type: ActivityTypeEnum.PAYMENT_RECEIVED,
      category: ActivityCategoryEnum.PAYMENT,
      title: 'Payment received',
      description: '₦56,900',
      subDescription: null,
      status: null,
      entityType: ActivityEntityEnum.ORDER,
      entityId: 'o1',
      createdAt,
    });
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.skip).toHaveBeenCalledWith(10);
  });

  it('applies the tab, filters and an escaped search', async () => {
    const { service, activities } = build();
    const from = new Date('2026-02-01');
    const to = new Date('2026-03-01');

    await service.list(
      filter({
        category: ActivityCategoryEnum.BOARDS,
        type: ActivityTypeEnum.BILLBOARD_ADDED,
        status: 'Available',
        search: ' a.b ',
        from,
        to,
      }),
    );

    const [query] = activities.find.mock.calls[0];
    expect(query).toMatchObject({
      category: ActivityCategoryEnum.BOARDS,
      type: ActivityTypeEnum.BILLBOARD_ADDED,
      status: 'Available',
      createdAt: { $gte: from, $lt: to },
    });
    const pattern = query.$or[0].description as RegExp;
    expect(pattern.test('A.B Media')).toBe(true);
    expect(pattern.test('axb')).toBe(false);
    expect(query.$or[1].subDescription).toBe(pattern);
  });

  it('lists everything with no filters', async () => {
    const { service, activities } = build();
    await service.list(filter());
    expect(activities.find).toHaveBeenCalledWith({});
  });
});
