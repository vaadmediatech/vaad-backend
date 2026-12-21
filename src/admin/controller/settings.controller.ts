import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAdminAuth,
  ApiBadRequest,
  ApiConflict,
  ApiCreated,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { AdminSection, AnyAdmin } from '../admin-context';
import {
  activityLogExample,
  deactivatedMemberExample,
  deactivationReasonsExample,
  emptyActivityLogExample,
  emptyRoleListExample,
  inviteExample,
  memberExample,
  profileExample,
  roleExample,
  roleListExample,
  roleSectionsExample,
  teamListExample,
  teamStatsExample,
} from '../docs/settings.examples';
import {
  ChangeAdminPasswordDto,
  CreateRoleDto,
  DeactivateTeamMemberDto,
  InviteTeamMemberDto,
  RoleSearchDto,
  SettingsPageDto,
  TeamMemberListDto,
  UpdateProfileDto,
  UpdateRoleDto,
  UpdateTeamMemberDto,
} from '../dto/settings.dto';
import { AdminSectionEnum } from '../enum/admin-access.enum';
import { ProfileService } from '../service/profile.service';
import { RoleService } from '../service/role.service';
import { TeamService } from '../service/team.service';

const strictBody = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const ACCESS_NOTE =
  "Needs Settings access on the team member's role (VIEW to read, MANAGE to change); Super Admins always have it.";
const MEMBER_ID_PARAM = {
  name: 'id',
  description: 'memberId from the team table',
  example: memberExample.memberId,
};
const ROLE_ID_PARAM = {
  name: 'id',
  description: 'roleId from GET /settings/roles',
  example: roleExample.roleId,
};

function requireAdmin(token: TokenDto) {
  if (token?.data?.role !== RolesEnum.ADMIN) {
    throw new ForbiddenException('Admin access required');
  }
}

@ApiTags('Settings: Admin Profile')
@ApiAdminAuth()
@AnyAdmin()
@Controller('settings/profile')
export class SettingsProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Get()
  @ApiOperation({
    summary: 'Admin Profile: my details',
    description:
      'The signed-in admin. avatar is a signed link to show (1 hour); avatarUrl is the stored link. userId is the short code for the User ID field. role and permissions say what this admin may open: use permissions to show or hide sidebar sections (Super Admins have every section with MANAGE). Any admin, whatever their role.',
  })
  @ApiOk('My profile', profileExample)
  get(@Token() token: TokenDto) {
    requireAdmin(token);
    return this.profileService.get(token.identifier);
  }

  @Patch()
  @ApiOperation({
    summary: 'Personal Information > Save changes',
    description:
      'Send only what changed: firstName, lastName, phoneNumber, bio, avatarUrl (fileUrl from POST /files/uploads; null removes it). Email and role cannot be changed here. Unknown fields are rejected. Returns the profile.',
  })
  @ApiOk('The updated profile', profileExample)
  @ApiBadRequest(
    'Enter a valid phone number',
    'Enter your first name',
    'property email should not exist',
  )
  update(@Token() token: TokenDto, @Body(strictBody) dto: UpdateProfileDto) {
    requireAdmin(token);
    return this.profileService.update(token.identifier, dto);
  }

  @Patch('password')
  @ApiOperation({
    summary: 'Password & Security > Save',
    description:
      'Old password, new password and confirm password. The new password must be strong (at least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol) and differ from the old one. The current session stays signed in; the next login uses the new password.',
  })
  @ApiOk('Changed', { success: true })
  @ApiBadRequest(
    'Your old password is not correct',
    'New password and confirm password do not match',
    "Choose a password you haven't used before",
    'password is not strong enough',
  )
  changePassword(
    @Token() token: TokenDto,
    @Body(strictBody) dto: ChangeAdminPasswordDto,
  ) {
    requireAdmin(token);
    return this.profileService.changePassword(token.identifier, dto);
  }
}

