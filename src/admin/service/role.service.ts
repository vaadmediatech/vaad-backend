import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ActivityService } from 'src/activity/service/activity.service';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import {
  CreateRoleDto,
  RolePermissionDto,
  UpdateRoleDto,
} from '../dto/settings.dto';
import {
  AccessLevelEnum,
  ADMIN_SECTIONS,
  AdminSectionEnum,
  SUPER_ADMIN_ROLE_ID,
  SUPER_ADMIN_ROLE_NAME,
} from '../enum/admin-access.enum';
import { AdminRole, RolePermission } from '../schema/admin-role.schema';
import { Admin, isSuperAdmin } from '../schema/admin.schema';

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type RoleRow = AdminRole & { _id: Types.ObjectId };
type Permissions = Map<AdminSectionEnum, AccessLevelEnum>;

const ALL_SECTIONS = Object.values(AdminSectionEnum);
const LEVEL = { [AccessLevelEnum.VIEW]: 1, [AccessLevelEnum.MANAGE]: 2 };

/** Every section with MANAGE: what a Super Admin has. */
export const FULL_ACCESS: RolePermission[] = ALL_SECTIONS.map((section) => ({
  section,
  access: AccessLevelEnum.MANAGE,
}));

/** The admin doing something, with what they may do. */
export type Actor = {
  id: Types.ObjectId;
  superAdmin: boolean;
  role: Types.ObjectId | null;
  permissions: Permissions;
  name: string;
};

/** A role picked in a dropdown, ready to save on an admin. */
export type ResolvedRole = {
  superAdmin: boolean;
  role: Types.ObjectId | null;
  name: string;
  permissions: RolePermission[];
};

@Injectable()
export class RoleService {
  constructor(
    @InjectModel(AdminRole.name) private readonly roles: Model<AdminRole>,
    @InjectModel(Admin.name) private readonly admins: Model<Admin>,
    private readonly activityService: ActivityService,
  ) {}

  /** The Add role form: sections and access levels to pick from. */
  sections() {
    return {
      sections: ALL_SECTIONS.map((value) => ({
        value,
        ...ADMIN_SECTIONS[value],
      })),
      accessLevels: [
        { value: AccessLevelEnum.VIEW, label: 'View only' },
        { value: AccessLevelEnum.MANAGE, label: 'View and manage' },
      ],
    };
  }

  /**
   * Super Admin first (built in), then custom roles A to Z, each with how
   * many team members have it. count is the custom roles only: 0 is the
   * "No roles added yet" empty state.
   */
  async list(search?: string) {
    const term = search?.trim();
    const filter = term ? { name: new RegExp(escapeRegex(term), 'i') } : {};
    const [rows, counts, superAdmins] = await Promise.all([
      this.roles
        .find(filter)
        .collation({ locale: 'en', strength: 2 })
        .sort({ name: 1 })
        .lean<RoleRow[]>()
        .exec(),
      this.memberCounts(),
      this.superAdminCount(),
    ]);
    const showSuper =
      !term || SUPER_ADMIN_ROLE_NAME.toLowerCase().includes(term.toLowerCase());
    return {
      count: rows.length,
      roles: [
        ...(showSuper ? [this.superAdminRole(superAdmins)] : []),
        ...rows.map((row) => this.view(row, counts.get(String(row._id)) ?? 0)),
      ],
    };
  }

  async get(id: string) {
    if (id === SUPER_ADMIN_ROLE_ID) {
      return this.superAdminRole(await this.superAdminCount());
    }
    const row = await this.find(id);
    const counts = await this.memberCounts(row._id);
    return this.view(row, counts.get(String(row._id)) ?? 0);
  }

  async create(dto: CreateRoleDto, actor: Actor) {
    const permissions = this.cleanPermissions(dto.permissions);
    this.assertCanGrant(actor, permissions);
    const name = this.cleanName(dto.name);
    try {
      const [created] = await this.roles.create([
        {
          name,
          nameKey: name.toLowerCase(),
          description: dto.description || undefined,
          permissions,
          createdBy: actor.id,
        },
      ]);
      await this.record(ActivityTypeEnum.ROLE_CREATED, created, actor);
      return this.view(created.toObject() as RoleRow, 0);
    } catch (error) {
      throw this.duplicate(error);
    }
  }

