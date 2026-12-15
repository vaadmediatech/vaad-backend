import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export enum DiscountType {
  PERCENTAGE = 'PERCENTAGE',
  FIXED = 'FIXED',
}

/** What an admin can set. */
export enum DiscountStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

/**
 * What the admin table shows: the stored status, unless the discount's end
 * date has passed, which makes it EXPIRED whatever was stored.
 */
export enum DiscountDisplayStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  EXPIRED = 'EXPIRED',
}

/** A board kind the discount covers: one product of one media type. */
@Schema({ _id: false })
export class DiscountTarget {
  @Prop({ type: String, required: true })
  mediaType!: string;

  @Prop({ type: String, required: true })
  productType!: string;
}

export const DiscountTargetSchema =
  SchemaFactory.createForClass(DiscountTarget);

@Schema({ timestamps: true })
export class Discount {
  @Prop({ type: String, required: true, trim: true, maxlength: 100 })
  name!: string;

  @Prop({ type: String, enum: DiscountType, required: true })
  type!: DiscountType;

  @Prop({ type: Number, required: true })
  value!: number;

  @Prop({ type: Date, required: true })
  startsAt!: Date;

  @Prop({ type: Date, required: true })
  endsAt!: Date;

  @Prop({ type: String, enum: DiscountStatus, required: true })
  status!: DiscountStatus;

  /** True when the discount covers every board; `targets` is then empty. */
  @Prop({ type: Boolean, default: false })
  appliesToAllBoards!: boolean;

  /**
   * The board kinds selected under "Select Boards". Empty for a discount
   * made from a board's own form, which applies through the board's
   * `discountId` instead.
   */
  @Prop({ type: [DiscountTargetSchema], default: [] })
  targets!: DiscountTarget[];

  createdAt?: Date;
  updatedAt?: Date;
}

export const DiscountSchema = SchemaFactory.createForClass(Discount);
