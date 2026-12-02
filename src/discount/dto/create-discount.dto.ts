import {
  IsEnum,
  IsISO8601,
  IsNumber,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { DiscountStatus, DiscountType } from '../schema/discount.schema';

export class CreateDiscountDto {
  @IsString()
  @Matches(/\S/, { message: 'name must not be blank' })
  @MaxLength(100)
  name!: string;

  @IsEnum(DiscountType)
  type!: DiscountType;

  @IsNumber()
  @IsPositive()
  value!: number;

  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/, {
    message: 'startsAt must include a time and timezone',
  })
  startsAt!: string;

  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/, {
    message: 'endsAt must include a time and timezone',
  })
  endsAt!: string;

  @IsEnum(DiscountStatus)
  status!: DiscountStatus;
}
