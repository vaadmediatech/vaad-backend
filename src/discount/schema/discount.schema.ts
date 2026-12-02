import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export enum DiscountType {
  PERCENTAGE = 'PERCENTAGE',
  FIXED = 'FIXED',
}

export enum DiscountStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
}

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
}

export const DiscountSchema = SchemaFactory.createForClass(Discount);
