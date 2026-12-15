import {
  Logger,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { HydratedDocument, isValidObjectId, Model } from 'mongoose';
import { Billboard } from 'src/billboard/schema/billboard.schema';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { bookingBlockReason } from 'src/billboard/service/board-status';
import { OrderItemDTO, UpdateCartItemDTO } from '../dto/order.dto';
import { Cart } from '../schema/cart.schema';
import { lagosDay } from './booking-pricing';

type CartDocument = HydratedDocument<Cart>;
type BoardDocument = HydratedDocument<Billboard>;

const DUPLICATE_KEY = 11000;

/** Start dates are whole days in Lagos time; today is allowed. */
function assertStartDate(startDate: Date | string | undefined, now: Date) {
  if (startDate === undefined || startDate === null) return;

  const start = new Date(startDate);
  if (Number.isNaN(start.getTime())) {
    throw new BadRequestException('Start date is not a valid date');
  }
  if (lagosDay(start)! < lagosDay(now)!) {
    throw new BadRequestException('Start date cannot be in the past');
  }
}

@Injectable()
export class CartService {
  private readonly logger = new Logger(CartService.name);

  constructor(
    @InjectModel(Cart.name) private readonly CartModel: Model<Cart>,
    private readonly billboardService: BillboardService,
  ) {}

  /**
   * Cart items as the My Cart panel shows them. Each board is shown the way
   * the board details page shows it (currentPrice, signed photos, status,
   * bookable), and each item gets amount = currentPrice × months. An item
   * whose board was deleted has billboard null, bookable false, amount 0.
   */
  private async present(items: CartDocument[]) {
    const boards = items
      .map((item) => item.billboard as BoardDocument | null)
      .filter((board): board is BoardDocument => board != null);
    const shown = await this.billboardService.presentBoards(boards);
    const byId = new Map(shown.map((board) => [String(board._id), board]));

    return items.map((item) => {
      const json = item.toJSON() as Record<string, any>;
      const id = (item.billboard as BoardDocument | null)?._id;
      const board = id ? byId.get(String(id)) : undefined;

      return {
        ...json,
        billboard: board ?? null,
        bookable: board?.bookable ?? false,
        amount: board ? board.currentPrice * (item.durationInMonths ?? 1) : 0,
      };
    });
  }

  async addToCart(userId: string, { billboardId, ...item }: OrderItemDTO) {
    const board = await this.billboardService.getOneBillboard(billboardId);
    const now = new Date();

    const reason = bookingBlockReason(board, now);
    if (reason) throw new BadRequestException(reason);
    assertStartDate(item.startDate, now);

    let created: CartDocument;
    try {
      created = await this.CartModel.create({
        userId,
        billboard: billboardId,
        ...item,
      });
    } catch (error) {
      // The unique (userId, billboard) index also catches double clicks.
      if ((error as { code?: number }).code === DUPLICATE_KEY) {
        throw new BadRequestException('Billboard already added to cart');
      }
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }

    await created.populate('billboard');
    const [shown] = await this.present([created]);
    return shown;
  }

  /** Changes only the caller's own item, and only the fields sent. */
  async updateCart(id: string, userId: string, changes: UpdateCartItemDTO) {
    if (!isValidObjectId(id)) {
      throw new NotFoundException('Cart item not found');
    }
    assertStartDate(changes.startDate, new Date());

    const set: Partial<Cart> = {};
    if (changes.durationInMonths !== undefined) {
      set.durationInMonths = changes.durationInMonths;
    }
    if (changes.startDate !== undefined) {
      set.startDate = changes.startDate;
    }

    const item = await this.CartModel.findOneAndUpdate(
      { _id: id, userId },
      { $set: set },
      { returnDocument: 'after' },
    )
      .orFail(new NotFoundException('Cart item not found'))
      .populate('billboard');

    const [shown] = await this.present([item]);
    return shown;
  }

  /**
   * The My Cart panel: items newest first, how many there are, and the
   * subtotal of the items that can still be booked.
   */
  async getUserCart(userId: string) {
    const found = await this.CartModel.find({ userId })
      .sort({ _id: -1 })
      .populate('billboard');
    const items = await this.present(found);

    return {
      carts: items,
      count: items.length,
      subtotal: items
        .filter((item) => item.bookable)
        .reduce((sum, item) => sum + item.amount, 0),
    };
  }

  async deleteCartItem(_id: string, userId: string): Promise<Cart> {
    if (!isValidObjectId(_id)) {
      throw new NotFoundException('Cart item not found');
    }
    return this.CartModel.findOneAndDelete({ _id, userId }).orFail(
      new NotFoundException('Cart item not found'),
    );
  }

  async emptyUserCart(userId: string) {
    await this.CartModel.deleteMany({ userId });
  }

  /** Takes boards that were just booked out of the user's cart. */
  async removeBoards(userId: string, billboardIds: string[]) {
    await this.CartModel.deleteMany({
      userId,
      billboard: { $in: billboardIds },
    });
  }
}