@ApiTags('Settings: Roles & Permissions')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.SETTINGS)
@Controller('settings/roles')
export class SettingsRolesController {
  constructor(private readonly roleService: RoleService) {}

  @Get('sections')
  @ApiOperation({
    summary: 'Add role form: sections and access levels',
    description: `Each section matches a sidebar item. VIEW opens its pages; MANAGE also changes things. ${ACCESS_NOTE}`,
  })
  @ApiOk('Sections and levels', roleSectionsExample)
  sections(@Token() token: TokenDto) {
    requireAdmin(token);
    return this.roleService.sections();
  }

  @Get()
  @ApiOperation({
    summary: 'Roles & Permissions list, and the Assign role dropdown',
    description: `Super Admin (built in, roleId "super-admin") first, then custom roles A to Z with memberCount. count is the number of custom roles: 0 shows "No roles added yet". search filters by name (the dropdown search). ${ACCESS_NOTE}`,
  })
  @ApiOkExamples('The roles', {
    filled: { summary: 'With a custom role', value: roleListExample },
    empty: { summary: 'No roles added yet', value: emptyRoleListExample },
  })
  list(@Token() token: TokenDto, @Query() dto: RoleSearchDto) {
    requireAdmin(token);
    return this.roleService.list(dto.search);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One role', description: ACCESS_NOTE })
  @ApiParam(ROLE_ID_PARAM)
  @ApiOk('The role', roleExample)
  @ApiNotFound('Role not found')
  get(@Token() token: TokenDto, @Param('id') id: string) {
    requireAdmin(token);
    return this.roleService.get(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Add role',
    description: `Name (unique, any case), optional description, and permissions: each section once, with VIEW or MANAGE. Team members who are not Super Admins can only give access their own role has. Unknown fields are rejected. ${ACCESS_NOTE}`,
  })
  @ApiBody({ type: CreateRoleDto })
  @ApiCreated('The new role', { ...roleExample, memberCount: 0 })
  @ApiBadRequest(
    'Enter a role name',
    'Give the role access to at least one section',
    'Each section can only be listed once',
  )
  @ApiConflict('A role with this name already exists')
  async create(@Token() token: TokenDto, @Body(strictBody) dto: CreateRoleDto) {
    requireAdmin(token);
    const actor = await this.roleService.actor(token.identifier);
    return this.roleService.create(dto, actor);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edit role',
    description: `Send only what changed. permissions replaces the whole list. Team members change at once (their next request uses the new access). Super Admin cannot be changed, and team members cannot change their own role. ${ACCESS_NOTE}`,
  })
  @ApiParam(ROLE_ID_PARAM)
  @ApiOk('The updated role', roleExample)
  @ApiBadRequest(
    'Super Admin cannot be changed',
    'Each section can only be listed once',
  )
  @ApiNotFound('Role not found')
  @ApiConflict('A role with this name already exists')
  async update(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body(strictBody) dto: UpdateRoleDto,
  ) {
    requireAdmin(token);
    const actor = await this.roleService.actor(token.identifier);
    return this.roleService.update(id, dto, actor);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete role',
    description: `Refused (409) while team members have it. ${ACCESS_NOTE}`,
  })
  @ApiParam(ROLE_ID_PARAM)
  @ApiOk('Deleted', {
    roleId: roleExample.roleId,
    name: 'Operations',
    deleted: true,
  })
  @ApiNotFound('Role not found')
  @ApiConflict(
    'Team members still have this role. Give them another role first',
  )
  async remove(@Token() token: TokenDto, @Param('id') id: string) {
    requireAdmin(token);
    const actor = await this.roleService.actor(token.identifier);
    return this.roleService.remove(id, actor);
  }
}

@ApiTags('Settings: Team Members')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.SETTINGS)
@Controller('settings/team-members')
export class SettingsTeamController {
  constructor(
    private readonly teamService: TeamService,
    private readonly roleService: RoleService,
  ) {}

