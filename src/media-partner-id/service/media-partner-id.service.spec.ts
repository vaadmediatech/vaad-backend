import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import type { Billboard } from '../../billboard/schema/billboard.schema';
import type { MediaPartnerService } from '../../media-partner/service/media-partner.service';
import { MediaPartnerIdStatus } from '../dto/create-media-partner-id.dto';
import type { MediaPartnerId } from '../schema/media-partner-id.schema';
import { MediaPartnerIdService } from './media-partner-id.service';

const chain = <T>(value: T) => {
  const query = {
    populate: () => query,
    lean: () => query,
    orFail: (error: Error) =>
      value == null
        ? {
            exec: () => Promise.reject(error),
            lean: () => ({ exec: () => Promise.reject(error) }),
          }
        : query,
    exec: () => Promise.resolve(value),
  };
  return query;
};

function setup(
  existing: { code: string; mediaPartnerId?: Types.ObjectId | null } | null,
) {
  const _id = new Types.ObjectId();
  const doc = existing && { _id, mediaPartnerId: null, ...existing };

  const session = {
    withTransaction: async (fn: () => Promise<void>) => fn(),
    endSession: jest.fn(),
  };

  const ids = {
    findById: jest.fn(() => chain(doc)),
    updateOne: jest.fn().mockResolvedValue({}),
    deleteOne: jest.fn(() => ({ exec: () => Promise.resolve({}) })),
    startSession: jest.fn().mockResolvedValue(session),
  };
  const boards = {
    updateMany: jest.fn().mockResolvedValue({}),
    countDocuments: jest.fn(() => ({ exec: () => Promise.resolve(0) })),
  };
  const partnerId = new Types.ObjectId();
  const partners = {
    findActive: jest.fn().mockResolvedValue({ _id: partnerId }),
  };

  const service = new MediaPartnerIdService(
    ids as unknown as Model<MediaPartnerId>,
    boards as unknown as Model<Billboard>,
    partners as unknown as MediaPartnerService,
  );

  return { service, ids, boards, partners, partnerId, id: _id.toString() };
}

describe('MediaPartnerIdService.update', () => {
  it('renames the code on the boards that use it', async () => {
    const { service, ids, boards, id } = setup({ code: 'MP-001' });

    await service.update(id, { code: ' vaad-mp-0049 ' });

    expect(ids.updateOne).toHaveBeenCalledWith(
      expect.anything(),
      { $set: { code: 'VAAD-MP-0049' } },
      expect.anything(),
    );
    expect(boards.updateMany).toHaveBeenCalledWith(
      { partnerId: 'MP-001' },
      { $set: { partnerId: 'VAAD-MP-0049' } },
      expect.anything(),
    );
  });

  it('leaves boards alone when only the partner changes', async () => {
    const { service, ids, boards, partners, partnerId, id } = setup({
      code: 'MP-001',
    });

    await service.update(id, { mediaPartnerId: partnerId.toString() });

    expect(partners.findActive).toHaveBeenCalledWith(partnerId.toString());
    expect(ids.updateOne).toHaveBeenCalledWith(
      expect.anything(),
      { $set: { mediaPartnerId: partnerId } },
      expect.anything(),
    );
    expect(boards.updateMany).not.toHaveBeenCalled();
  });

  it('unassigns when mediaPartnerId is null', async () => {
    const { service, ids, partners, id } = setup({
      code: 'MP-001',
      mediaPartnerId: new Types.ObjectId(),
    });

    await service.update(id, { mediaPartnerId: null });

    expect(partners.findActive).not.toHaveBeenCalled();
    expect(ids.updateOne).toHaveBeenCalledWith(
      expect.anything(),
      { $set: { mediaPartnerId: null } },
      expect.anything(),
    );
  });

  it('writes nothing when the code is unchanged', async () => {
    const { service, ids, id } = setup({ code: 'MP-001' });

    await service.update(id, { code: 'mp-001' });

    expect(ids.updateOne).not.toHaveBeenCalled();
  });

  it('404s for an unknown id', async () => {
    const { service } = setup(null);

    await expect(
      service.update(new Types.ObjectId().toString(), { code: 'X' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('MediaPartnerIdService.remove', () => {
  it('refuses while boards use the code', async () => {
    const { service, ids, boards, id } = setup({ code: 'MP-001' });
    boards.countDocuments.mockReturnValue({ exec: () => Promise.resolve(2) });

    await expect(service.remove(id)).rejects.toThrow(
      new ConflictException(
        'MP-001 is used by 2 boards. Choose another partner ID to move them to (reassignTo).',
      ),
    );
    expect(ids.deleteOne).not.toHaveBeenCalled();
  });

  it('deletes an unused code', async () => {
    const { service, ids, id } = setup({ code: 'MP-001' });

    await expect(service.remove(id)).resolves.toEqual({
      id,
      deleted: true,
      code: 'MP-001',
      boardsMoved: 0,
      reassignedTo: null,
    });
    expect(ids.deleteOne).toHaveBeenCalled();
  });

  it('moves the boards to another code, then deletes', async () => {
    const { service, ids, boards, id } = setup({ code: 'MP-001' });
    boards.countDocuments.mockReturnValue({ exec: () => Promise.resolve(2) });
    boards.updateMany.mockResolvedValue({ modifiedCount: 2 });
    const target = new Types.ObjectId();
    ids.findById
      .mockImplementationOnce(
        () => chain({ _id: new Types.ObjectId(id), code: 'MP-001' }) as never,
      )
      .mockImplementationOnce(
        () =>
          ({ select: () => chain({ _id: target, code: 'MP-002' }) }) as never,
      );

    await expect(service.remove(id, target.toString())).resolves.toMatchObject({
      boardsMoved: 2,
      reassignedTo: 'MP-002',
    });
    expect(boards.updateMany).toHaveBeenCalledWith(
      { partnerId: 'MP-001' },
      { $set: { partnerId: 'MP-002' } },
      expect.anything(),
    );
    expect(ids.deleteOne).toHaveBeenCalled();
  });

  it('refuses moving the boards to the same ID', async () => {
    const { service, ids, id } = setup({ code: 'MP-001' });
    await expect(service.remove(id, id)).rejects.toThrow(
      'Choose a different partner ID to move the billboards to',
    );
    expect(ids.deleteOne).not.toHaveBeenCalled();
  });
});

describe('MediaPartnerIdService.list', () => {
  it('filters by status and searches codes and partners', async () => {
    const partnerId = new Types.ObjectId();
    const find = jest.fn(() => ({
      sort: () => ({
        skip: () => ({ limit: () => chain([]) }),
      }),
    }));
    const countDocuments = jest.fn(() => ({ exec: () => Promise.resolve(0) }));
    const findIdsMatching = jest.fn().mockResolvedValue([partnerId]);

    const service = new MediaPartnerIdService(
      { find, countDocuments } as unknown as Model<MediaPartnerId>,
      {} as Model<Billboard>,
      { findIdsMatching } as unknown as MediaPartnerService,
    );

    const result = await service.list({
      page: 1,
      limit: 10,
      search: 'mp-0',
      status: MediaPartnerIdStatus.ASSIGNED,
    });

    expect(find).toHaveBeenCalledWith({
      mediaPartnerId: { $ne: null },
      $or: [{ code: /mp-0/i }, { mediaPartnerId: { $in: [partnerId] } }],
    });
    expect(result).toMatchObject({ count: 0, totalPages: 0, foundItems: [] });
  });
});
