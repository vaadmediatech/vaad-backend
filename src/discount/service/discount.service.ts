import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, mongo, type QueryFilter } from 'mongoose';
import { mediaAndProductsTypes } from '../../billboard/dto/media-type.dto';
import { Billboard } from '../../billboard/schema/billboard.schema';
import {
  CreateDiscountDto,
  ListDiscountsQuery,
  UpdateDiscountDto,
} from '../dto/create-discount.dto';
import {
  Discount,
  DiscountDisplayStatus,
  DiscountStatus,
  DiscountTarget,
  DiscountType,
} from '../schema/discount.schema';

const discountNameCollation = { locale: 'en', strength: 2 };
const duplicateDiscountMessage =
  'A discount with this name and date range already exists.';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

type DiscountRecord = Discount & { _id: { toString(): string } };

/** EXPIRED once the end date has passed; otherwise the stored status. */
export function getDiscountDisplayStatus(
  discount: Pick<Discount, 'status' | 'endsAt'>,
  now = new Date(),
): DiscountDisplayStatus {
  if (discount.endsAt.getTime() < now.getTime()) {
    return DiscountDisplayStatus.EXPIRED;
  }

  return discount.status === DiscountStatus.ACTIVE
    ? DiscountDisplayStatus.ACTIVE
    : DiscountDisplayStatus.INACTIVE;
}

/** Same shape as the boards page stats: count, last week's, and % change. */
function metric(count: number, lastWeekCount: number) {
  const changePercent =
    lastWeekCount > 0
      ? Number((((count - lastWeekCount) / lastWeekCount) * 100).toFixed(1))
      : null;

  return { count, lastWeekCount, changePercent };
}

/** The board fields pricing needs. */
export type PricedBoard = Pick<Billboard, 'price' | 'mediaType'> & {
  productType?: string;
  discountId?: { toString(): string } | null;
};

/** A board's normal price, and its discounted price while a discount runs. */
export interface BoardPricing {
  /** The board's normal (stored) price. */
  price: number;
  /** What the board costs now, or null when no discount applies. */
  discountedPrice: number | null;
  discount: {
    _id: string;
    name: string;
    type: DiscountType;
    value: number;
    endsAt: Date;
  } | null;
}

function discountCovers(discount: DiscountRecord, board: PricedBoard) {
  if (discount.appliesToAllBoards) return true;

  if (board.discountId?.toString() === discount._id.toString()) return true;

  return (discount.targets ?? []).some(
    (target) =>
      target.mediaType === String(board.mediaType) &&
      target.productType === board.productType,
  );
}

/**
 * The price after the discount, to 2 decimals. Null when it can't apply:
 * no valid price, or a fixed amount that would make the board free.
 */
function applyDiscount(price: number, discount: DiscountRecord) {
  if (!Number.isFinite(price) || price <= 0) return null;

  const discounted =
    discount.type === DiscountType.PERCENTAGE
      ? price * (1 - discount.value / 100)
      : price - discount.value;

  const rounded = Math.round(discounted * 100) / 100;

  return rounded > 0 && rounded < price ? rounded : null;
}

