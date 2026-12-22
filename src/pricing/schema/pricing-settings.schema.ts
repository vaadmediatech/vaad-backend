import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  AmountTypeEnum,
  CommissionBaseEnum,
  CommissionScopeEnum,
  FeePayerEnum,
  ReferralBaseEnum,
  ReferralTriggerEnum,
} from '../enum/pricing.enum';

@Schema({ _id: false })
export class CheckoutFeeSetting {
  @Prop({ required: true })
  enabled!: boolean;

  @Prop({ type: String, enum: AmountTypeEnum, required: true })
  feeType!: AmountTypeEnum;

  @Prop({ required: true, min: 0 })
  feeValue!: number;

  @Prop({ type: String, enum: FeePayerEnum, required: true })
  paidBy!: FeePayerEnum;

  @Prop({ type: Number, default: null })
  maxFee!: number | null;

  @Prop()
  updatedAt?: Date;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Admin' })
  updatedBy?: Types.ObjectId;
}

@Schema({ _id: false })
export class BookingCommissionSetting {
  @Prop({ type: String, enum: AmountTypeEnum, required: true })
  commissionType!: AmountTypeEnum;

  @Prop({ required: true, min: 0 })
  rate!: number;

  @Prop({ type: String, enum: CommissionBaseEnum, required: true })
  calculatedOn!: CommissionBaseEnum;

  @Prop({ type: String, enum: CommissionScopeEnum, required: true })
  appliesTo!: CommissionScopeEnum;

  @Prop({ type: [SchemaTypes.ObjectId], ref: 'MediaPartner', default: [] })
  mediaPartnerIds!: Types.ObjectId[];

  @Prop()
  updatedAt?: Date;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Admin' })
  updatedBy?: Types.ObjectId;
}

@Schema({ _id: false })
export class ReferralRewardSetting {
  @Prop({ required: true })
  enabled!: boolean;

  @Prop({ type: String, enum: AmountTypeEnum, required: true })
  rewardType!: AmountTypeEnum;

  @Prop({ required: true, min: 0 })
  rewardValue!: number;

  @Prop({ type: String, enum: ReferralBaseEnum, required: true })
  calculatedOn!: ReferralBaseEnum;

  @Prop({ type: String, enum: ReferralTriggerEnum, required: true })
  earnedOn!: ReferralTriggerEnum;

  @Prop()
  updatedAt?: Date;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Admin' })
  updatedBy?: Types.ObjectId;
}

/**
 * Payment & Checkout Fees and Commission Configuration: one document
 * (key "default"). A part never saved is missing; the defaults in
 * pricing.ts apply to it.
 */
@Schema({ timestamps: true, collection: 'pricingsettings' })
export class PricingSettings {
  @Prop({ required: true, unique: true, default: 'default' })
  key!: string;

  @Prop({ type: SchemaFactory.createForClass(CheckoutFeeSetting) })
  checkoutFee?: CheckoutFeeSetting;

  @Prop({ type: SchemaFactory.createForClass(BookingCommissionSetting) })
  bookingCommission?: BookingCommissionSetting;

  @Prop({ type: SchemaFactory.createForClass(ReferralRewardSetting) })
  referralReward?: ReferralRewardSetting;
}

export const PricingSettingsSchema =
  SchemaFactory.createForClass(PricingSettings);