  @Get('stats')
  @ApiOperation({
    summary: 'Cards: Total Team Members, Active Members, Pending Invitations',
    description: `totalTeamMembers counts members who joined (active or deactivated); pendingInvitations those invited who have not accepted yet. Deleted members are not counted. ${ACCESS_NOTE}`,
  })
  @ApiOk('The cards', teamStatsExample)
  stats(@Token() token: TokenDto) {
    requireAdmin(token);
    return this.teamService.stats();
  }

  @Get('deactivation-reasons')
  @ApiOperation({
    summary: 'Reason for deactivation (dropdown)',
    description:
      'Send value as reason. CUSTOM (needsNote) opens the text box: send what is typed as note.',
  })
  @ApiOk('The reasons', deactivationReasonsExample)
  reasons(@Token() token: TokenDto) {
    requireAdmin(token);
    return this.teamService.deactivationReasons();
  }

  @Get()
  @ApiOperation({
    summary: 'All Team Members (paged)',
    description: `Newest first. Columns: name, email, role ({ roleId, name }), status (ACTIVE, PENDING: invited but not joined, DEACTIVATED). Eye: GET /settings/team-members/{memberId}. Search: name or email. Filter: status, roleId. ${ACCESS_NOTE}`,
  })
  @ApiOk('One page', teamListExample)
  @ApiBadRequest(
    'status must be one of the following values: ACTIVE, PENDING, DEACTIVATED',
    'Select a valid role',
  )
  list(@Token() token: TokenDto, @Query() dto: TeamMemberListDto) {
    requireAdmin(token);
    return this.teamService.list(dto);
  }

  @Post()
  @ApiOperation({
    summary: 'Invite Team Member > Add & Send Invitation',
    description: `Adds the member as PENDING and emails them a link to {FRONTEND_ADMIN_BASEURL}/auth/accept-invite?data=<base64 {token}>. The link works once, for 7 days; on that page call POST /auth/admins/invitations/details (who it is for) and POST /auth/admins/invitations/accept (sets their password and signs them in). roleId comes from GET /settings/roles; only Super Admins can invite Super Admins, and other members can only give roles within their own access. Outside production the response also has token and link, for testing. ${ACCESS_NOTE}`,
  })
  @ApiCreated('Invited', inviteExample)
  @ApiBadRequest(
    'Enter a first name',
    'Enter a last name',
    'Enter a valid email address',
    'Select a role',
    'Select a valid role',
  )
  @ApiConflict('A team member with this email already exists')
  async invite(
    @Token() token: TokenDto,
    @Body(strictBody) dto: InviteTeamMemberDto,
  ) {
    requireAdmin(token);
    const actor = await this.roleService.actor(token.identifier);
    return this.teamService.invite(dto, actor);
  }

