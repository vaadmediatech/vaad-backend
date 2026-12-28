import { Types } from 'mongoose';
import { OPEN_BOOKING_STATUSES } from 'src/order/enum/order.enum';
import { BillBoardApprovalEnum } from '../enum/billboard.enum';
import { BillboardService } from './billboard.service';

jest.mock('src/media-partner-id/service/media-partner-id.service', () => ({
  MediaPartnerIdService: class {},
}));

const id = () => new Types.ObjectId();
const board = (_id: Types.ObjectId, name: string) => ({
  _id,
  name,
  toJSON: () => ({ _id, name, photos: [] }),
});

function build({
  ranked = [] as { _id: Types.ObjectId; count: number }[],
  booked = [] as ReturnType<typeof board>[],
  newest = [] as ReturnType<typeof board>[],
  favorites = [] as string[],
} = {}) {
  const bookings = {
    aggregate: jest.fn<
      { exec: () => Promise<unknown> },
      [Record<string, unknown>[]]
    >(() => ({ exec: () => Promise.resolve(ranked) })),
  };
  const newestQuery = {
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    exec: jest.fn(() => Promise.resolve(newest)),
  };
  const boards = {
    find: jest
      .fn<unknown, [Record<string, unknown>]>()
      .mockReturnValueOnce({ exec: () => Promise.resolve(booked) })
      .mockReturnValueOnce(newestQuery),
  };
  const service = new (BillboardService as any)(
    boards,
    bookings,
    {},
    {},
    {},
    {
      getOrCreateFavorites: jest.fn(() => Promise.resolve({ favorites })),
    },
    {},
    {
      priceBoards: (list: unknown[]) =>
        Promise.resolve(
          list.map(() => ({ price: 100, discountedPrice: null })),
        ),
    },
    { toReadableUrls: (urls: string[]) => Promise.resolve(urls) },
    {},
    {},
    {},
  ) as BillboardService;
  return { service, bookings, boards, newestQuery };
}

describe('BillboardService.frequentlyBooked', () => {
  it('ranks approved boards by open bookings, most booked first', async () => {
    const [a, b, c] = [id(), id(), id()];
    const { service, bookings, boards } = build({
      ranked: [
        { _id: a, count: 9 },
        { _id: b, count: 4 },
        { _id: c, count: 2 },
      ],
      // c was unapproved since, so find leaves it out; order is not kept.
      booked: [board(b, 'B'), board(a, 'A')],
      newest: [board(id(), 'New')],
    });

    const result = await service.frequentlyBooked(3);

    expect(bookings.aggregate.mock.calls[0][0][0]).toEqual({
      $match: { status: { $in: OPEN_BOOKING_STATUSES } },
    });
    expect(boards.find.mock.calls[0][0]).toMatchObject({
      approvalStatus: BillBoardApprovalEnum.Approved,
    });
    expect(
      result.map((r) => [
        (r as unknown as { name: string }).name,
        r.bookingCount,
      ]),
    ).toEqual([
      ['A', 9],
      ['B', 4],
      ['New', 0],
    ]);
  });

  it('fills an empty section with the newest approved boards', async () => {
    const { service, newestQuery } = build({
      newest: [board(id(), 'N1'), board(id(), 'N2'), board(id(), 'N3')],
    });
    const result = await service.frequentlyBooked(3);
    expect(newestQuery.limit).toHaveBeenCalledWith(3);
    expect(result).toHaveLength(3);
    expect(result.every((r) => r.bookingCount === 0)).toBe(true);
  });

  it("does not look further when enough boards are booked, and marks the customer's hearts", async () => {
    const [a, b] = [id(), id()];
    const { service, boards } = build({
      ranked: [
        { _id: a, count: 5 },
        { _id: b, count: 3 },
      ],
      booked: [board(a, 'A'), board(b, 'B')],
      favorites: [String(b)],
    });
    const result = await service.frequentlyBooked(2, String(id()));
    expect(boards.find).toHaveBeenCalledTimes(1);
    expect(result.map((r) => r.favorite)).toEqual([false, true]);
    expect(result[0]).toMatchObject({ currentPrice: 100, bookable: false });
  });
});
