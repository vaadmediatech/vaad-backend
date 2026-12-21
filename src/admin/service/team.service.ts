import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Queue } from 'bullmq';
import { Model, QueryFilter, Types } from 'mongoose';
import { AuthService, base64Encode } from '@app/util';
import { CacheService } from '@app/util/cache/service/cache.services';
import { EnvTypeEnum } from '@app/util/env/env.enum';
import { OtpTypeEnum } from '@app/util/otp/dto/otp.dto';
import { OtpService } from '@app/util/otp/services/otp.service';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { customerNudgeTemplate } from 'src/notification/templates/account-emails';
import { UserStatusEnum } from 'src/users/dto/user.dto';
import {
  DeactivateTeamMemberDto,
  InviteTeamMemberDto,
  SettingsPageDto,
  TeamMemberListDto,
  UpdateTeamMemberDto,
} from '../dto/settings.dto';
import {
  INVALID_INVITE_LINK,
  INVITE_AUDIENCE,
  INVITE_MINUTES,
  SUPER_ADMIN_ROLE_ID,
  SUPER_ADMIN_ROLE_NAME,
  TEAM_DEACTIVATION_REASON_LABELS,
  TeamDeactivationReasonEnum,
  TeamMemberStatusEnum,
} from '../enum/admin-access.enum';
import { Admin, isSuperAdmin } from '../schema/admin.schema';
import { Actor, FULL_ACCESS, RoleService } from './role.service';

type AdminRow = Admin & { _id: Types.ObjectId };

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const splitFullName = (fullName?: string | null): [string, string] => {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean);
  return [parts[0] ?? '', parts.slice(1).join(' ')];
};

/** First and last name, from the new fields or the older fullName. */
export const namesOf = (admin: Admin): [string, string] =>
  admin.firstName || admin.lastName
    ? [admin.firstName ?? '', admin.lastName ?? '']
    : splitFullName(admin.fullName);

export const statusOf = (admin: Admin) =>
  admin.status === UserStatusEnum.ACTIVE
    ? TeamMemberStatusEnum.ACTIVE
    : admin.status === UserStatusEnum.AWAITING_EMAIL_VERIFICATION
      ? TeamMemberStatusEnum.PENDING
      : TeamMemberStatusEnum.DEACTIVATED;

const STATUS_FILTERS: Record<TeamMemberStatusEnum, UserStatusEnum> = {
  [TeamMemberStatusEnum.ACTIVE]: UserStatusEnum.ACTIVE,
  [TeamMemberStatusEnum.PENDING]: UserStatusEnum.AWAITING_EMAIL_VERIFICATION,
  [TeamMemberStatusEnum.DEACTIVATED]: UserStatusEnum.DEACTIVATED,
};

const SUPER_ADMIN_FILTER = {
  $or: [{ superAdmin: true }, { superAdmin: { $exists: false }, role: null }],
};

@Injectable()
export class TeamService {
  private readonly logger = new Logger(TeamService.name);
  private readonly adminBaseUrl: string;
  private readonly showCodes: boolean;

  constructor(
    @InjectModel(Admin.name) private readonly admins: Model<Admin>,
    private readonly roleService: RoleService,
    private readonly activityService: ActivityService,
    private readonly otpService: OtpService,
    private readonly authService: AuthService,
    private readonly cacheService: CacheService,
    configService: ConfigService,
    @InjectQueue('EMAIL_QUEUE') private readonly emailQueue: Queue,
  ) {
    this.adminBaseUrl = configService.getOrThrow('FRONTEND_ADMIN_BASEURL');
    // Outside production, invite responses also carry the link, for testing.
    this.showCodes =
      configService.get<string>('NODE_ENV') !== EnvTypeEnum.Production;
  }

  /** Cards: members who joined, those active, invitations not accepted. */
  async stats() {
    const live = { deletedAt: null };
    const [total, active, pending] = await Promise.all([
      this.admins
        .countDocuments({
          ...live,
          status: { $ne: UserStatusEnum.AWAITING_EMAIL_VERIFICATION },
        })
        .exec(),
      this.admins
        .countDocuments({ ...live, status: UserStatusEnum.ACTIVE })
        .exec(),
      this.admins
        .countDocuments({
          ...live,
          status: UserStatusEnum.AWAITING_EMAIL_VERIFICATION,
        })
        .exec(),
    ]);
    return {
      totalTeamMembers: total,
      activeMembers: active,
      pendingInvitations: pending,
    };
  }

