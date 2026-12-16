import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { TransactionRangeEnum } from 'src/transaction/dto/transaction.dto';
import {
  DeletionReasonEnum,
  PartnerAccountStatusEnum,
  PartnerLocationEnum,
  SuspensionReasonEnum,
} from '../enum/partner-onboarding.enum';
import { PartnerContactDto } from './onboarding.dto';

/** Filter and the Export dialog share these. */
export class PartnerFilterDto {
  @ApiPropertyOptional({
    example: 'prime',
    description:
      'Matches business name, partner name, email, primary contact or Partner ID',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: PartnerAccountStatusEnum })
  @IsOptional()
  @IsEnum(PartnerAccountStatusEnum)
  status?: PartnerAccountStatusEnum;

  @ApiPropertyOptional({
    enum: TransactionRangeEnum,
    description:
      'Date joined, as a preset (Lagos days, today included). Use from/to for Custom.',
  })
  @IsOptional()
  @IsEnum(TransactionRangeEnum)
  range?: TransactionRangeEnum;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Joined on or after this Lagos day',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Joined on or before this Lagos day',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}

/** All Media Partners table. */
export class PartnerListDto extends PartnerFilterDto {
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

/** Export Media Partner's List dialog. */
export class PartnerExportDto extends PartnerFilterDto {
  @ApiPropertyOptional({
    example: '6b2160dcf728b097268d9616',
    description: 'One partner (the Media partner dropdown); leave out for all',
  })
  @IsOptional()
  @IsMongoId()
  mediaPartnerId?: string;
}

/** Associated boards (details page). */
export class PartnerBoardsDto {
  @ApiPropertyOptional({ default: 5, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 5;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;
}

/** Manage > Edit details. Send only what changed. */
export class AdminUpdatePartnerDto {
  @ApiPropertyOptional({ example: 'John Shawn' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional({ example: 'Prime Outdoor Media' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  businessName?: string;

  @ApiPropertyOptional({ example: 'Outdoor Media Agency' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  businessType?: string;

  @ApiPropertyOptional({
    example: '12 Admiralty Way, Lekki Phase 1, Lagos, Nigeria',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address?: string;

  @ApiPropertyOptional({ type: PartnerContactDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PartnerContactDto)
  primaryContact?: PartnerContactDto;

  @ApiPropertyOptional({
    type: PartnerContactDto,
    nullable: true,
    description: 'null removes it',
  })
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @ValidateNested()
  @Type(() => PartnerContactDto)
  secondaryContact?: PartnerContactDto | null;

  @ApiPropertyOptional({
    enum: PartnerLocationEnum,
    isArray: true,
    example: ['LAGOS', 'ABUJA', 'PORT_HARCOURT', 'OTHER'],
  })
  @IsOptional()
  @IsArray()
  @IsEnum(PartnerLocationEnum, { each: true })
  locations?: PartnerLocationEnum[];

  @ApiPropertyOptional({
    example: 'Ibadan',
    description: 'Needed when locations has OTHER',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  otherLocation?: string;
}

/** Suspend Media Partner dialog. */
export class SuspendPartnerDto {
  @ApiProperty({ enum: SuspensionReasonEnum })
  @IsEnum(SuspensionReasonEnum, { message: 'Select a reason for suspension' })
  reason: SuspensionReasonEnum;

  @ApiPropertyOptional({
    example: 'Repeated late responses to booking requests',
    description: 'Needed when reason is CUSTOM',
  })
  @ValidateIf(
    (o: SuspendPartnerDto) => o.reason === SuspensionReasonEnum.CUSTOM,
  )
  @IsString()
  @IsNotEmpty({ message: 'Type the reason for suspension' })
  @MaxLength(500)
  note?: string;
}

/** Delete Media Partner dialog. */
export class DeletePartnerDto {
  @ApiProperty({ enum: DeletionReasonEnum })
  @IsEnum(DeletionReasonEnum, { message: 'Select a reason for deletion' })
  reason: DeletionReasonEnum;

  @ApiPropertyOptional({
    example: 'Merged into another partner account',
    description: 'Needed when reason is CUSTOM',
  })
  @ValidateIf((o: DeletePartnerDto) => o.reason === DeletionReasonEnum.CUSTOM)
  @IsString()
  @IsNotEmpty({ message: 'Type the reason for deletion' })
  @MaxLength(500)
  note?: string;
}
