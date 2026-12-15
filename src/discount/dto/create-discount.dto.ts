import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  DiscountDisplayStatus,
  DiscountStatus,
  DiscountType,
} from '../schema/discount.schema';

const dateTimeWithZone = /T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/;

export class DiscountTargetDto {
  @ApiProperty({ example: 'Static Billboard' })
  @IsString()
  mediaType!: string;

  @ApiProperty({ example: '48 Sheet' })
  @IsString()
  productType!: string;
}

export class CreateDiscountDto {
  @ApiProperty({ example: 'October Billboard Campaign', maxLength: 100 })
  @IsString()
  @Matches(/\S/, { message: 'name must not be blank' })
  @MaxLength(100)
  name!: string;

  @ApiProperty({ enum: DiscountType })
  @IsEnum(DiscountType)
  type!: DiscountType;

  @ApiProperty({ description: 'Percent (1–100) or an amount in naira' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  value!: number;

  @ApiProperty({ example: '2026-10-01T00:00:00+01:00' })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(dateTimeWithZone, {
    message: 'startsAt must include a time and timezone',
  })
  startsAt!: string;

  @ApiProperty({ example: '2026-10-31T23:59:59+01:00' })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(dateTimeWithZone, {
    message: 'endsAt must include a time and timezone',
  })
  endsAt!: string;

  @ApiProperty({ enum: DiscountStatus })
  @IsEnum(DiscountStatus)
  status!: DiscountStatus;

  @ApiPropertyOptional({
    description: 'Cover every board. Send no targets with it.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  appliesToAllBoards?: boolean;

  @ApiPropertyOptional({
    type: [DiscountTargetDto],
    description:
      'Board kinds from /billboards/assets mediaAndProductsTypes. ' +
      'Optional for a discount made from a board’s own form.',
  })
  @IsOptional()
  @ValidateNested({ each: true })
  @ArrayMaxSize(200)
  @Type(() => DiscountTargetDto)
  targets?: DiscountTargetDto[];
}

export class UpdateDiscountDto extends PartialType(CreateDiscountDto) {}

/** ?page and ?limit for a discount's board list. */
export class ListDiscountBoardsQuery {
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
}

export class ListDiscountsQuery {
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

  @ApiPropertyOptional({ description: 'Matches the discount name' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  search?: string;

  @ApiPropertyOptional({ enum: DiscountDisplayStatus })
  @IsOptional()
  @IsEnum(DiscountDisplayStatus)
  status?: DiscountDisplayStatus;
}
