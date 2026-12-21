import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import {
  ActivityCategoryEnum,
  ActivityEntityEnum,
  ActivityTypeEnum,
} from '../enum/activity.enum';

/**
 * One line of the admin Activity History. Text and status are copied in
 * when it happens, so the history keeps showing what was true then.
 */
@Schema({ timestamps: true })
export class Activity {
  @Prop({ type: String, enum: ActivityTypeEnum, required: true })
  type!: ActivityTypeEnum;

  /** Set from type; stored so the tabs can filter with an index. */
  @Prop({ type: String, enum: ActivityCategoryEnum, required: true })
  category!: ActivityCategoryEnum;

  /** The Description column's first line, e.g. "Acme Advertising - ORD-…". */
  @Prop({ type: String, required: true })
  description!: string;

  /** Its second line: a customer's name, a board's city and state, … */
  @Prop({ type: String })
  subDescription?: string;

  /** The thing's status at the time, e.g. PENDING, LIVE, Approved. */
  @Prop({ type: String })
  status?: string;

  @Prop({ type: String, enum: ActivityEntityEnum, required: true })
  entityType!: ActivityEntityEnum;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  entityId!: Types.ObjectId;

  /** Who it concerns or who did it, when known. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User' })
  actor?: Types.ObjectId;

  /** The team member whose request it happened in, if any. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Admin' })
  admin?: Types.ObjectId;
}

export const ActivitySchema = SchemaFactory.createForClass(Activity);
ActivitySchema.index({ createdAt: -1, _id: -1 });
ActivitySchema.index({ category: 1, createdAt: -1 });
ActivitySchema.index({ admin: 1, createdAt: -1 });
ActivitySchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
