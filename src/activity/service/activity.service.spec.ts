import { Model } from 'mongoose';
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
  const service = new ActivityService(
    activities as unknown as Model<Activity>,
    users as unknown as Model<User>,
  );
  return { service, activities, users, query };
}

const filter = (f: Partial<ActivityFilterDto> = {}) =>
  ({ page: 1, limit: 10, ...f }) as ActivityFilterDto;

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
