import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { UserPageDto } from 'src/notification/dto/user-notification.dto';
import { BookingPaymentStatusEnum } from 'src/order/dto/admin-booking.dto';
import {
  BookingCancellationReasonEnum,
  CUSTOMER_CANCELLATION_REASON_VALUES,
  MAX_RENEWAL_MONTHS,
  OrderStatusEnum,
} from 'src/order/enum/order.enum';

/** All Bookings: Search and Filter. */
export class UserBookingFilterDto extends UserPageDto {
  @ApiPropertyOptional({
    example: 'Unipole',
    description:
      'Booking ID, product name, media type, brand name or board location (part of it, any case)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: OrderStatusEnum,
    description:
      'Booking status. PENDING also matches CHECKING (both show Pending).',
  })
  @IsOptional()
  @IsEnum(OrderStatusEnum)
  status?: OrderStatusEnum;

  @ApiPropertyOptional({ enum: BookingPaymentStatusEnum })
  @IsOptional()
  @IsEnum(BookingPaymentStatusEnum)
  paymentStatus?: BookingPaymentStatusEnum;

  @ApiPropertyOptional({ example: 'Static Billboard' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  mediaType?: string;

  @ApiPropertyOptional({
    example: '2026-10-01',
    description: 'Requested on or after this Lagos day',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-10-31',
    description: 'Requested on or before this Lagos day',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;
}

/** Manage > Cancel Booking: a reason from the dropdown; CUSTOM needs a note. */
export class CancelMyBookingDto {
  @ApiProperty({
    enum: CUSTOMER_CANCELLATION_REASON_VALUES,
    description: 'value from GET /bookings/me/cancellation-reasons',
  })
  @IsIn(CUSTOMER_CANCELLATION_REASON_VALUES, {
    message: 'Select a reason for cancellation',
  })
  reason: BookingCancellationReasonEnum;

  @ApiPropertyOptional({
    example: 'We are moving the launch to next quarter',
    description:
      'Required for CUSTOM (what was typed, up to 500 characters); optional otherwise',
  })
  @ValidateIf(
    (dto: CancelMyBookingDto) =>
      dto.reason === BookingCancellationReasonEnum.CUSTOM ||
      dto.note !== undefined,
  )
  @IsString()
  @Matches(/\S/, { message: 'Write a reason for cancellation' })
  @MaxLength(500)
  note?: string;
}

/** Renew Campaign > Select Renewal Period. */
export class RenewalPeriodDto {
  @ApiProperty({
    example: 1,
    minimum: 1,
    maximum: MAX_RENEWAL_MONTHS,
    description: `Months to extend by: 1, 2, 3 or 6 from the dropdown, or any whole number up to ${MAX_RENEWAL_MONTHS} for Custom`,
  })
  @Type(() => Number)
  @IsInt({ message: 'durationInMonths must be a whole number of months' })
  @Min(1)
  @Max(MAX_RENEWAL_MONTHS)
  durationInMonths: number;
}
