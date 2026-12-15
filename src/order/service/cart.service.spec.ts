import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Model } from 'mongoose';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { BillBoardApprovalEnum } from 'src/billboard/enum/billboard.enum';
import { CreateOrderPaymentDTO, UpdateCartItemDTO } from '../dto/order.dto';
import { PaymentType } from '../enum/payment.enum';
import { Cart } from '../schema/cart.schema';
import { CartService } from './cart.service';

jest.mock('src/billboard/service/billboard.service', () => ({
  BillboardService: class {},
}));

const itemId = '507f1f77bcf86cd799439011';
const boardId = '507f1f77bcf86cd799439022';
const DAY = 24 * 60 * 60 * 1000;

const board = (extra: Record<string, unknown> = {}) => ({
  _id: boardId,
  price: 300_000,
  approvalStatus: BillBoardApprovalEnum.Approved,
  availableDate: new Date(Date.now() - DAY),
  ...extra,
});

const cartItem = (billboard: unknown, durationInMonths = 2) => ({
  billboard,
  durationInMonths,
  toJSON: () => ({ _id: itemId, billboard, durationInMonths }),
});

function build(found: unknown) {
  const query = {
    orFail: jest.fn().mockReturnThis(),
    populate: jest.fn().mockResolvedValue(found),
  };
  const created = {
    ...(found as object),
    populate: jest.fn().mockResolvedValue(undefined),
  };
  const carts = {
    findOneAndUpdate: jest.fn().mockReturnValue(query),
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnValue({
        populate: jest.fn().mockResolvedValue(found ? [found] : []),
      }),
    }),
    create: jest.fn().mockResolvedValue(created),
    deleteMany: jest.fn().mockResolvedValue({}),
  };
  const boards = {
    getOneBillboard: jest.fn().mockResolvedValue(board()),
    // Shown the way the real presentBoards does, with a 10% discount.
    presentBoards: jest.fn((list: { _id: string; price: number }[]) =>
      Promise.resolve(
        list.map((b) => ({
          ...b,
          currentPrice: b.price * 0.9,
          bookable: true,
        })),
      ),
    ),
  };
  const service = new CartService(
    carts as unknown as Model<Cart>,
    boards as unknown as BillboardService,
  );
  return { service, carts, query, boards };
}

describe('CartService.addToCart', () => {
  const add = { billboardId: boardId, durationInMonths: 2 } as never;

  it('adds an available board and returns it as the cart shows it', async () => {
    const { service, carts } = build(cartItem(board()));

    const item = await service.addToCart('user-1', add);

    expect(carts.create).toHaveBeenCalledWith({
      userId: 'user-1',
      billboard: boardId,
      durationInMonths: 2,
    });
    expect(item.amount).toBe(540_000);
    expect(item.bookable).toBe(true);
  });

  it('refuses "Coming soon" boards', async () => {
    const { service, carts, boards } = build(null);
    boards.getOneBillboard.mockResolvedValue(
      board({ availableDate: new Date(Date.now() + 5 * DAY) }),
    );

    await expect(service.addToCart('user-1', add)).rejects.toThrow(
      'This board is not available yet',
    );
    expect(carts.create).not.toHaveBeenCalled();
  });

  it('refuses boards that are not approved', async () => {
    const { service, boards } = build(null);
    boards.getOneBillboard.mockResolvedValue(
      board({ approvalStatus: BillBoardApprovalEnum.PENDING }),
    );

    await expect(service.addToCart('user-1', add)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('refuses a start date in the past', async () => {
    const { service, carts } = build(null);
    const startDate = new Date(Date.now() - 3 * DAY).toISOString();

    await expect(
      service.addToCart('user-1', { ...(add as object), startDate } as never),
    ).rejects.toThrow('Start date cannot be in the past');
    expect(carts.create).not.toHaveBeenCalled();
  });

  it('turns a duplicate (e.g. a double click) into a 400', async () => {
    const { service, carts } = build(null);
    carts.create.mockRejectedValue(
      Object.assign(new Error('dup'), { code: 11000 }),
    );

    await expect(service.addToCart('user-1', add)).rejects.toThrow(
      'Billboard already added to cart',
    );
  });
});

describe('CartService.updateCart', () => {
  it('only touches the caller’s own item, and only the fields sent', async () => {
    const { service, carts } = build(cartItem(board()));

    await service.updateCart(itemId, 'user-1', { durationInMonths: 2 });

    expect(carts.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: itemId, userId: 'user-1' },
      { $set: { durationInMonths: 2 } },
      { returnDocument: 'after' },
    );
  });

  it('404s for an item that is not the caller’s', async () => {
    const { service, query } = build(null);
    query.populate.mockRejectedValue(
      new NotFoundException('Cart item not found'),
    );

    await expect(
      service.updateCart(itemId, 'someone-else', { durationInMonths: 2 }),
    ).rejects.toThrow(NotFoundException);
  });

  it('404s for a malformed id without querying', async () => {
    const { service, carts } = build(null);
    await expect(
      service.updateCart('nope', 'user-1', { durationInMonths: 2 }),
    ).rejects.toThrow(NotFoundException);
    expect(carts.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('CartService.getUserCart', () => {
  it('returns the items, count and subtotal for the My Cart panel', async () => {
    const { service } = build(cartItem(board(), 2));

    const cart = await service.getUserCart('user-1');

    expect(cart.count).toBe(1);
    expect(cart.carts[0].billboard?.currentPrice).toBe(270_000);
    expect(cart.carts[0].amount).toBe(540_000);
    expect(cart.subtotal).toBe(540_000);
  });

  it('keeps items whose board was deleted, out of the subtotal', async () => {
    const { service } = build(cartItem(null));

    const cart = await service.getUserCart('user-1');

    expect(cart.carts[0].billboard).toBeNull();
    expect(cart.carts[0].bookable).toBe(false);
    expect(cart.subtotal).toBe(0);
  });
});

describe('CartService.removeBoards', () => {
  it('removes only the booked boards from that user’s cart', async () => {
    const { service, carts } = build(null);
    await service.removeBoards('user-1', [boardId]);
    expect(carts.deleteMany).toHaveBeenCalledWith({
      userId: 'user-1',
      billboard: { $in: [boardId] },
    });
  });
});

describe('Booking and cart DTOs', () => {
  const booking = (extra: Record<string, unknown> = {}) =>
    plainToInstance(CreateOrderPaymentDTO, {
      orderItems: [{ billboardId: boardId, durationInMonths: 1 }],
      brandName: 'VAAD Limited',
      industry: 'Advertising',
      campaignObjective: 'Awareness',
      paymentType: PaymentType.INSTANT,
      acceptTermsAndConditions: true,
      ...extra,
    });
  const failedFields = async (dto: object) =>
    (await validate(dto)).map((error) => error.property);

  it('accepts a booking without artwork, notes or a coupon', async () => {
    expect(await failedFields(booking())).toEqual([]);
  });

  it('requires the terms to be accepted', async () => {
    expect(
      await failedFields(booking({ acceptTermsAndConditions: false })),
    ).toEqual(['acceptTermsAndConditions']);
  });

  it('rejects artwork entries that are not strings', async () => {
    expect(await failedFields(booking({ documents: [42] }))).toEqual([
      'documents',
    ]);
  });

  it('lets the cart change one field at a time', async () => {
    expect(
      await failedFields(
        plainToInstance(UpdateCartItemDTO, { durationInMonths: 3 }),
      ),
    ).toEqual([]);
    expect(
      await failedFields(
        plainToInstance(UpdateCartItemDTO, { startDate: 'x' }),
      ),
    ).toEqual(['startDate']);
  });
});
