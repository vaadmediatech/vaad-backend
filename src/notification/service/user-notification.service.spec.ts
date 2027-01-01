import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { UserNotificationService } from './user-notification.service';

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

describe('UserNotificationService.markRead', () => {
  const userId = new Types.ObjectId().toString();
  const id = new Types.ObjectId().toString();
  let model: {
    updateOne: jest.Mock;
    exists: jest.Mock;
    countDocuments: jest.Mock;
  };
  let service: UserNotificationService;

  beforeEach(() => {
    model = {
      updateOne: jest.fn().mockReturnValue(exec({ matchedCount: 1 })),
      exists: jest.fn().mockResolvedValue(null),
      countDocuments: jest.fn().mockReturnValue(exec(3)),
    };
    service = new UserNotificationService(model as never);
  });

  it('marks an unread one with a plain update, not a pipeline', async () => {
    await expect(service.markRead(userId, id)).resolves.toEqual({
      unreadCount: 3,
    });
    const [filter, update, options] = model.updateOne.mock.calls[0] as [
      Record<string, unknown>,
      unknown,
      unknown,
    ];
    expect(String(filter._id)).toBe(id);
    expect(String(filter.user)).toBe(userId);
    expect(filter.readAt).toBeNull();
    expect(Array.isArray(update)).toBe(false);
    expect(update).toEqual({ $set: { readAt: expect.any(Date) as Date } });
    expect(options).toEqual({ timestamps: false });
  });

  it('is fine reading one twice', async () => {
    model.updateOne.mockReturnValue(exec({ matchedCount: 0 }));
    model.exists.mockResolvedValue({ _id: id });
    await expect(service.markRead(userId, id)).resolves.toEqual({
      unreadCount: 3,
    });
  });

  it("404s for someone else's or a missing notification", async () => {
    model.updateOne.mockReturnValue(exec({ matchedCount: 0 }));
    await expect(service.markRead(userId, id)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.markRead(userId, 'nope')).rejects.toThrow(
      'Notification not found',
    );
  });
});