  async update(id: string, dto: UpdateRoleDto, actor: Actor) {
    if (id === SUPER_ADMIN_ROLE_ID) {
      throw new BadRequestException('Super Admin cannot be changed');
    }
    const row = await this.find(id);
    this.assertCanChangeRole(actor, row);
    const set: Partial<AdminRole> = {};
    if (dto.name !== undefined) {
      set.name = this.cleanName(dto.name);
      set.nameKey = set.name.toLowerCase();
    }
    if (dto.description !== undefined) set.description = dto.description;
    if (dto.permissions) {
      set.permissions = this.cleanPermissions(dto.permissions);
      this.assertCanGrant(actor, set.permissions);
    }
    let updated: RoleRow | null;
    try {
      updated = await this.roles
        .findByIdAndUpdate(row._id, { $set: set }, { returnDocument: 'after' })
        .lean<RoleRow>()
        .exec();
    } catch (error) {
      throw this.duplicate(error);
    }
    if (!updated) throw new NotFoundException('Role not found');
    await this.record(ActivityTypeEnum.ROLE_UPDATED, updated, actor);
    const counts = await this.memberCounts(updated._id);
    return this.view(updated, counts.get(String(updated._id)) ?? 0);
  }

  /** Refused while team members still have the role. */
  async remove(id: string, actor: Actor) {
    if (id === SUPER_ADMIN_ROLE_ID) {
      throw new BadRequestException('Super Admin cannot be deleted');
    }
    const row = await this.find(id);
    this.assertCanChangeRole(actor, row);
    const members = await this.admins
      .countDocuments({ role: row._id, deletedAt: null })
      .exec();
    if (members > 0) {
      throw new ConflictException(
        'Team members still have this role. Give them another role first',
      );
    }
    await this.roles.deleteOne({ _id: row._id }).exec();
    await this.record(ActivityTypeEnum.ROLE_DELETED, row, actor);
    return { roleId: row._id, name: row.name, deleted: true };
  }

  /** What an admin may do: everything for Super Admins, else their role. */
  async actor(adminId: string): Promise<Actor> {
    const admin = await this.admins
      .findById(adminId)
      .select('superAdmin role fullName firstName lastName email')
      .lean<Admin & { _id: Types.ObjectId }>()
      .exec();
    if (!admin) throw new ForbiddenException('Admin access required');
    const superAdmin = isSuperAdmin(admin);
    const role =
      !superAdmin && admin.role
        ? await this.roles.findById(admin.role).lean<RoleRow>().exec()
        : null;
    return {
      id: admin._id,
      superAdmin,
      role: superAdmin ? null : (admin.role ?? null),
      permissions: this.toMap(superAdmin ? FULL_ACCESS : role?.permissions),
      name:
        [admin.firstName, admin.lastName].filter(Boolean).join(' ') ||
        admin.fullName ||
        admin.email,
    };
  }

  /**
   * The role picked for a team member. Only Super Admins may give Super
   * Admin; others may only give roles within their own access.
   */
  async resolve(roleId: string, actor: Actor): Promise<ResolvedRole> {
    if (roleId === SUPER_ADMIN_ROLE_ID) {
      if (!actor.superAdmin) {
        throw new ForbiddenException('Only a Super Admin can add Super Admins');
      }
      return {
        superAdmin: true,
        role: null,
        name: SUPER_ADMIN_ROLE_NAME,
        permissions: FULL_ACCESS,
      };
    }
    if (!Types.ObjectId.isValid(roleId)) {
      throw new BadRequestException('Select a valid role');
    }
    const row = await this.roles.findById(roleId).lean<RoleRow>().exec();
    if (!row) throw new BadRequestException('Select a valid role');
    this.assertCanGrant(actor, row.permissions);
    return {
      superAdmin: false,
      role: row._id,
      name: row.name,
      permissions: row.permissions,
    };
  }

  /** A member's role as shown in tables: { roleId, name }. */
  async roleNames(ids: (Types.ObjectId | null | undefined)[]) {
    const wanted = [...new Set(ids.filter(Boolean).map(String))];
    const rows = wanted.length
      ? await this.roles
          .find({ _id: { $in: wanted } })
          .select('name permissions')
          .lean<RoleRow[]>()
          .exec()
      : [];
    return new Map(rows.map((row) => [String(row._id), row]));
  }

