import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TransactionRangeEnum } from 'src/transaction/dto/transaction.dto';

export class JoinNewsletterDTO {
  @ApiProperty({ example: 'ada@example.com' })
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

/** Status column: Active, or Expired once they unsubscribe. */
export enum SubscriberStatusEnum {
  ACTIVE = 'ACTIVE',
  EXPIRED = 'EXPIRED',
}

export const SUBSCRIBER_STATUS_LABELS: Record<SubscriberStatusEnum, string> = {
  [SubscriberStatusEnum.ACTIVE]: 'Active',
  [SubscriberStatusEnum.EXPIRED]: 'Expired',
};

/** Search, Filter and the Export dialog share these. */
export class SubscriberFilterDto {
  @ApiPropertyOptional({
    example: 'ada',
    description: 'Matches part of the email address',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: SubscriberStatusEnum,
    description: 'Account status. Leave out for both.',
  })
  @IsOptional()
  @IsEnum(SubscriberStatusEnum)
  status?: SubscriberStatusEnum;

  @ApiPropertyOptional({
    enum: TransactionRangeEnum,
    description:
      'Date subscribed, as a preset (Lagos days, today included): all, last7days, last30days. Use from/to for Custom.',
  })
  @IsOptional()
  @IsEnum(TransactionRangeEnum)
  range?: TransactionRangeEnum;

  @ApiPropertyOptional({
    example: '2026-04-01',
    description: 'Subscribed on or after this Lagos day (Custom)',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-04-20',
    description: 'Subscribed on or before this Lagos day (Custom)',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}

/** The All Subscribers table. */
export class SubscriberListDto extends SubscriberFilterDto {
  @ApiPropertyOptional({
    default: 10,
    minimum: 1,
    maximum: 100,
    example: 10,
    description: 'Rows per page (Show 10 entries)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;

  @ApiPropertyOptional({
    default: 1,
    minimum: 1,
    example: 1,
    description: 'Page number',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;
}
