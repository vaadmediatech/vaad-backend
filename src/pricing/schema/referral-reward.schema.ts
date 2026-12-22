import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  AmountTypeEnum,
  ReferralBaseEnum,
  ReferralRewardStatusEnum,
  ReferralTriggerEnum,
} from '../enum/pricing.enum';

/**
 * What a referrer earned when a customer they referred paid for an order.
 * One per order at most. The rule used is kept, so changing the settings
 * later doesn't change rewards already earned.
 */
@Schema({ timestamps: true })
export class ReferralReward {
  /** The customer who shared their referral code. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  referrer!: Types.ObjectId;

  /** The customer who signed up with it and paid. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  referredUser!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Order', required: true })
  order!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Transaction' })
  transaction?: Types.ObjectId;

  /** Naira the reward was worked out on. */
  @Prop({ required: true })
  base!: number;

  /** Naira earned. */
  @Prop({ required: true })
  amount!: number;

  @Prop({ type: String, enum: AmountTypeEnum, required: true })
  rewardType!: AmountTypeEnum;

  @Prop({ required: true })
  rewardValue!: number;

  @Prop({ type: String, enum: ReferralBaseEnum, required: true })
  calculatedOn!: ReferralBaseEnum;

  @Prop({ type: String, enum: ReferralTriggerEnum, required: true })
  earnedOn!: ReferralTriggerEnum;

  @Prop({
    type: String,
    enum: ReferralRewardStatusEnum,
    default: ReferralRewardStatusEnum.EARNED,
  })
  status!: ReferralRewardStatusEnum;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ReferralRewardSchema =
  SchemaFactory.createForClass(ReferralReward);
ReferralRewardSchema.index({ order: 1 }, { unique: true });
ReferralRewardSchema.index({ referrer: 1, createdAt: -1 });
