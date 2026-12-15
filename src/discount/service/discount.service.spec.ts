import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import type { Billboard } from '../../billboard/schema/billboard.schema';
import { BillboardMediaTypeEnum } from '../../billboard/enum/billboard.enum';
import {
  type Discount,
  DiscountStatus,
  DiscountType,
} from '../schema/discount.schema';
import { DiscountService, type PricedBoard } from './discount.service';

const now = new Date('2026-12-08T12:00:00Z');

function discount(overrides: Partial<Discount> = {}) {
  return {
    _id: new Types.ObjectId(),
    name: 'Promo',
    type: DiscountType.PERCENTAGE,
    value: 10,
    startsAt: new Date('2026-12-01T00:00:00Z'),
    endsAt: new Date('2026-12-31T00:00:00Z'),
    status: DiscountStatus.ACTIVE,
    appliesToAllBoards: false,
    targets: [],
    ...overrides,
  };
}

/** A service whose discounts query returns `active`. */
function serviceWith(active: ReturnType<typeof discount>[]) {
  const find = jest.fn().mockReturnValue({
    lean: () => ({ exec: () => Promise.resolve(active) }),
  });

  return {
    service: new DiscountService(
      { find } as unknown as Model<Discount>,
      {} as Model<Billboard>,
    ),
    find,
  };
}

const board: PricedBoard = {
  price: 1000,
  mediaType: BillboardMediaTypeEnum.StaticBillboard,
  productType: '48 Sheet',
};

describe('DiscountService.priceBoards', () => {
  it('only asks for discounts running now', async () => {
    const { service, find } = serviceWith([]);

    await service.priceBoards([board], now);

    expect(find).toHaveBeenCalledWith({
      status: DiscountStatus.ACTIVE,
      startsAt: { $lte: now },
      endsAt: { $gte: now },
    });
  });

  it('keeps the normal price when no discount applies', async () => {
    const { service } = serviceWith([]);

    const [pricing] = await service.priceBoards([board], now);

    expect(pricing).toEqual({
      price: 1000,
      discountedPrice: null,
      discount: null,
    });
  });

  it('takes a percentage off boards of a selected kind', async () => {
    const promo = discount({
      targets: [
        {
          mediaType: BillboardMediaTypeEnum.StaticBillboard,
          productType: '48 Sheet',
        },
      ],
    });
    const { service } = serviceWith([promo]);

    const [pricing] = await service.priceBoards([board], now);

    expect(pricing.price).toBe(1000);
    expect(pricing.discountedPrice).toBe(900);
    expect(pricing.discount?._id).toBe(promo._id.toString());
  });

  it('ignores a discount for another kind of board', async () => {
    const { service } = serviceWith([
      discount({
        targets: [
          {
            mediaType: BillboardMediaTypeEnum.StaticBillboard,
            productType: '96 Sheet',
          },
        ],
      }),
    ]);

    const [pricing] = await service.priceBoards([board], now);

    expect(pricing.discountedPrice).toBeNull();
  });

  it("applies a fixed amount through the board's own discountId", async () => {
    const promo = discount({ type: DiscountType.FIXED, value: 250 });
    const { service } = serviceWith([promo]);

    const [pricing] = await service.priceBoards(
      [{ ...board, discountId: promo._id }],
      now,
    );

    expect(pricing.discountedPrice).toBe(750);
  });

  it('uses the cheapest price when several discounts apply', async () => {
    const { service } = serviceWith([
      discount({ appliesToAllBoards: true, value: 10 }),
      discount({
        appliesToAllBoards: true,
        type: DiscountType.FIXED,
        value: 300,
      }),
    ]);

    const [pricing] = await service.priceBoards([board], now);

    expect(pricing.discountedPrice).toBe(700);
  });

  it('skips a fixed discount that would make the board free', async () => {
    const { service } = serviceWith([
      discount({
        appliesToAllBoards: true,
        type: DiscountType.FIXED,
        value: 1000,
      }),
    ]);

    const [pricing] = await service.priceBoards([board], now);

    expect(pricing.discountedPrice).toBeNull();
  });
});
