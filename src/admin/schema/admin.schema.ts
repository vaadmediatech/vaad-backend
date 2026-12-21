import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { UserStatusEnum } from 'src/users/dto/user.dto';
import { TeamDeactivationReasonEnum } from '../enum/admin-access.enum';

@Schema({ _id: false })
export class AdminDeactivation {
  @Prop({ type: String, enum: TeamDeactivationReasonEnum, required: true })
  reason!: TeamDeactivationReasonEnum;

  @Prop()
  note?: string;

  @Prop({ required: true })
  at!: Date;

  @Prop({ type: SchemaTypes.ObjectId })
  by?: Types.ObjectId;
}

export const AdminDeactivationSchema =
  SchemaFactory.createForClass(AdminDeactivation);

@Schema({ timestamps: true })
export class Admin {
  /** firstName and lastName joined; kept for older code and emails. */
  @Prop()
  fullName: string;

  @Prop({ trim: true })
  firstName?: string;

  @Prop({ trim: true })
  lastName?: string;

  @Prop({
    required: true,
    unique: true,
    index: true,
    lowercase: true,
    trim: true,
  })
  email: string;

  /** AWAITING_EMAIL_VERIFICATION is an invitation not accepted yet. */
  @Prop({
    type: String,
    enum: UserStatusEnum,
    default: UserStatusEnum.AWAITING_EMAIL_VERIFICATION,
  })
  status: UserStatusEnum;

  /**
   * true: every section. false: only what `role` allows. Not set (admins
   * from before roles existed): Super Admin unless a role is set.
   */
  @Prop()
  superAdmin?: boolean;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'AdminRole', index: true })
  role?: Types.ObjectId | null;

  @Prop({ trim: true })
  phoneNumber?: string;

  @Prop({ trim: true })
  bio?: string;

  /** The stored (unsigned) photo link. */
  @Prop()
  avatarUrl?: string;

  @Prop({ type: SchemaTypes.ObjectId })
  invitedBy?: Types.ObjectId;

  @Prop()
  invitedAt?: Date;

  @Prop()
  joinedAt?: Date;

  @Prop()
  lastActiveAt?: Date;

  @Prop({ type: AdminDeactivationSchema })
  deactivation?: AdminDeactivation | null;

  @Prop({ type: Date, default: null })
  deletedAt: Date | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const AdminSchema = SchemaFactory.createForClass(Admin);

/** Super Admin: set explicitly, or an older admin with no role. */
export const isSuperAdmin = (
  admin: Pick<Admin, 'superAdmin' | 'role'> | null | undefined,
) => !!admin && (admin.superAdmin ?? !admin.role);
