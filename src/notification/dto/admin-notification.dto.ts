import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';

/** The Notification page's list. */
export class AdminNotificationFilterDto {
  @ApiPropertyOptional({
    type: Boolean,
    description: 'true: only notifications this admin has not read',
  })
  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' || value === true
      ? true
      : value === 'false' || value === false
        ? false
        : value,
  )
  @IsBoolean()
  unread?: boolean;

  @ApiPropertyOptional({
    enum: AdminSectionEnum,
    description: 'Only this sidebar section',
  })
  @IsOptional()
  @IsEnum(AdminSectionEnum)
  section?: AdminSectionEnum;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;
}
