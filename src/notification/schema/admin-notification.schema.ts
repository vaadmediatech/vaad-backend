import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';

/** Notifications are kept this long, then removed by MongoDB. */
export const ADMIN_NOTIFICATION_TTL_DAYS = 90;

/**
 * One admin notification (the bell and the Notification page), made when
 * a customer, a media partner or the system does something the team should
 * know about. Admins see the notifications of the sections their role can
 * open. One record serves every admin; readBy says who has read it.
 */
@Schema({ timestamps: true })
export class AdminNotification {
  @Prop({ type: String, enum: ActivityTypeEnum, required: true })
  type!: ActivityTypeEnum;

  /** The sidebar section it belongs to: who may see it. */
  @Prop({ type: String, enum: AdminSectionEnum, required: true })
  section!: AdminSectionEnum;

  /** e.g. "New booking order". */
  @Prop({ type: String, required: true })
  title!: string;

  /** e.g. "Acme Advertising - ORD-1042". */
  @Prop({ type: String, required: true })
  message!: string;

  /** e.g. the customer's name. */
  @Prop({ type: String })
  subMessage?: string;

  @Prop({ type: String, enum: ActivityEntityEnum, required: true })
  entityType!: ActivityEntityEnum;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  entityId!: Types.ObjectId;

  /** Admins who have read it. */
  @Prop({ type: [SchemaTypes.ObjectId], default: [] })
  readBy!: Types.ObjectId[];

  createdAt!: Date;
  updatedAt!: Date;
}

export const AdminNotificationSchema =
  SchemaFactory.createForClass(AdminNotification);
AdminNotificationSchema.index({ section: 1, createdAt: -1 });
AdminNotificationSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: ADMIN_NOTIFICATION_TTL_DAYS * 24 * 60 * 60 },
);
