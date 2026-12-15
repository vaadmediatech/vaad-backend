import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { BookingPeriodEnum, OrderStatusEnum } from '../enum/order.enum';

/** The table's tabs. */
export enum BookingTabEnum {
  NEW = 'new',
  /** The customer had booked the same board before. */
  RENEWED = 'renewed',
}

/** The table's Payment status column. */
export enum BookingPaymentStatusEnum {
  PAID = 'PAID',
  AWAITING_PAYMENT = 'AWAITING_PAYMENT',
  REFUNDED = 'REFUNDED',
}

/** The All Bookings & Orders table: tab, search, filters and paging. */
export class AdminBookingFilterDto {
  @ApiPropertyOptional({ enum: BookingTabEnum, default: BookingTabEnum.NEW })
  @IsOptional()
  @IsEnum(BookingTabEnum)
  tab?: BookingTabEnum = BookingTabEnum.NEW;

  @ApiPropertyOptional({
    description: 'Booking ID, customer name or email, or brand name',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: OrderStatusEnum, description: 'Booking status' })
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

  @ApiPropertyOptional({ description: 'Booked on or after this date' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ description: 'Booked on or before this date' })
  @IsOptional()
  @IsDateString()
  to?: string;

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

export class BookingChartFilterDto {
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
