import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { BookingPeriodEnum } from 'src/order/enum/order.enum';
import { TransactionRangeEnum } from 'src/transaction/dto/transaction.dto';
import {
  CustomerStatusEnum,
  DeactivationReasonEnum,
  NudgeReasonEnum,
} from 'src/users/dto/user.dto';

/** Paging for the Booking history and Payment history tables. */
export class CustomerPageDto {
  @ApiPropertyOptional({
    default: 5,
    minimum: 1,
    maximum: 100,
    example: 5,
    description: 'Rows per page',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 5;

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

/** Search, Filter and the Export dialog share these. */
export class CustomerFilterDto {
  @ApiPropertyOptional({
    example: 'john',
    description: 'Matches name, email or phone number',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: CustomerStatusEnum })
  @IsOptional()
  @IsEnum(CustomerStatusEnum)
  status?: CustomerStatusEnum;

  @ApiPropertyOptional({
    enum: TransactionRangeEnum,
    description:
      'Date joined, as a preset (Lagos days, today included): all, last7days, last30days. Use from/to for Custom.',
  })
  @IsOptional()
  @IsEnum(TransactionRangeEnum)
  range?: TransactionRangeEnum;

  @ApiPropertyOptional({
    example: '2026-04-01',
    description: 'Joined on or after this Lagos day (Custom)',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-04-20',
    description: 'Joined on or before this Lagos day (Custom)',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}

/** The Customers table. */
export class CustomerListDto extends CustomerFilterDto {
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

/** The Sign up Rate chart. */
export class SignupChartDto {
  @ApiPropertyOptional({
    enum: BookingPeriodEnum,
    default: BookingPeriodEnum.MONTH,
    description:
      'week: each day of this week; month: each day of this month; year: each month of this year',
  })
  @IsOptional()
  @IsEnum(BookingPeriodEnum)
  period: BookingPeriodEnum = BookingPeriodEnum.MONTH;
}

/** Manage > Edit details. Send only what changed. */
export class AdminUpdateCustomerDto {
  @ApiPropertyOptional({ example: 'John Shawn' })
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: 'fullName must not be blank' })
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional({ example: 'johnshawn@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ApiPropertyOptional({ example: '+2348084743645' })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9][0-9 ()-]{6,19}$/, {
    message: 'phoneNumber must be a phone number, like +2348084743645',
  })
  phoneNumber?: string;
}

/** Manage > Deactivate Account. */
export class DeactivateCustomerDto {
  @ApiProperty({ enum: DeactivationReasonEnum })
  @IsEnum(DeactivationReasonEnum)
  reason!: DeactivationReasonEnum;

  @ApiPropertyOptional({
    example: 'Asked by email on 2 Dec',
    description: 'Required for CUSTOM (the typed reason); optional otherwise',
  })
  @ValidateIf(
    (dto: DeactivateCustomerDto) =>
      dto.reason === DeactivationReasonEnum.CUSTOM || dto.note !== undefined,
  )
  @IsString()
  @Matches(/\S/, { message: 'Write a reason for deactivation' })
  @MaxLength(500)
  note?: string;
}

/** Manage > Nudge Customer. CUSTOM needs a message. */
export class NudgeCustomerDto {
  @ApiProperty({ enum: NudgeReasonEnum })
  @IsEnum(NudgeReasonEnum)
  reason!: NudgeReasonEnum;

  @ApiPropertyOptional({
    example: 'Your Lekki board is still held for you until Friday.',
    description:
      'Shown in the email as a note from the VAAD team. Required for CUSTOM; optional otherwise.',
    maxLength: 500,
  })
  @ValidateIf(
    (dto: NudgeCustomerDto) =>
      dto.reason === NudgeReasonEnum.CUSTOM || dto.message !== undefined,
  )
  @IsString()
  @Matches(/\S/, { message: 'Write a message for the customer' })
  @MaxLength(500)
  message?: string;
}
