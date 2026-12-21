import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsStrongPassword,
  Matches,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidateIf,
  ValidateNested,
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import {
  AccessLevelEnum,
  AdminSectionEnum,
  SUPER_ADMIN_ROLE_ID,
  TeamDeactivationReasonEnum,
  TeamMemberStatusEnum,
} from '../enum/admin-access.enum';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const ROLE_ID_DESCRIPTION = `roleId from GET /settings/roles: a custom role's id, or "${SUPER_ADMIN_ROLE_ID}" for Super Admin (Super Admins only).`;

/** The typed reason: one clear message whatever is wrong with it. */
@ValidatorConstraint({ name: 'reasonNote' })
class ReasonNote implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return typeof value === 'string' && /\S/.test(value) && value.length <= 500;
  }

  defaultMessage(args: ValidationArguments) {
    return typeof args.value === 'string' && args.value.length > 500
      ? 'note must be shorter than or equal to 500 characters'
      : 'Write a reason for deactivation';
  }
}

/** Paging for small tables. */
export class SettingsPageDto {
  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;
}

export class RolePermissionDto {
  @ApiProperty({ enum: AdminSectionEnum, example: AdminSectionEnum.BOARDS })
  @IsEnum(AdminSectionEnum)
  section!: AdminSectionEnum;

  @ApiProperty({
    enum: AccessLevelEnum,
    example: AccessLevelEnum.MANAGE,
    description: 'VIEW: open the pages. MANAGE: also change things.',
  })
  @IsEnum(AccessLevelEnum)
  access!: AccessLevelEnum;
}

export class CreateRoleDto {
  @ApiProperty({ example: 'Operations', maxLength: 50 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter a role name' })
  @MaxLength(50)
  name!: string;

  @ApiPropertyOptional({
    example: 'Runs boards and bookings day to day',
    maxLength: 200,
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  description?: string;

  @ApiProperty({
    type: [RolePermissionDto],
    description:
      'The sections this role can open, each with VIEW or MANAGE (sections from GET /settings/roles/sections). Each section once; at least one.',
  })
  @IsArray()
  @ArrayMinSize(1, { message: 'Give the role access to at least one section' })
  @ValidateNested({ each: true })
  @Type(() => RolePermissionDto)
  permissions!: RolePermissionDto[];
}

export class UpdateRoleDto {
  @ApiPropertyOptional({ example: 'Operations', maxLength: 50 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter a role name' })
  @MaxLength(50)
  name?: string;

  @ApiPropertyOptional({ example: 'Runs boards and bookings day to day' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  description?: string;

  @ApiPropertyOptional({
    type: [RolePermissionDto],
    description: 'Replaces the whole list. At least one.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'Give the role access to at least one section' })
  @ValidateNested({ each: true })
  @Type(() => RolePermissionDto)
  permissions?: RolePermissionDto[];
}

export class RoleSearchDto {
  @ApiPropertyOptional({ example: 'ops', description: 'Search role name' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  search?: string;
}

export class InviteTeamMemberDto {
  @ApiProperty({ example: 'John' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter a first name' })
  @MaxLength(50)
  firstName!: string;

  @ApiProperty({ example: 'Shawn' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter a last name' })
  @MaxLength(50)
  lastName!: string;

  @ApiProperty({
    example: 'johnshawn@company.com',
    description: 'The invitation is sent here',
  })
  @Transform(trim)
  @IsEmail({}, { message: 'Enter a valid email address' })
  email!: string;

  @ApiProperty({
    example: '6b2c0a1f9e1d4a3b2c1d0e11',
    description: ROLE_ID_DESCRIPTION,
  })
  @IsString()
  @IsNotEmpty({ message: 'Select a role' })
  roleId!: string;
}

export class UpdateTeamMemberDto {
  @ApiPropertyOptional({ example: 'John' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter a first name' })
  @MaxLength(50)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Shawn' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter a last name' })
  @MaxLength(50)
  lastName?: string;

  @ApiPropertyOptional({
    example: '6b2c0a1f9e1d4a3b2c1d0e11',
    description: ROLE_ID_DESCRIPTION,
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'Select a role' })
  roleId?: string;
}

export class TeamMemberListDto extends SettingsPageDto {
  @ApiPropertyOptional({ example: 'esther', description: 'Name or email' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: TeamMemberStatusEnum })
  @IsOptional()
  @IsEnum(TeamMemberStatusEnum)
  status?: TeamMemberStatusEnum;

  @ApiPropertyOptional({
    example: '6b2c0a1f9e1d4a3b2c1d0e11',
    description: `Only this role (or "${SUPER_ADMIN_ROLE_ID}")`,
  })
  @IsOptional()
  @IsString()
  roleId?: string;
}

export class DeactivateTeamMemberDto {
  @ApiProperty({ enum: TeamDeactivationReasonEnum })
  @IsEnum(TeamDeactivationReasonEnum, { message: 'Select a reason' })
  reason!: TeamDeactivationReasonEnum;

  @ApiPropertyOptional({
    example: 'Moved to a partner agency',
    description:
      'Required with reason CUSTOM (the text box); 500 characters at most',
  })
  @ValidateIf(
    (dto: DeactivateTeamMemberDto) =>
      dto.reason === TeamDeactivationReasonEnum.CUSTOM ||
      dto.note !== undefined,
  )
  @Validate(ReasonNote)
  note?: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'John' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter your first name' })
  @MaxLength(50)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Doe' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter your last name' })
  @MaxLength(50)
  lastName?: string;

  @ApiPropertyOptional({
    example: '+2349085678333',
    nullable: true,
    description: 'Digits, spaces and an optional leading +. null clears it.',
  })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @Transform(trim)
  @IsString()
  @Matches(/^\+?[0-9 ]{7,20}$/, { message: 'Enter a valid phone number' })
  phoneNumber?: string | null;

  @ApiPropertyOptional({
    example: 'Operations lead for Lagos boards.',
    nullable: true,
    maxLength: 500,
  })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @MaxLength(500)
  bio?: string | null;

  @ApiPropertyOptional({
    example:
      'https://vaad-dev-uploads.s3.eu-west-1.amazonaws.com/images/2f1c9a4e-avatar.jpg',
    nullable: true,
    description:
      'fileUrl from POST /files/uploads (the pencil on the photo). A signed avatar link sent back is saved as its plain link. null removes the photo.',
  })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @IsString()
  @MaxLength(2000)
  avatarUrl?: string | null;
}

export class ChangeAdminPasswordDto {
  @ApiProperty({ example: 'Old-Pass-123!' })
  @IsString()
  @IsNotEmpty({ message: 'Enter your old password' })
  oldPassword!: string;

  @ApiProperty({
    example: 'New-Pass-456!',
    description:
      'At least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol',
  })
  @IsString()
  @IsStrongPassword({}, { message: 'password is not strong enough' })
  newPassword!: string;

  @ApiProperty({ example: 'New-Pass-456!' })
  @IsString()
  @IsNotEmpty({ message: 'Confirm your new password' })
  confirmPassword!: string;
}

export class InvitationTokenDto {
  @ApiProperty({
    example: 'q3Jx0mZtC4t8bB0kXg1u1Yb9mQyq1Qe8n6Jv3w2s5kA',
    description: 'token from the invitation link (decode its data)',
  })
  @IsString()
  @IsNotEmpty()
  token!: string;
}

export class AcceptInvitationDto extends InvitationTokenDto {
  @ApiProperty({
    example: 'New-Pass-456!',
    description:
      'Their password. At least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol',
  })
  @IsString()
  @IsStrongPassword({}, { message: 'password is not strong enough' })
  password!: string;
}
