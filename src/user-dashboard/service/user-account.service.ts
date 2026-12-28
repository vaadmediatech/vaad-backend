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
import { User } from 'src/users/schema/users.schema';
import {
  ChangeMyPasswordDto,
  UpdateMyProfileDto,
} from '../dto/user-account.dto';

type UserRow = User & { _id: Types.ObjectId };

/** "John Doe" -> ["John", "Doe"] (customers keep one fullName). */
export const splitFullName = (fullName?: string | null): [string, string] => {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  return [parts[0] ?? '', parts.slice(1).join(' ')];
};

export const WRONG_OLD_PASSWORD = 'Your old password is not correct';
export const PASSWORDS_DO_NOT_MATCH =
  'New password and confirm password do not match';

/** The customer's Settings page: Personal Information and Password & Security. */
@Injectable()
export class UserAccountService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly fileService: FileService,
    private readonly authService: AuthService,
  ) {}

  async get(userId: string) {
    const user = await this.find(userId);
    const [firstName, lastName] = splitFullName(user.fullName);
    const [avatar] = user.avatarUrl
      ? await this.fileService.toReadableUrls([user.avatarUrl])
      : [null];
    return {
      userId: user._id,
      firstName,
      lastName,
      fullName: user.fullName ?? null,
      email: user.email,
      phoneNumber: user.phoneNumber ?? null,
      avatarUrl: user.avatarUrl ?? null,
      avatar,
      status: user.status,
      referralCode: user.referralCode ?? null,
      createdAt: user.createdAt ?? null,
    };
  }

  /** Personal Information > Save changes. Email cannot be changed here. */
  async update(userId: string, dto: UpdateMyProfileDto) {
    const user = await this.find(userId);
    const set: Partial<User> = {};
    const unset: Record<string, 1> = {};

    if (dto.firstName !== undefined || dto.lastName !== undefined) {
      const [first, last] = splitFullName(user.fullName);
      set.fullName = `${dto.firstName ?? first} ${dto.lastName ?? last}`.trim();
    }
    if (dto.phoneNumber !== undefined) set.phoneNumber = dto.phoneNumber;
    if (dto.avatarUrl !== undefined) {
      if (dto.avatarUrl === null) unset.avatarUrl = 1;
      else {
        [set.avatarUrl] = this.fileService.toStoredUrls(
          [dto.avatarUrl],
          user.avatarUrl ? [user.avatarUrl] : [],
        );
      }
    }

    if (Object.keys(set).length || Object.keys(unset).length) {
      await this.users
        .updateOne(
          { _id: user._id },
          {
            ...(Object.keys(set).length ? { $set: set } : {}),
            ...(Object.keys(unset).length ? { $unset: unset } : {}),
          },
        )
        .exec();
    }
    return this.get(userId);
  }

  /** Password & Security > Save. The current session stays signed in. */
  async changePassword(userId: string, dto: ChangeMyPasswordDto) {
    const user = await this.find(userId);
    const id = user._id.toString();
    if (dto.newPassword !== dto.confirmPassword) {
      throw new BadRequestException(PASSWORDS_DO_NOT_MATCH);
    }
    if (!(await this.authService.isCurrentPassword(id, dto.oldPassword))) {
      throw new BadRequestException(WRONG_OLD_PASSWORD);
    }
    if (dto.newPassword === dto.oldPassword) {
      throw new BadRequestException(REUSED_PASSWORD);
    }
    await this.authService.changePassword(id, dto.newPassword);
    return { success: true };
  }

  private async find(userId: string) {
    const user = Types.ObjectId.isValid(userId)
      ? await this.users
          .findOne({ _id: userId, deletedAt: null })
          .lean<UserRow>()
          .exec()
      : null;
    if (!user) throw new NotFoundException('Customer not found');
    return user;
  }
}
