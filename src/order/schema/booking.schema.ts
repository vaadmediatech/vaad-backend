import { randomDigits } from '@app/util/general/function/random.function';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes } from 'mongoose';
import { Billboard } from 'src/billboard/schema/billboard.schema';
import { MediaPartner } from 'src/media-partner/schema/media-partner.schema';
import { DeploymentStatusEnum, OrderStatusEnum } from '../enum/order.enum';

@Schema({ timestamps: true })
export class Booking {
  @Prop({
    type: String,
    enum: OrderStatusEnum,
    default: OrderStatusEnum.PENDING,
  })
  status: OrderStatusEnum;

  /** Unset until the booking is confirmed; then tracks putting the ad up. */
  @Prop({ type: String, enum: DeploymentStatusEnum })
  deploymentStatus?: DeploymentStatusEnum;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Billboard' })
  billboard: Billboard | string;

  @Prop({ default: () => randomDigits(14, 'ORD-') })
  reference: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Order' })
  order: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User' })
  user: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'MediaPartner' })
  mediaPartner: MediaPartner;

  @Prop()
  startDate: Date;

  @Prop()
  durationInMonths: number;

  /** startDate + durationInMonths: the campaign's last day. */
  @Prop()
  endDate?: Date;

  /** What one month cost when booked, after any discount. */
  @Prop()
  pricePerMonth?: number;

  /** pricePerMonth × durationInMonths. */
  @Prop()
  amount?: number;

  /**
   * The customer had booked this board before (not counting cancelled
   * bookings): the admin table's Renewed Campaigns tab.
   */
  @Prop({ type: Boolean, default: false })
  renewal?: boolean;
}

export const BookingSchema = SchemaFactory.createForClass(Booking);
BookingSchema.index({ createdAt: 1 });

/*
 * A booking enters the deployment pipeline the moment it is confirmed,
 * whichever code confirms it. 'validate' runs for save() and insertMany().
 */
BookingSchema.pre('validate', function () {
  if (
    this.status === OrderStatusEnum.CONFIRMED &&
    this.deploymentStatus == null
  ) {
    this.deploymentStatus = DeploymentStatusEnum.AWAITING_DEPLOYMENT;
  }
});

/**
 * The same for query updates: adds AWAITING_DEPLOYMENT to an update that
 * sets status to CONFIRMED without naming a deploymentStatus. Mongo cannot
 * set a field only when it is missing in a plain update, so such an update
 * resets the stage: only confirm bookings that are not already confirmed.
 */
export function startDeploymentOnConfirm(
  update: Record<string, any> | null | undefined,
) {
  if (update == null || Array.isArray(update)) {
    return;
  }

  const set = (update.$set ?? {}) as Record<string, unknown>;
  const status = set.status ?? update.status;
  const deploymentStatus = set.deploymentStatus ?? update.deploymentStatus;

  if (status === OrderStatusEnum.CONFIRMED && deploymentStatus == null) {
    update.$set = {
      ...set,
      deploymentStatus: DeploymentStatusEnum.AWAITING_DEPLOYMENT,
    };
  }
}

BookingSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate'], function () {
  startDeploymentOnConfirm(this.getUpdate() as Record<string, any> | null);
});
