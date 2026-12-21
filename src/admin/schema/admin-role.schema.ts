import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';
import { AccessLevelEnum, AdminSectionEnum } from '../enum/admin-access.enum';

@Schema({ _id: false })
export class RolePermission {
  @Prop({ type: String, enum: AdminSectionEnum, required: true })
  section!: AdminSectionEnum;

  @Prop({ type: String, enum: AccessLevelEnum, required: true })
  access!: AccessLevelEnum;
}

export const RolePermissionSchema =
  SchemaFactory.createForClass(RolePermission);

/** A custom role (Marketing, Operations, ...) on Roles & Permissions. */
@Schema({ timestamps: true })
export class AdminRole {
  @Prop({ required: true, trim: true })
  name!: string;

  /** The name in lower case: names are unique whatever their case. */
  @Prop({ required: true, unique: true })
  nameKey!: string;

  @Prop({ trim: true })
  description?: string;

  @Prop({ type: [RolePermissionSchema], default: [] })
  permissions!: RolePermission[];

  @Prop({ type: SchemaTypes.ObjectId })
  createdBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const AdminRoleSchema = SchemaFactory.createForClass(AdminRole);
