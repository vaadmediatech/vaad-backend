import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { ActivityEntityEnum } from 'src/activity/enum/activity.enum';
import {
  UserNotificationActionEnum,
  UserNotificationCategoryEnum,
  UserNotificationTypeEnum,
} from '../enum/user-notification.enum';

/** Customer notifications are kept this long, then removed by MongoDB. */
export const USER_NOTIFICATION_TTL_DAYS = 180;

/**
 * One customer notification: the bell, Notification & Updates, and (for
 * events, not reminders) the dashboard's Recent Activity.
 */
@Schema({ timestamps: true })
export class UserNotification {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  user!: Types.ObjectId;

  @Prop({ type: String, enum: UserNotificationTypeEnum, required: true })
  type!: UserNotificationTypeEnum;

  @Prop({ type: String, enum: UserNotificationCategoryEnum, required: true })
  category!: UserNotificationCategoryEnum;

  /** e.g. "Payment successful". */
  @Prop({ type: String, required: true })
  title!: string;

  /** e.g. "Your payment of ₦450,000 for VAAD-BK-0082 was successful." */
  @Prop({ type: String, required: true })
  message!: string;

  @Prop({ type: String, enum: UserNotificationActionEnum })
  action?: UserNotificationActionEnum;

  @Prop({ type: String, enum: ActivityEntityEnum })
  entityType?: ActivityEntityEnum;

  @Prop({ type: SchemaTypes.ObjectId })
  entityId?: Types.ObjectId;

  /** Reminders are left out of Recent Activity. */
  @Prop({ type: Boolean, default: false })
  reminder!: boolean;

  @Prop()
  readAt?: Date;

  /** Reminders are sent once: one record per key. */
  @Prop({ type: String })
  dedupeKey?: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const UserNotificationSchema =
  SchemaFactory.createForClass(UserNotification);
UserNotificationSchema.index({ user: 1, createdAt: -1 });
UserNotificationSchema.index(
  { dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } },
);
UserNotificationSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: USER_NOTIFICATION_TTL_DAYS * 24 * 60 * 60 },
);