  /** True when `actor` has at least this access everywhere. */
  covers(actor: Actor, permissions: RolePermission[] | undefined) {
    if (actor.superAdmin) return true;
    return (permissions ?? []).every((permission) => {
      const own = actor.permissions.get(permission.section);
      return !!own && LEVEL[own] >= LEVEL[permission.access];
    });
  }

  permissionList(permissions: RolePermission[] | undefined) {
    return (permissions ?? []).map((permission) => ({
      section: permission.section,
      label: ADMIN_SECTIONS[permission.section]?.label ?? permission.section,
      access: permission.access,
    }));
  }

  private assertCanGrant(actor: Actor, permissions: RolePermission[]) {
    if (!this.covers(actor, permissions)) {
      throw new ForbiddenException(
        'You can only give access that your own role has',
      );
    }
  }

  /** Members cannot change their own role, or a role stronger than theirs. */
  private assertCanChangeRole(actor: Actor, row: RoleRow) {
    if (actor.superAdmin) return;
    if (actor.role && String(actor.role) === String(row._id)) {
      throw new ForbiddenException('You cannot change your own role');
    }
    this.assertCanGrant(actor, row.permissions);
  }

  private cleanPermissions(list: RolePermissionDto[]): RolePermission[] {
    const seen = new Set<AdminSectionEnum>();
    for (const permission of list) {
      if (seen.has(permission.section)) {
        throw new BadRequestException('Each section can only be listed once');
      }
      seen.add(permission.section);
    }
    return list.map(({ section, access }) => ({ section, access }));
  }

  private cleanName(name: string) {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (clean.toLowerCase() === SUPER_ADMIN_ROLE_NAME.toLowerCase()) {
      throw new ConflictException('A role with this name already exists');
    }
    return clean;
  }

  private duplicate(error: unknown) {
    return (error as { code?: number }).code === 11000
      ? new ConflictException('A role with this name already exists')
      : error;
  }

  private async find(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Role not found');
    }
    const row = await this.roles.findById(id).lean<RoleRow>().exec();
    if (!row) throw new NotFoundException('Role not found');
    return row;
  }

  private async memberCounts(roleId?: Types.ObjectId) {
    const rows = await this.admins
      .aggregate<{ _id: Types.ObjectId; count: number }>([
        {
          $match: {
            deletedAt: null,
            role: roleId ? roleId : { $ne: null },
          },
        },
        { $group: { _id: '$role', count: { $sum: 1 } } },
      ])
      .exec();
    return new Map(rows.map((row) => [String(row._id), row.count]));
  }

  private superAdminCount() {
    return this.admins
      .countDocuments({
        deletedAt: null,
        $or: [
          { superAdmin: true },
          { superAdmin: { $exists: false }, role: null },
        ],
      })
      .exec();
  }

  private superAdminRole(memberCount: number) {
    return {
      roleId: SUPER_ADMIN_ROLE_ID,
      name: SUPER_ADMIN_ROLE_NAME,
      description: 'Every section, and managing Super Admins',
      builtIn: true,
      permissions: this.permissionList(FULL_ACCESS),
      memberCount,
      createdAt: null,
      updatedAt: null,
    };
  }

  private view(row: RoleRow, memberCount: number) {
    return {
      roleId: row._id,
      name: row.name,
      description: row.description ?? null,
      builtIn: false,
      permissions: this.permissionList(row.permissions),
      memberCount,
      createdAt: row.createdAt ?? null,
      updatedAt: row.updatedAt ?? null,
    };
  }

  private toMap(permissions: RolePermission[] | undefined): Permissions {
    return new Map(
      (permissions ?? []).map((permission) => [
        permission.section,
        permission.access,
      ]),
    );
  }

  private record(
    type: ActivityTypeEnum,
    row: { _id: Types.ObjectId; name: string },
    actor: Actor,
  ) {
    return this.activityService.record({
      type,
      description: row.name,
      subDescription: `By ${actor.name}`,
      entityType: ActivityEntityEnum.ADMIN_ROLE,
      entityId: row._id,
    });
  }
}