  /** All Team Members: newest first, paged. */
  async list(dto: TeamMemberListDto) {
    const { page = 1, limit = 10 } = dto;
    const and: QueryFilter<Admin>[] = [{ deletedAt: null }];
    if (dto.status) and.push({ status: STATUS_FILTERS[dto.status] });
    if (dto.roleId === SUPER_ADMIN_ROLE_ID) {
      and.push(SUPER_ADMIN_FILTER);
    } else if (dto.roleId) {
      if (!Types.ObjectId.isValid(dto.roleId)) {
        throw new BadRequestException('Select a valid role');
      }
      and.push({ role: new Types.ObjectId(dto.roleId) });
    }
    const search = dto.search?.trim();
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      and.push({
        $or: [
          { fullName: pattern },
          { firstName: pattern },
          { lastName: pattern },
          { email: pattern },
        ],
      });
    }
    const match = { $and: and } as QueryFilter<Admin>;
    const [rows, count] = await Promise.all([
      this.admins
        .find(match)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<AdminRow[]>()
        .exec(),
      this.admins.countDocuments(match).exec(),
    ]);
    const roles = await this.roleService.roleNames(rows.map((row) => row.role));
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: rows.map((row) => {
        const [firstName, lastName] = namesOf(row);
        return {
          memberId: row._id,
          name: [firstName, lastName].filter(Boolean).join(' ') || null,
          email: row.email,
          role: this.roleOf(row, roles),
          status: statusOf(row),
        };
      }),
    };
  }

  /** Invite Team Member > Add & Send Invitation. */
  async invite(dto: InviteTeamMemberDto, actor: Actor) {
    const email = dto.email.trim().toLowerCase();
    const picked = await this.roleService.resolve(dto.roleId, actor);
    const existing = await this.admins.findOne({ email }).exec();
    if (existing && !existing.deletedAt) {
      throw new ConflictException(
        'A team member with this email already exists',
      );
    }

    const now = new Date();
    const fields = {
      email,
      firstName: dto.firstName,
      lastName: dto.lastName,
      fullName: `${dto.firstName} ${dto.lastName}`,
      status: UserStatusEnum.AWAITING_EMAIL_VERIFICATION,
      superAdmin: picked.superAdmin,
      role: picked.role,
      invitedBy: actor.id,
      invitedAt: now,
      deletedAt: null,
    };
    let member: AdminRow;
    try {
      if (existing) {
        // A deleted member invited again starts afresh on the same record.
        member = (await this.admins
          .findOneAndUpdate(
            { _id: existing._id, deletedAt: { $ne: null } },
            {
              $set: fields,
              $unset: {
                deactivation: 1,
                joinedAt: 1,
                lastActiveAt: 1,
                phoneNumber: 1,
                bio: 1,
                avatarUrl: 1,
              },
            },
            { returnDocument: 'after' },
          )
          .lean<AdminRow>()
          .exec()) as AdminRow;
        if (!member) {
          throw new ConflictException(
            'A team member with this email already exists',
          );
        }
      } else {
        const created = await this.admins.create(fields);
        member = created.toObject() as unknown as AdminRow;
      }
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ConflictException(
          'A team member with this email already exists',
        );
      }
      throw error;
    }

    const sent = await this.sendInvitation(member, picked.name, actor);
    await this.record(ActivityTypeEnum.TEAM_MEMBER_INVITED, member, {
      description: `Invitation sent to ${member.email}`,
      subDescription: `${picked.name} - by ${actor.name}`,
      status: TeamMemberStatusEnum.PENDING,
    });
    return {
      member: await this.view(member),
      invitationSentTo: member.email,
      expiresAt: sent.expiresAt,
      ...(this.showCodes ? { token: sent.token, link: sent.link } : {}),
    };
  }

  /** A new link for an invitation not accepted yet; the old one stops working. */
  async resendInvitation(id: string, actor: Actor) {
    const member = await this.find(id);
    if (member.status !== UserStatusEnum.AWAITING_EMAIL_VERIFICATION) {
      throw new BadRequestException('This team member has already joined');
    }
    await this.assertCanManage(actor, member);
    const roles = await this.roleService.roleNames([member.role]);
    const sent = await this.sendInvitation(
      member,
      this.roleOf(member, roles)?.name ?? 'Team member',
      actor,
    );
    await this.admins
      .updateOne({ _id: member._id }, { $set: { invitedAt: new Date() } })
      .exec();
    return {
      memberId: member._id,
      invitationSentTo: member.email,
      expiresAt: sent.expiresAt,
      ...(this.showCodes ? { token: sent.token, link: sent.link } : {}),
    };
  }

  /** Team member details: Team member Information and the header. */
  async get(id: string) {
    return this.view(await this.find(id));
  }

  async activity(id: string, page: SettingsPageDto) {
    const member = await this.find(id);
    return this.activityService.listForAdmin(
      member._id,
      page.page ?? 1,
      page.limit ?? 10,
    );
  }

  /** Edit details: first name, last name and role (email is fixed). */
  async update(id: string, dto: UpdateTeamMemberDto, actor: Actor) {
    const member = await this.find(id);
    await this.assertCanManage(actor, member, { allowSelf: true });
    const set: Partial<Admin> = {};
    const changed: string[] = [];
    if (dto.firstName !== undefined && dto.firstName !== member.firstName) {
      set.firstName = dto.firstName;
      changed.push('first name');
    }
    if (dto.lastName !== undefined && dto.lastName !== member.lastName) {
      set.lastName = dto.lastName;
      changed.push('last name');
    }
    let roleName: string | undefined;
    if (dto.roleId !== undefined) {
      const current = isSuperAdmin(member)
        ? SUPER_ADMIN_ROLE_ID
        : String(member.role ?? '');
      if (dto.roleId !== current) {
        if (actor.id.equals(member._id)) {
          throw new ForbiddenException('You cannot change your own role');
        }
        const picked = await this.roleService.resolve(dto.roleId, actor);
        set.superAdmin = picked.superAdmin;
        set.role = picked.role;
        roleName = picked.name;
        changed.push(`role to ${picked.name}`);
      }
    }
    if (!changed.length) return this.view(member);

    const [first, last] = namesOf(member);
    set.fullName = `${set.firstName ?? first} ${set.lastName ?? last}`.trim();
    if (set.firstName === undefined && !member.firstName) set.firstName = first;
    if (set.lastName === undefined && !member.lastName) set.lastName = last;
    const updated = await this.admins
      .findOneAndUpdate(
        { _id: member._id, deletedAt: null },
        { $set: set },
        { returnDocument: 'after' },
      )
      .lean<AdminRow>()
      .exec();
    if (!updated) throw new NotFoundException('Team member not found');
    await this.record(ActivityTypeEnum.TEAM_MEMBER_UPDATED, updated, {
      description: `${updated.fullName}: changed ${changed.join(', ')}`,
      subDescription: `By ${actor.name}`,
      ...(roleName ? { status: roleName } : {}),
    });
    return this.view(updated);
  }

  deactivationReasons() {
    return Object.values(TeamDeactivationReasonEnum).map((value) => ({
      value,
      label: TEAM_DEACTIVATION_REASON_LABELS[value],
      needsNote: value === TeamDeactivationReasonEnum.CUSTOM,
    }));
  }

  /** Deactivate Account: they are logged out and cannot log in. */
  async deactivate(id: string, dto: DeactivateTeamMemberDto, actor: Actor) {
    const member = await this.find(id);
    if (actor.id.equals(member._id)) {
      throw new BadRequestException('You cannot deactivate your own account');
    }
    await this.assertCanManage(actor, member);
    if (member.status !== UserStatusEnum.ACTIVE) {
      throw new BadRequestException(
        member.status === UserStatusEnum.DEACTIVATED
          ? 'This team member is already deactivated'
          : 'This team member has not joined yet. Delete the invitation instead',
      );
    }
    const note =
      dto.reason === TeamDeactivationReasonEnum.CUSTOM
        ? dto.note?.trim()
        : dto.note?.trim() || undefined;
    const updated = await this.admins
      .findOneAndUpdate(
        { _id: member._id, deletedAt: null, status: UserStatusEnum.ACTIVE },
        {
          $set: {
            status: UserStatusEnum.DEACTIVATED,
            deactivation: {
              reason: dto.reason,
              ...(note ? { note } : {}),
              at: new Date(),
              by: actor.id,
            },
          },
        },
        { returnDocument: 'after' },
      )
      .lean<AdminRow>()
      .exec();
    if (!updated) {
      throw new BadRequestException(
        'This team member was just changed by someone else. Reload and try again',
      );
    }
    await this.endSessions(updated._id);
    const label = TEAM_DEACTIVATION_REASON_LABELS[dto.reason];
    await this.record(ActivityTypeEnum.TEAM_MEMBER_DEACTIVATED, updated, {
      description: `${updated.fullName} - ${note && dto.reason === TeamDeactivationReasonEnum.CUSTOM ? note : label}`,
      subDescription: `By ${actor.name}`,
      status: TeamMemberStatusEnum.DEACTIVATED,
    });
    return this.view(updated);
  }

  /** Activate Account: they can log in again. */
  async activate(id: string, actor: Actor) {
    const member = await this.find(id);
    await this.assertCanManage(actor, member);
    const updated = await this.admins
      .findOneAndUpdate(
        {
          _id: member._id,
          deletedAt: null,
          status: UserStatusEnum.DEACTIVATED,
        },
        {
          $set: { status: UserStatusEnum.ACTIVE },
          $unset: { deactivation: 1 },
        },
        { returnDocument: 'after' },
      )
      .lean<AdminRow>()
      .exec();
    if (!updated) {
      throw new BadRequestException('This team member is not deactivated');
    }
    await this.record(ActivityTypeEnum.TEAM_MEMBER_REACTIVATED, updated, {
      description: updated.fullName,
      subDescription: `By ${actor.name}`,
      status: TeamMemberStatusEnum.ACTIVE,
    });
    return this.view(updated);
  }

  /**
   * Delete Account: they lose access at once and leave the team pages. Their
   * Activity Log lines stay in the Activity History. Deleting a pending
   * member cancels the invitation.
   */
  async remove(id: string, actor: Actor) {
    const member = await this.find(id);
    if (actor.id.equals(member._id)) {
      throw new BadRequestException('You cannot delete your own account');
    }
    await this.assertCanManage(actor, member);
    const deleted = await this.admins
      .findOneAndUpdate(
        { _id: member._id, deletedAt: null },
        { $set: { deletedAt: new Date() } },
        { returnDocument: 'after' },
      )
      .lean<AdminRow>()
      .exec();
    if (!deleted) throw new NotFoundException('Team member not found');
    await Promise.all([
      this.endSessions(deleted._id),
      this.otpService
        .consumeOtp({ email: deleted.email, type: OtpTypeEnum.ADMIN_INVITE })
        .catch(() => false),
    ]);
    await this.record(ActivityTypeEnum.TEAM_MEMBER_DELETED, deleted, {
      description: `${deleted.fullName} (${deleted.email})`,
      subDescription: `By ${actor.name}`,
    });
    return { memberId: deleted._id, email: deleted.email, deleted: true };
  }

  /** The accept page: who the invitation is for. */
  async invitation(token: string) {
    const { member, record } = await this.findInvitation(token);
    const roles = await this.roleService.roleNames([member.role]);
    const [firstName, lastName] = namesOf(member);
    return {
      email: member.email,
      firstName,
      lastName,
      role: this.roleOf(member, roles),
      expiresAt: record.expirationDate ?? null,
    };
  }

  /**
   * Accept the invitation: sets their password and makes them active.
   * The link works once. Returns the member, to log them in.
   */
  async accept(token: string, password: string) {
    const { member, record } = await this.findInvitation(token);
    if (!(await this.otpService.consumeLookupToken(record._id))) {
      throw new UnauthorizedException(INVALID_INVITE_LINK);
    }
    await this.authService.changePassword(member._id.toString(), password);
    const joined = await this.admins
      .findOneAndUpdate(
        {
          _id: member._id,
          deletedAt: null,
          status: UserStatusEnum.AWAITING_EMAIL_VERIFICATION,
        },
        {
          $set: {
            status: UserStatusEnum.ACTIVE,
            joinedAt: new Date(),
            lastActiveAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!joined) throw new UnauthorizedException(INVALID_INVITE_LINK);
    await this.record(ActivityTypeEnum.TEAM_MEMBER_JOINED, joined, {
      description: `${joined.fullName} (${joined.email})`,
      status: TeamMemberStatusEnum.ACTIVE,
    });
    return joined;
  }

  private async findInvitation(token: string) {
    const record = await this.otpService.findLookupToken({
      token,
      type: OtpTypeEnum.ADMIN_INVITE,
      audience: INVITE_AUDIENCE,
    });
    if (!record) throw new UnauthorizedException(INVALID_INVITE_LINK);
    const member = await this.admins
      .findOne({
        email: record.email,
        deletedAt: null,
        status: UserStatusEnum.AWAITING_EMAIL_VERIFICATION,
      })
      .lean<AdminRow>()
      .exec();
    if (!member) throw new UnauthorizedException(INVALID_INVITE_LINK);
    return { member, record };
  }

  private async sendInvitation(
    member: AdminRow,
    roleName: string,
    actor: Actor,
  ) {
    const token = await this.otpService.issueLookupToken(
      {
        email: member.email,
        type: OtpTypeEnum.ADMIN_INVITE,
        audience: INVITE_AUDIENCE,
      },
      INVITE_MINUTES,
    );
    const link = `${this.adminBaseUrl}/auth/accept-invite?data=${base64Encode(
      JSON.stringify({ token }),
    )}`;
    const [firstName] = namesOf(member);
    await this.emailQueue
      .add('send-email', {
        email: member.email,
        subject: 'You have been invited to the VAAD admin dashboard',
        template: customerNudgeTemplate({
          name: firstName,
          title: 'Join the VAAD admin team',
          intro: `${actor.name} invited you to the VAAD admin dashboard as ${roleName}. Accept the invitation to set your password and sign in.`,
          link,
          label: 'Accept invitation',
          footnote:
            'This link works for 7 days. If you were not expecting this invitation, you can ignore this email.',
        }),
      })
      .catch((error: unknown) =>
        this.logger.error(`Could not queue the invitation: ${String(error)}`),
      );
    return {
      token,
      link,
      expiresAt: new Date(Date.now() + INVITE_MINUTES * 60000),
    };
  }

  /**
   * Who may change whom: Super Admins anyone; other members only people
   * whose access is within their own, and never a Super Admin.
   */
  private async assertCanManage(
    actor: Actor,
    member: AdminRow,
    { allowSelf = false } = {},
  ) {
    if (actor.id.equals(member._id)) {
      if (allowSelf) return;
      throw new BadRequestException('You cannot change your own account here');
    }
    if (actor.superAdmin) return;
    if (isSuperAdmin(member)) {
      throw new ForbiddenException(
        'Only a Super Admin can change a Super Admin',
      );
    }
    const roles = await this.roleService.roleNames([member.role]);
    const permissions = roles.get(String(member.role))?.permissions;
    if (!this.roleService.covers(actor, permissions)) {
      throw new ForbiddenException(
        'You cannot change a team member with more access than you',
      );
    }
  }

  private async view(member: AdminRow) {
    const roles = await this.roleService.roleNames([member.role]);
    const [firstName, lastName] = namesOf(member);
    const role = this.roleOf(member, roles);
    const name = [firstName, lastName].filter(Boolean).join(' ') || null;
    const permissions = isSuperAdmin(member)
      ? FULL_ACCESS
      : (roles.get(String(member.role))?.permissions ?? []);
    return {
      memberId: member._id,
      name,
      firstName,
      lastName,
      initials:
        `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase() || null,
      email: member.email,
      role,
      permissions: this.roleService.permissionList(permissions),
      status: statusOf(member),
      dateAdded: member.invitedAt ?? member.createdAt ?? null,
      joinedAt: member.joinedAt ?? null,
      lastActive: member.lastActiveAt ?? null,
      deactivation: member.deactivation
        ? {
            reason: member.deactivation.reason,
            label: TEAM_DEACTIVATION_REASON_LABELS[member.deactivation.reason],
            note: member.deactivation.note ?? null,
            at: member.deactivation.at,
          }
        : null,
    };
  }

  private roleOf(
    member: AdminRow,
    roles: Map<string, { name: string }>,
  ): { roleId: string; name: string } | null {
    if (isSuperAdmin(member)) {
      return { roleId: SUPER_ADMIN_ROLE_ID, name: SUPER_ADMIN_ROLE_NAME };
    }
    const role = member.role ? roles.get(String(member.role)) : undefined;
    return role ? { roleId: String(member.role), name: role.name } : null;
  }

  private async find(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Team member not found');
    }
    const member = await this.admins
      .findOne({ _id: id, deletedAt: null })
      .lean<AdminRow>()
      .exec();
    if (!member) throw new NotFoundException('Team member not found');
    return member;
  }

  private async endSessions(id: Types.ObjectId) {
    await this.cacheService
      .delete(id.toString())
      .catch((error: unknown) =>
        this.logger.error(`Could not end sessions: ${String(error)}`),
      );
  }

  private record(
    type: ActivityTypeEnum,
    member: AdminRow,
    text: { description: string; subDescription?: string; status?: string },
  ) {
    return this.activityService.record({
      type,
      ...text,
      entityType: ActivityEntityEnum.ADMIN,
      entityId: member._id,
    });
  }
}
