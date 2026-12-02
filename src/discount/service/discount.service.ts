import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, mongo } from 'mongoose';
import { CreateDiscountDto } from '../dto/create-discount.dto';
import { Discount, DiscountType } from '../schema/discount.schema';

const discountNameCollation = { locale: 'en', strength: 2 };
const duplicateDiscountMessage =
  'A discount with this name and date range already exists.';

@Injectable()
export class DiscountService implements OnModuleInit {
  private readonly logger = new Logger(DiscountService.name);

  constructor(
    @InjectModel(Discount.name)
    private readonly discounts: Model<Discount>,
  ) {}

  async onModuleInit(): Promise<void> {
    const collection = `${this.discounts.db.name}.${this.discounts.collection.name}`;

    this.logger.log(`Ensuring unique discount index on ${collection}`);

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
    this.logger.log('DiscountService.create reached');

    const name = dto.name.trim();
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    if (!(endsAt.getTime() > startsAt.getTime())) {
      throw new BadRequestException('endsAt must be after startsAt');
    }

    if (dto.type === DiscountType.PERCENTAGE && dto.value > 100) {
      throw new BadRequestException('Percentage discounts cannot exceed 100');
    }

    const existing = await this.discounts
      .exists({ name, startsAt, endsAt })
      .collation(discountNameCollation)
      .exec();

    this.logger.log(
      `Duplicate lookup for "${name}" (${startsAt.toISOString()} to ${endsAt.toISOString()}): ${
        existing ? existing._id.toString() : 'no match'
      }`,
    );

    if (existing) {
      throw new ConflictException(duplicateDiscountMessage);
    }

    try {
      return await this.discounts.create({
        name,
        type: dto.type,
        value: dto.value,
        startsAt,
        endsAt,
        status: dto.status,
      });
    } catch (error: unknown) {
      if (error instanceof mongo.MongoServerError && error.code === 11000) {
        throw new ConflictException(duplicateDiscountMessage);
      }

      throw error;
    }
  }

  list() {
    return this.discounts.find().sort({ createdAt: -1, _id: -1 }).lean().exec();
  }

  findById(id: string) {
    return this.discounts
      .findById(id)
      .orFail(new NotFoundException('Discount not found'))
      .exec();
  }
}
