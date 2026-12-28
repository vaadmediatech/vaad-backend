jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

import { Types } from 'mongoose';
import { BillBoardApprovalEnum } from 'src/billboard/enum/billboard.enum';
import { WatchBoardService } from './watch-board.service';

const NOW = new Date('2026-12-28T10:00:00.000Z');
const PAST = new Date('2026-12-01T00:00:00.000Z');
const FUTURE = new Date('2027-01-20T00:00:00.000Z');

const id = () => new Types.ObjectId();
const userId = id();

const led = {
  _id: id(),
  mediaType: 'LED Billboard',
  productType: 'Gantry LED',
  city: 'Lekki',
  state: 'Lagos',
  approvalStatus: BillBoardApprovalEnum.Approved,
  availableDate: PAST,
};
const staticBoard = {
  _id: id(),
  mediaType: 'Static Billboard',
  city: 'Ikeja',
  state: 'Lagos',
  approvalStatus: BillBoardApprovalEnum.Approved,
  availableDate: FUTURE,
};
const reserved = {
  _id: id(),
  mediaType: 'LED Billboard',
  city: 'Wuse',
  state: 'Abuja',
  approvalStatus: BillBoardApprovalEnum.Approved,
  availableDate: PAST,
  adminStatus: 'reserved',
};
const deletedId = id();

const watches = [
  { billboard: led._id, watchedAt: new Date('2026-12-20') },
  { billboard: deletedId, watchedAt: new Date('2026-12-19') },
  { billboard: staticBoard._id, watchedAt: new Date('2026-12-18') },
  { billboard: reserved._id, watchedAt: new Date('2026-12-17') },
];

const chain = (value: unknown) => {
  const q: Record<string, jest.Mock> = {};
  for (const name of ['sort', 'select', 'limit', 'skip', 'lean']) {
    q[name] = jest.fn(() => q);
  }
  q.exec = jest.fn(() => Promise.resolve(value));
  return q;
};

function build() {
  const all = [led, staticBoard, reserved];
  const watchModel = { find: jest.fn(() => chain(watches)) };
  const boardModel = {
    find: jest.fn(({ _id }: { _id: { $in: Types.ObjectId[] } }) => {
      const ids = _id.$in.map(String);
      return chain(all.filter((board) => ids.includes(String(board._id))));
    }),
  };
  const billboardService = {
    presentBoards: jest.fn((boards: { _id: Types.ObjectId }[]) =>
      Promise.resolve(boards.map((board) => ({ _id: board._id }))),
    ),
  };
  const service = new WatchBoardService(
    watchModel as never,
    boardModel as never,
    {} as never,
    billboardService as never,
    {} as never,
    {} as never,
  );
  return { service, watchModel };
}

const ids = (result: { foundItems: { billboard?: { _id: unknown } }[] }) =>
  result.foundItems.map((item) => String(item.billboard?._id));

describe('My Watchlist', () => {
  it('counts saved, available and unavailable boards, skipping deleted ones', async () => {
    const { service } = build();
    await expect(service.myStats(String(userId), NOW)).resolves.toEqual({
      totalSaved: 3,
      available: 1,
      unavailable: 2,
      boardTypes: ['LED Billboard', 'Static Billboard'],
    });
  });

  it('is empty with no watches', async () => {
    const { service, watchModel } = build();
    watchModel.find.mockReturnValueOnce(chain([]));
    await expect(service.myStats(String(userId), NOW)).resolves.toEqual({
      totalSaved: 0,
      available: 0,
      unavailable: 0,
      boardTypes: [],
    });
  });

  it('lists watched boards newest first with the availability pill', async () => {
    const { service } = build();
    const result = await service.mine(
      String(userId),
      { page: 1, limit: 10 },
      NOW,
    );
    expect(result.count).toBe(3);
    expect(ids(result)).toEqual([
      String(led._id),
      String(staticBoard._id),
      String(reserved._id),
    ]);
    expect(result.foundItems.map((item) => item.available)).toEqual([
      true,
      false,
      false,
    ]);
  });

  it('filters by availability, board type and search', async () => {
    const { service } = build();
    const unavailable = await service.mine(
      String(userId),
      { page: 1, limit: 10, availability: 'unavailable' },
      NOW,
    );
    expect(ids(unavailable)).toEqual([
      String(staticBoard._id),
      String(reserved._id),
    ]);

    const leds = await service.mine(
      String(userId),
      { page: 1, limit: 10, mediaTypes: ['led billboard'] },
      NOW,
    );
    expect(ids(leds)).toEqual([String(led._id), String(reserved._id)]);

    const abuja = await service.mine(
      String(userId),
      { page: 1, limit: 10, search: 'abuja' },
      NOW,
    );
    expect(ids(abuja)).toEqual([String(reserved._id)]);
  });

  it('pages after filtering', async () => {
    const { service } = build();
    const second = await service.mine(
      String(userId),
      { page: 2, limit: 2 },
      NOW,
    );
    expect(second).toMatchObject({
      count: 3,
      totalPages: 2,
      currentPage: 2,
      nextPage: null,
    });
    expect(ids(second)).toEqual([String(reserved._id)]);
  });
});
