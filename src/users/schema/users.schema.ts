import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { UserStatusEnum } from '../dto/user.dto';

/** Who deactivated or deleted a customer, when and why. */
@Schema({ _id: false })
export class CustomerAction {
  @Prop({ type: String })
  reason?: string;

  @Prop({ type: String })
  note?: string;

  @Prop({ type: Date, required: true })
  at!: Date;

  @Prop({ type: SchemaTypes.ObjectId })
  by?: Types.ObjectId;

  @Prop({ type: String })
  previousStatus?: string;
}
const CustomerActionSchema = SchemaFactory.createForClass(CustomerAction);

@Schema({ timestamps: true })
export class User {
  @Prop()
  fullName: string;

  @Prop({
    required: true,
    unique: true,
    index: true,
    lowercase: true,
    trim: true,
  })
  email: string;

  @Prop({ required: true })
  phoneNumber: string;

  @Prop({
    type: String,
    enum: UserStatusEnum,
    default: UserStatusEnum.AWAITING_EMAIL_VERIFICATION,
  })
  status: UserStatusEnum;

  @Prop({ default: null })
  deletedAt: Date;

  /** When the email was verified (missing for older accounts). */
  @Prop({ type: Date })
  verifiedAt?: Date;

  /** Set while an admin has the account deactivated. */
  @Prop({ type: CustomerActionSchema })
  deactivation?: CustomerAction;

  /** When an admin last activated the account again. */
  @Prop({ type: Date })
  reactivatedAt?: Date;

  @Prop({ type: CustomerActionSchema })
  deletion?: CustomerAction;

  /** The last Nudge Customer: reason, the admin's message (note), when, who. */
  @Prop({ type: CustomerActionSchema })
  lastNudge?: CustomerAction;

  @Prop({ type: Number, default: 0 })
  nudgeCount?: number;

  createdAt?: Date;
  updatedAt?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