  @Post(':id/resend-invitation')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Resend the invitation',
    description: `For a PENDING member: emails a new link (7 days); the earlier link stops working. ${ACCESS_NOTE}`,
  })
  @ApiParam(MEMBER_ID_PARAM)
  @ApiOk('Sent', {
    memberId: memberExample.memberId,
    invitationSentTo: 'johnshawn@company.com',
    expiresAt: '2026-12-28T09:00:00.000Z',
  })
  @ApiBadRequest('This team member has already joined')
  @ApiNotFound('Team member not found')
  async resend(@Token() token: TokenDto, @Param('id') id: string) {
    requireAdmin(token);
    const actor = await this.roleService.actor(token.identifier);
    return this.teamService.resendInvitation(id, actor);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Team member details',
    description: `Header (initials, name, status) and Team member Information (email, role, dateAdded, lastActive). deactivation says why, when they are DEACTIVATED. ${ACCESS_NOTE}`,
  })
  @ApiParam(MEMBER_ID_PARAM)
  @ApiOk('The member', memberExample)
  @ApiNotFound('Team member not found')
  get(@Token() token: TokenDto, @Param('id') id: string) {
    requireAdmin(token);
    return this.teamService.get(id);
  }

  @Get(':id/activity')
  @ApiOperation({
    summary: 'Activity Log (paged)',
    description: `What this member did in the dashboard, and what was done to their account (invited, role changed, deactivated...), newest first. Columns: activity, details, createdAt (Date & Time). count 0 is the "No activity log yet" state. ${ACCESS_NOTE}`,
  })
  @ApiParam(MEMBER_ID_PARAM)
  @ApiOkExamples('One page', {
    filled: { summary: 'With activity', value: activityLogExample },
    empty: { summary: 'No activity log yet', value: emptyActivityLogExample },
  })
  @ApiNotFound('Team member not found')
  activity(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Query() page: SettingsPageDto,
  ) {
    requireAdmin(token);
    return this.teamService.activity(id, page);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edit details > Save',
    description: `Send only what changed: firstName, lastName, roleId (also the role dropdown on a pending row). Email cannot be changed. Nobody can change their own role; only Super Admins can change Super Admins or make someone one. Unknown fields are rejected. ${ACCESS_NOTE}`,
  })
  @ApiParam(MEMBER_ID_PARAM)
  @ApiOk('The member', memberExample)
  @ApiBadRequest('Select a valid role', 'property email should not exist')
  @ApiNotFound('Team member not found')
  async update(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body(strictBody) dto: UpdateTeamMemberDto,
  ) {
    requireAdmin(token);
    const actor = await this.roleService.actor(token.identifier);
    return this.teamService.update(id, dto, actor);
  }

  @Patch(':id/deactivate')
  @ApiOperation({
    summary: 'Deactivate Account',
    description: `reason from GET /settings/team-members/deactivation-reasons; CUSTOM needs note. They are signed out at once and cannot sign in; their records and Activity Log stay. Not for yourself, or for a member who has not joined (delete the invitation instead). ${ACCESS_NOTE}`,
  })
  @ApiParam(MEMBER_ID_PARAM)
  @ApiOk('Deactivated', deactivatedMemberExample)
  @ApiBadRequest(
    'Select a reason',
    'Write a reason for deactivation',
    'You cannot deactivate your own account',
    'This team member is already deactivated',
    'This team member has not joined yet. Delete the invitation instead',
  )
  @ApiNotFound('Team member not found')
  async deactivate(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body(strictBody) dto: DeactivateTeamMemberDto,
  ) {
    requireAdmin(token);
    const actor = await this.roleService.actor(token.identifier);
    return this.teamService.deactivate(id, dto, actor);
  }

  @Patch(':id/activate')
  @ApiOperation({
    summary: 'Activate Account',
    description: `For a DEACTIVATED member: they can sign in again with their password. ${ACCESS_NOTE}`,
  })
  @ApiParam(MEMBER_ID_PARAM)
  @ApiOk('Active again', memberExample)
  @ApiBadRequest('This team member is not deactivated')
  @ApiNotFound('Team member not found')
  async activate(@Token() token: TokenDto, @Param('id') id: string) {
    requireAdmin(token);
    const actor = await this.roleService.actor(token.identifier);
    return this.teamService.activate(id, actor);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete Account',
    description: `Removes the member: they are signed out at once, cannot sign in, and leave the team pages. Deleting a PENDING member cancels the invitation. What they did stays in the Activity History. They can be invited again later. Not for yourself. ${ACCESS_NOTE}`,
  })
  @ApiParam(MEMBER_ID_PARAM)
  @ApiOk('Deleted', {
    memberId: memberExample.memberId,
    email: memberExample.email,
    deleted: true,
  })
  @ApiBadRequest('You cannot delete your own account')
  @ApiNotFound('Team member not found')
  async remove(@Token() token: TokenDto, @Param('id') id: string) {
    requireAdmin(token);
    const actor = await this.roleService.actor(token.identifier);
    return this.teamService.remove(id, actor);
  }
}
