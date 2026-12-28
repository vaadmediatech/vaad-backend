import { randomDigits } from '@app/util/general/function/random.function';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { Billboard } from 'src/billboard/schema/billboard.schema';
import { MediaPartner } from 'src/media-partner/schema/media-partner.schema';
import {
  BookingCancellationReasonEnum,
  CancelledByEnum,
  DeploymentStatusEnum,
  OrderStatusEnum,
} from '../enum/order.enum';
import {
  AmountTypeEnum,
  CommissionBaseEnum,
} from 'src/pricing/enum/pricing.enum';

/** One move to a deployment stage: the tracker's date for that stage. */
@Schema({ _id: false })
export class DeploymentStageEntry {
  @Prop({ type: String, enum: DeploymentStatusEnum, required: true })
  status: DeploymentStatusEnum;

  @Prop({ required: true })
  at: Date;
}

export const DeploymentStageEntrySchema =
  SchemaFactory.createForClass(DeploymentStageEntry);

/** The commission settings a booking was charged with. */
@Schema({ _id: false })
export class BookingCommissionRule {
  @Prop({ type: String, enum: AmountTypeEnum, required: true })
  commissionType: AmountTypeEnum;

  @Prop({ required: true })
  rate: number;

  @Prop({ type: String, enum: CommissionBaseEnum, required: true })
  calculatedOn: CommissionBaseEnum;

  /** false: the board's partner was not among the selected partners. */
  @Prop({ required: true })
  applied: boolean;
}

export const BookingCommissionSchema = SchemaFactory.createForClass(
  BookingCommissionRule,
);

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

  /**
   * Every stage change, oldest first, added by the hooks below whenever
   * deploymentStatus is set. Bookings deployed before this was kept have
   * none: their tracker dates are null.
   */
  @Prop({ type: [DeploymentStageEntrySchema], default: [] })
  deploymentHistory?: DeploymentStageEntry[];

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

  /** The board's normal price per month when booked, before discounts. */
  @Prop()
  listPricePerMonth?: number;

  /**
   * The platform's booking commission, worked out when the booking was
   * placed with the Commission Configuration of that time (kept, so later
   * changes don't alter it). Missing on bookings from before commissions.
   */
  @Prop({ type: BookingCommissionSchema })
  commissionRule?: BookingCommissionRule;

  /** What the commission was worked out on, in naira. */
  @Prop()
  commissionBase?: number;

  /** The platform's commission, in naira. */
  @Prop()
  commission?: number;

  /** What the media partner keeps: amount minus commission. */
  @Prop()
  partnerEarning?: number;

  /**
   * The customer had booked this board before (not counting cancelled
   * bookings): the admin table's Renewed Campaigns tab.
   */
  @Prop({ type: Boolean, default: false })
  renewal?: boolean;

  /** Set by Cancel Booking (PATCH /orders/admins/bookings/{id}/cancel). */
  @Prop({ type: String, enum: BookingCancellationReasonEnum })
  cancellationReason?: BookingCancellationReasonEnum;

  @Prop({ type: String, trim: true })
  cancellationNote?: string;

  @Prop()
  cancelledAt?: Date;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Admin' })
  cancelledBy?: Types.ObjectId;

  /** The campaign this one renews (My Bookings > Renew Campaign). */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Booking' })
  renewedFrom?: Types.ObjectId;

  /** ADMIN (Cancel Booking) or CUSTOMER (My Bookings > Cancel Booking). */
  @Prop({ type: String, enum: CancelledByEnum })
  cancelledByRole?: CancelledByEnum;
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
  // The tracker's date for the stage just set.
  if (this.deploymentStatus && this.isModified('deploymentStatus')) {
    this.deploymentHistory ??= [];
    this.deploymentHistory.push({
      status: this.deploymentStatus,
      at: new Date(),
    });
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

/**
 * Adds the stage an update sets to deploymentHistory, with the time, so the
 * tracker can show when each stage was reached. Run after
 * startDeploymentOnConfirm, which may add the stage.
 */
export function recordDeploymentStage(
  update: Record<string, any> | null | undefined,
  now = new Date(),
) {
  if (update == null || Array.isArray(update)) {
    return;
  }

  const set = (update.$set ?? {}) as Record<string, unknown>;
  const deploymentStatus = set.deploymentStatus ?? update.deploymentStatus;
  const push = (update.$push ?? {}) as Record<string, unknown>;

  if (deploymentStatus == null || push.deploymentHistory !== undefined) {
    return;
  }
  update.$push = {
    ...push,
    deploymentHistory: { status: deploymentStatus, at: now },
  };
}

BookingSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate'], function () {
  const update = this.getUpdate() as Record<string, any> | null;
  startDeploymentOnConfirm(update);
  recordDeploymentStage(update);
});
