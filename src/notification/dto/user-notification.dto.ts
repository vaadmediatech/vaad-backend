import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { UserNotificationCategoryEnum } from '../enum/user-notification.enum';

/** Paging for the customer's lists. */
export class UserPageDto {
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

/** Notification & Updates: tabs, Search and Filter. */
export class UserNotificationFilterDto extends UserPageDto {
  @ApiPropertyOptional({
    type: Boolean,
    description: 'true: the Unread tab',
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

  @ApiPropertyOptional({ description: 'Matches the title or message' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: UserNotificationCategoryEnum })
  @IsOptional()
  @IsEnum(UserNotificationCategoryEnum)
  category?: UserNotificationCategoryEnum;
}