function escapeRegex(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

@Injectable()
export class DiscountService implements OnModuleInit {
  private readonly logger = new Logger(DiscountService.name);

  constructor(
    @InjectModel(Discount.name)
    private readonly discounts: Model<Discount>,
    @InjectModel(Billboard.name)
    private readonly billboards: Model<Billboard>,
  ) {}

  async onModuleInit(): Promise<void> {
    const indexName = await this.discounts.collection.createIndex(
      { name: 1, startsAt: 1, endsAt: 1 },
      {
        name: 'unique_discount_name_and_period',
        unique: true,
        collation: discountNameCollation,
      },
    );

    this.logger.log(`Unique discount index ready: ${indexName}`);
  }

  async create(dto: CreateDiscountDto) {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    if (!(endsAt.getTime() > Date.now())) {
      throw new BadRequestException('endsAt must be in the future');
    }

    const values = this.checkValues({
      name: dto.name,
      type: dto.type,
      value: dto.value,
      startsAt,
      endsAt,
      status: dto.status,
      appliesToAllBoards: dto.appliesToAllBoards ?? false,
      targets: dto.targets ?? [],
    });

    await this.assertUnique(values);

    try {
      const created = await this.discounts.create(values);
      return this.toView(created.toObject());
    } catch (error: unknown) {
      throw this.mapDuplicate(error);
    }
  }

  /**
   * Applies only the fields sent, then checks the merged discount against
   * the same rules as create (dates in order, percentage ≤ 100, unique).
   */
  async update(id: string, dto: UpdateDiscountDto) {
    const current = await this.findById(id);

    const appliesToAllBoards =
      dto.appliesToAllBoards ?? current.appliesToAllBoards ?? false;

    const values = this.checkValues({
      name: dto.name ?? current.name,
      type: dto.type ?? current.type,
      value: dto.value ?? current.value,
      startsAt: dto.startsAt ? new Date(dto.startsAt) : current.startsAt,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : current.endsAt,
      status: dto.status ?? current.status,
      appliesToAllBoards,
      // Switching to "All boards" clears the list unless new targets are sent.
      targets:
        dto.targets ??
        (dto.appliesToAllBoards === true ? [] : (current.targets ?? [])),
    });

    await this.assertUnique(values, current._id.toString());

    try {
      const updated = await this.discounts
        .findByIdAndUpdate(current._id, values, {
          returnDocument: 'after',
          runValidators: true,
        })
        .orFail(new NotFoundException('Discount not found'))
        .lean()
        .exec();

      return this.toView(updated);
    } catch (error: unknown) {
      throw this.mapDuplicate(error);
    }
  }

  /** The admin table: newest first, filtered by name and shown status. */
  async list(query: ListDiscountsQuery) {
    const now = new Date();
    const filter: QueryFilter<Discount> = {};

    if (query.search) {
      filter.name = { $regex: escapeRegex(query.search), $options: 'i' };
    }

    switch (query.status) {
      case DiscountDisplayStatus.EXPIRED:
        filter.endsAt = { $lt: now };
        break;
      case DiscountDisplayStatus.ACTIVE:
      case DiscountDisplayStatus.INACTIVE:
        filter.endsAt = { $gte: now };
        filter.status = query.status as unknown as DiscountStatus;
        break;
    }

    const { page, limit } = query;

    const [count, items] = await Promise.all([
      this.discounts.countDocuments(filter).exec(),
      this.discounts
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
    ]);

    const totalPages = Math.ceil(count / limit);

    return {
      count,
      limit,
      totalPages,
      nextPage: page + 1 > totalPages ? null : page + 1,
      currentPage: page,
      foundItems: items.map((item) => this.toView(item, now)),
    };
  }

  /** Id, name and status of every discount, for the board form's dropdown. */
  async options() {
    const now = new Date();
    const items = await this.discounts
      .find()
      .select('name status endsAt')
      .sort({ createdAt: -1, _id: -1 })
      .lean()
      .exec();

    return items.map((item) => ({
      _id: item._id.toString(),
      name: item.name,
      status: getDiscountDisplayStatus(item, now),
    }));
  }

  /**
   * Total, active and expired counts, each against the same count seven
   * days ago. Last week's figures come from the discounts' own dates, so
   * they need no snapshots; "active" uses each discount's current
   * Active/Inactive setting, since changes to it are not recorded.
   */
  async stats() {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - WEEK_MS);
    const existedWeekAgo = { createdAt: { $lte: weekAgo } };

    const count = (filter: QueryFilter<Discount>) =>
      this.discounts.countDocuments(filter).exec();

    const [total, totalLast, active, activeLast, expired, expiredLast] =
      await Promise.all([
        count({}),
        count(existedWeekAgo),
        count({ status: DiscountStatus.ACTIVE, endsAt: { $gte: now } }),
        count({
          ...existedWeekAgo,
          status: DiscountStatus.ACTIVE,
          endsAt: { $gte: weekAgo },
        }),
        count({ endsAt: { $lt: now } }),
        count({ ...existedWeekAgo, endsAt: { $lt: weekAgo } }),
      ]);

    return {
      total: metric(total, totalLast),
      active: metric(active, activeLast),
      expired: metric(expired, expiredLast),
    };
  }

  async getOne(id: string) {
    const discount = await this.findById(id);
    return this.toView(discount.toObject());
  }

  /**
   * The boards a discount covers: every board when it applies to all;
   * otherwise boards of a selected kind (mediaType + productType) and
   * boards linked to it through their own `discountId`.
   */
  async listBoards(id: string, query: { page: number; limit: number }) {
    const discount = await this.findById(id);

    const filter: QueryFilter<Billboard> = discount.appliesToAllBoards
      ? {}
      : {
          $or: [
            { discountId: discount._id },
            ...(discount.targets ?? []).map(({ mediaType, productType }) => ({
              mediaType,
              productType,
            })),
          ],
        };

    const { page, limit } = query;

    const [count, items] = await Promise.all([
      this.billboards.countDocuments(filter).exec(),
      this.billboards
        .find(filter)
        .select('productType mediaType locationAddress city state updatedAt')
        .sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
    ]);

    const totalPages = Math.ceil(count / limit);

    return {
      count,
      limit,
      totalPages,
      nextPage: page + 1 > totalPages ? null : page + 1,
      currentPage: page,
      foundItems: items.map((board) => ({
        _id: board._id.toString(),
        productType: board.productType,
        mediaType: board.mediaType,
        locationAddress: board.locationAddress,
        city: board.city,
        state: board.state,
        updatedAt: (board as { updatedAt?: Date }).updatedAt,
      })),
    };
  }

  /**
   * A copy with the same settings, named "<name> 2" (or the first free
   * number), since name + dates must be unique.
   */
  async duplicate(id: string) {
    const source = (await this.findById(id)).toObject();
    const base = source.name.replace(/\s+\d+$/, '').trim() || source.name;

    for (let n = 2; n < 1000; n += 1) {
      const suffix = ` ${n}`;
      const name = `${base.slice(0, 100 - suffix.length)}${suffix}`;

      const taken = await this.discounts
        .exists({ name, startsAt: source.startsAt, endsAt: source.endsAt })
        .collation(discountNameCollation)
        .exec();

      if (taken) continue;

      try {
        const created = await this.discounts.create({
          name,
          type: source.type,
          value: source.value,
          startsAt: source.startsAt,
          endsAt: source.endsAt,
          status: source.status,
          appliesToAllBoards: source.appliesToAllBoards ?? false,
          targets: source.targets ?? [],
        });

        return this.toView(created.toObject());
      } catch (error: unknown) {
        // Taken in the meantime by another request: try the next number.
        if (error instanceof mongo.MongoServerError && error.code === 11000) {
          continue;
        }
        throw error;
      }
    }

    throw new ConflictException('Could not find a free name for the copy.');
  }

  /** Deletes the discount and clears it from boards that point at it. */
  async remove(id: string) {
    const discount = await this.findById(id);

    await this.billboards
      .updateMany({ discountId: discount._id }, { $unset: { discountId: 1 } })
      .exec();
    await this.discounts.deleteOne({ _id: discount._id }).exec();

    return { id: discount._id.toString(), deleted: true };
  }

  /**
   * What each board costs right now. A discount applies while it is
   * ACTIVE and startsAt <= now <= endsAt, to every board, to boards of a
   * selected kind, or to boards linked through `discountId`. When several
   * apply, the cheapest price wins. The stored price is never changed, so
   * a board goes back to its normal price as soon as its discount ends.
   * Results are in the same order as `boards`.
   */
  async priceBoards(
    boards: PricedBoard[],
    now = new Date(),
  ): Promise<BoardPricing[]> {
    const active = boards.length
      ? await this.discounts
          .find({
            status: DiscountStatus.ACTIVE,
            startsAt: { $lte: now },
            endsAt: { $gte: now },
          })
          .lean<DiscountRecord[]>()
          .exec()
      : [];

    return boards.map((board) => {
      let best: BoardPricing = {
        price: board.price,
        discountedPrice: null,
        discount: null,
      };

      for (const discount of active) {
        if (!discountCovers(discount, board)) continue;

        const discounted = applyDiscount(board.price, discount);
        if (discounted === null) continue;

        if (
          best.discountedPrice === null ||
          discounted < best.discountedPrice
        ) {
          best = {
            price: board.price,
            discountedPrice: discounted,
            discount: {
              _id: discount._id.toString(),
              name: discount.name,
              type: discount.type,
              value: discount.value,
              endsAt: discount.endsAt,
            },
          };
        }
      }

      return best;
    });
  }

  async findById(id: string) {
    if (!isValidObjectId(id)) {
      throw new NotFoundException('Discount not found');
    }

    return this.discounts
      .findById(id)
      .orFail(new NotFoundException('Discount not found'))
      .exec();
  }

  /** The discount as the admin pages read it. */
  private toView(discount: DiscountRecord, now = new Date()) {
    return {
      _id: discount._id.toString(),
      name: discount.name,
      type: discount.type,
      value: discount.value,
      startsAt: discount.startsAt,
      endsAt: discount.endsAt,
      // Whole days covered, counting both the first and the last day.
      durationDays: Math.max(
        1,
        Math.ceil(
          (discount.endsAt.getTime() - discount.startsAt.getTime()) / DAY_MS,
        ),
      ),
      status: getDiscountDisplayStatus(discount, now),
      appliesToAllBoards: discount.appliesToAllBoards ?? false,
      targets: (discount.targets ?? []).map(({ mediaType, productType }) => ({
        mediaType,
        productType,
      })),
      createdAt: discount.createdAt,
      updatedAt: discount.updatedAt,
    };
  }

  private checkValues(values: Omit<Discount, 'createdAt' | 'updatedAt'>) {
    const name = values.name.trim();

    if (!name) {
      throw new BadRequestException('name must not be blank');
    }

    if (!(values.endsAt.getTime() > values.startsAt.getTime())) {
      throw new BadRequestException('endsAt must be after startsAt');
    }

    if (values.type === DiscountType.PERCENTAGE && values.value > 100) {
      throw new BadRequestException('Percentage discounts cannot exceed 100');
    }

    if (values.appliesToAllBoards && values.targets.length > 0) {
      throw new BadRequestException(
        'Send either appliesToAllBoards or targets, not both.',
      );
    }

    return { ...values, name, targets: normalizeTargets(values.targets) };
  }

  private async assertUnique(
    values: Pick<Discount, 'name' | 'startsAt' | 'endsAt'>,
    exceptId?: string,
  ) {
    const existing = await this.discounts
      .exists({
        name: values.name,
        startsAt: values.startsAt,
        endsAt: values.endsAt,
        ...(exceptId ? { _id: { $ne: exceptId } } : {}),
      })
      .collation(discountNameCollation)
      .exec();

    if (existing) {
      throw new ConflictException(duplicateDiscountMessage);
    }
  }

  private mapDuplicate(error: unknown) {
    return error instanceof mongo.MongoServerError && error.code === 11000
      ? new ConflictException(duplicateDiscountMessage)
      : error;
  }
}

/**
 * Each target must be a product of its media type in mediaAndProductsTypes
 * (the same list board create/edit checks). Duplicates are dropped.
 */
function normalizeTargets(
  targets: readonly DiscountTarget[],
): DiscountTarget[] {
  const products = mediaAndProductsTypes as Record<string, string[]>;
  const seen = new Set<string>();
  const result: DiscountTarget[] = [];

  for (const target of targets) {
    const mediaType = target.mediaType.trim();
    const productType = target.productType.trim();

    if (
      !Object.prototype.hasOwnProperty.call(products, mediaType) ||
      !products[mediaType].includes(productType)
    ) {
      throw new BadRequestException(
        `"${productType}" is not a ${mediaType} product. ` +
          'Use mediaAndProductsTypes from /billboards/assets.',
      );
    }

    const key = `${mediaType}\u0000${productType}`;

    if (!seen.has(key)) {
      seen.add(key);
      result.push({ mediaType, productType });
    }
  }

  return result;
}
