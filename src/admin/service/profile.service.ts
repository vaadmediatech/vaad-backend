import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuthService } from '@app/util';
import { REUSED_PASSWORD } from 'src/auth/service/password-reset.service';
import { FileService } from 'src/file/service/file.service';
import { ChangeAdminPasswordDto, UpdateProfileDto } from '../dto/settings.dto';
import { Admin } from '../schema/admin.schema';
import { RoleService } from './role.service';
import { namesOf, statusOf } from './team.service';

type AdminRow = Admin & { _id: Types.ObjectId };

/** A short code for the User ID field, from the account id. */
export const userCodeOf = (id: Types.ObjectId) => {
  const hex = id.toHexString().slice(-6).toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4)}`;
};

/** Settings > Admin Profile, for the signed-in admin. */
@Injectable()
export class ProfileService {
  constructor(
    @InjectModel(Admin.name) private readonly admins: Model<Admin>,
    private readonly roleService: RoleService,
    private readonly fileService: FileService,
    private readonly authService: AuthService,
  ) {}

  async get(adminId: string) {
    const admin = await this.find(adminId);
    const actor = await this.roleService.actor(adminId);
    const roles = await this.roleService.roleNames([admin.role]);
    const [firstName, lastName] = namesOf(admin);
    const [avatar] = admin.avatarUrl
      ? await this.fileService.toReadableUrls([admin.avatarUrl])
      : [null];
    return {
      adminId: admin._id,
      userId: userCodeOf(admin._id),
      firstName,
      lastName,
      email: admin.email,
      phoneNumber: admin.phoneNumber ?? null,
      bio: admin.bio ?? null,
      avatarUrl: admin.avatarUrl ?? null,
      avatar,
      superAdmin: actor.superAdmin,
      role: actor.superAdmin
        ? { roleId: 'super-admin', name: 'Super Admin' }
        : admin.role && roles.get(String(admin.role))
          ? {
              roleId: String(admin.role),
              name: roles.get(String(admin.role))!.name,
            }
          : null,
      permissions: [...actor.permissions].map(([section, access]) => ({
        section,
        access,
      })),
      status: statusOf(admin),
      lastActive: admin.lastActiveAt ?? null,
    };
  }

  /** Personal Information > Save changes. Email cannot be changed here. */
  async update(adminId: string, dto: UpdateProfileDto) {
    const admin = await this.find(adminId);
    const set: Partial<Admin> = {};
    const unset: Record<string, 1> = {};
    const [first, last] = namesOf(admin);
    const firstName = dto.firstName ?? first;
    const lastName = dto.lastName ?? last;
    if (dto.firstName !== undefined || dto.lastName !== undefined) {
      set.firstName = firstName;
      set.lastName = lastName;
      set.fullName = `${firstName} ${lastName}`.trim();
    }
    for (const key of ['phoneNumber', 'bio'] as const) {
      const value = dto[key];
      if (value === undefined) continue;
      if (value === null || !value.trim()) unset[key] = 1;
      else set[key] = value.trim();
    }
    if (dto.avatarUrl !== undefined) {
      if (dto.avatarUrl === null) unset.avatarUrl = 1;
      else {
        [set.avatarUrl] = this.fileService.toStoredUrls(
          [dto.avatarUrl],
          admin.avatarUrl ? [admin.avatarUrl] : [],
        );
      }
    }
    await this.admins
      .updateOne(
        { _id: admin._id },
        {
          ...(Object.keys(set).length ? { $set: set } : {}),
          ...(Object.keys(unset).length ? { $unset: unset } : {}),
        },
      )
      .exec();
    return this.get(adminId);
  }

  /** Password & Security > Save. */
  async changePassword(adminId: string, dto: ChangeAdminPasswordDto) {
    const admin = await this.find(adminId);
    const id = admin._id.toString();
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException(
        'New password and confirm password do not match',
      );
    }
    if (!(await this.authService.isCurrentPassword(id, dto.oldPassword))) {
      throw new BadRequestException('Your old password is not correct');
    }
    if (dto.newPassword === dto.oldPassword) {
      throw new BadRequestException(REUSED_PASSWORD);
    }
    await this.authService.changePassword(id, dto.newPassword);
    return { success: true };
  }

  private async find(adminId: string) {
    const admin = Types.ObjectId.isValid(adminId)
      ? await this.admins
          .findOne({ _id: adminId, deletedAt: null })
          .lean<AdminRow>()
          .exec()
      : null;
    if (!admin) throw new NotFoundException('Admin not found');
    return admin;
  }
}
