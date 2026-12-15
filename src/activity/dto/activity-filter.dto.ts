import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ActivityCategoryEnum, ActivityTypeEnum } from '../enum/activity.enum';

export class ActivityFilterDto {
  @ApiPropertyOptional({
    enum: ActivityCategoryEnum,
    description: 'The tab. Leave out for All activity.',
  })
  @IsOptional()
  @IsEnum(ActivityCategoryEnum)
  category?: ActivityCategoryEnum;

  @ApiPropertyOptional({ enum: ActivityTypeEnum })
  @IsOptional()
  @IsEnum(ActivityTypeEnum)
  type?: ActivityTypeEnum;

  @ApiPropertyOptional({
    description: 'Exact status, as rows show it (e.g. PENDING, LIVE).',
  })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({
    description: 'Matches the description lines, case ignored.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @ApiPropertyOptional({
    type: String,
    format: 'date-time',
    description: 'Exclusive.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 10;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;
}
