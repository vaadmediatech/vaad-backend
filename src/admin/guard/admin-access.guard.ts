import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectModel } from '@nestjs/mongoose';
import type { Request, Response } from 'express';
import { Model, Types } from 'mongoose';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import { UserStatusEnum } from 'src/users/dto/user.dto';
import { ADMIN_SECTION_KEY, adminContext, ANY_ADMIN } from '../admin-context';
import {
  AccessLevelEnum,
  ADMIN_SECTIONS,
  AdminSectionEnum,
} from '../enum/admin-access.enum';
import { AdminRole } from '../schema/admin-role.schema';
import { Admin, isSuperAdmin } from '../schema/admin.schema';

/** Last active is saved at most this often. */
const ACTIVE_EVERY_MS = 5 * 60 * 1000;

type AdminRow = Pick<
  Admin,
  'status' | 'deletedAt' | 'superAdmin' | 'role' | 'lastActiveAt'
> & { _id: Types.ObjectId };

/**
 * Runs on every request with an admin token (customer and partner tokens
 * pass straight through):
 * - a deleted, deactivated or not-yet-joined admin is refused at once,
 *   not only when their token runs out;
 * - Super Admins may use every route;
 * - other team members need their role's VIEW on the route's section for
 *   GET and HEAD, and MANAGE for anything else. A route without a section
 *   is refused for them, so a new admin route is closed until it is given
 *   one;
 * - the admin is remembered for the Activity History and last active.
 */
@Injectable()
export class AdminAccessGuard implements CanActivate {
  private readonly logger = new Logger(AdminAccessGuard.name);

  constructor(
    private readonly reflector: Reflector,
    @InjectModel(Admin.name) private readonly admins: Model<Admin>,
    @InjectModel(AdminRole.name) private readonly roles: Model<AdminRole>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const http = context.switchToHttp();
    const token = http.getResponse<Response>().locals?.tokenData as
      | TokenDto
      | undefined;
    if (token?.data?.role !== RolesEnum.ADMIN) return true;

    const admin = Types.ObjectId.isValid(token.identifier)
      ? await this.admins
          .findById(token.identifier)
          .select('status deletedAt superAdmin role lastActiveAt')
          .lean<AdminRow>()
          .exec()
      : null;
    if (!admin || admin.deletedAt) {
      throw new UnauthorizedException('Invalid token');
    }
    if (admin.status !== UserStatusEnum.ACTIVE) {
      throw new ForbiddenException('This account has been deactivated');
    }
    const store = adminContext.getStore();
    if (store) store.adminId = admin._id.toString();
    this.touch(admin);

    if (isSuperAdmin(admin)) return true;
    const section = this.reflector.getAllAndOverride<
      AdminSectionEnum | typeof ANY_ADMIN | undefined
    >(ADMIN_SECTION_KEY, [context.getHandler(), context.getClass()]);
    if (section === ANY_ADMIN) return true;
    if (!section) {
      throw new ForbiddenException('Your role does not give access to this');
    }

    const role = admin.role
      ? await this.roles.findById(admin.role).lean<AdminRole>().exec()
      : null;
    const access = role?.permissions?.find(
      (permission) => permission.section === section,
    )?.access;
    const label = ADMIN_SECTIONS[section].label;
    if (!access) {
      throw new ForbiddenException(
        `Your role does not give access to ${label}`,
      );
    }
    const method = http.getRequest<Request>().method;
    const reading = method === 'GET' || method === 'HEAD';
    if (!reading && access !== AccessLevelEnum.MANAGE) {
      throw new ForbiddenException(`Your role can only view ${label}`);
    }
    return true;
  }

  /** Saves last active (not more than every 5 minutes). Never throws. */
  private touch(admin: AdminRow) {
    const now = new Date();
    if (
      admin.lastActiveAt &&
      now.getTime() - new Date(admin.lastActiveAt).getTime() < ACTIVE_EVERY_MS
    ) {
      return;
    }
    this.admins
      .updateOne(
        { _id: admin._id },
        { $set: { lastActiveAt: now } },
        { timestamps: false },
      )
      .exec()
      .catch((error: unknown) =>
        this.logger.warn(`Could not save last active: ${String(error)}`),
      );
  }
}
