import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class CreateMediaPartnerIdDto {
  @ApiProperty({
    example: 'VAAD-MP-0049',
    maxLength: 64,
    description: 'The Partner ID; saved in upper case and must be unique',
  })
  @IsString()
  @Matches(/\S/, { message: 'code must not be blank' })
  @MaxLength(64)
  code!: string;

  @ApiPropertyOptional({
    example: '6b0d5cf101f96dedc4985bde',
    nullable: true,
    description:
      'Assign it to this media partner now (their _id). Leave out to create it unassigned and assign it later.',
  })
  @IsOptional()
  @IsMongoId()
  mediaPartnerId?: string | null;
}

/**
 * PATCH body. `code` renames the ID (Edit ID); `mediaPartnerId` assigns it
 * to a partner, or unassigns it when null.
 */
export class UpdateMediaPartnerIdDto {
  @ApiPropertyOptional({
    example: 'VAAD-MP-0050',
    maxLength: 64,
    description: "Rename the ID (Edit ID); the ID's boards move with it",
  })
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: 'code must not be blank' })
  @MaxLength(64)
  code?: string;

  @ApiPropertyOptional({
    example: '6b0d5cf101f96dedc4985bde',
    nullable: true,
    description:
      'Assign to this media partner (their _id), or null to unassign',
  })
  // null is a value here (unassign), so only undefined skips validation.
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsMongoId()
  mediaPartnerId?: string | null;
}

export enum MediaPartnerIdStatus {
  ASSIGNED = 'ASSIGNED',
  UNASSIGNED = 'UNASSIGNED',
}

export class ListMediaPartnerIdsQuery {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 10;

  @ApiPropertyOptional({
    description: "Matches the ID code or the partner's email or name",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  search?: string;

  @ApiPropertyOptional({ enum: MediaPartnerIdStatus })
  @IsOptional()
  @IsEnum(MediaPartnerIdStatus)
  status?: MediaPartnerIdStatus;
}

/** GET options: ?search narrows by code, ?exclude leaves one ID out. */
export class MediaPartnerIdOptionsQuery {
  @ApiPropertyOptional({ description: 'Part of a code, any case' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  search?: string;

  @ApiPropertyOptional({
    description:
      'A Partner ID record id to leave out: the one being deleted, in "Reassign billboards to"',
  })
  @IsOptional()
  @IsMongoId()
  exclude?: string;
}

/** DELETE query. */
export class DeleteMediaPartnerIdQuery {
  @ApiPropertyOptional({
    description:
      'Required when boards use this ID: the Partner ID record id to move them to ("Delete & Reassign")',
  })
  @IsOptional()
  @IsMongoId()
  reassignTo?: string;
}
