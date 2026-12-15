import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  PaymentMethodEnum,
  TransactionStatusEnum,
} from '../enum/transaction.enum';

/** The Export dialog's Date range presets. */
export enum TransactionRangeEnum {
  ALL = 'all',
  LAST_7_DAYS = 'last7days',
  LAST_30_DAYS = 'last30days',
}

/** Search, Filter and the Export dialog share these. */
export class TransactionFilterDto {
  @ApiPropertyOptional({
    description: 'Transaction ID, payment reference, customer name or email',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: TransactionStatusEnum })
  @IsOptional()
  @IsEnum(TransactionStatusEnum)
  status?: TransactionStatusEnum;

  @ApiPropertyOptional({ enum: PaymentMethodEnum })
  @IsOptional()
  @IsEnum(PaymentMethodEnum)
  method?: PaymentMethodEnum;

  @ApiPropertyOptional({
    enum: TransactionRangeEnum,
    description:
      'A preset date range (Lagos days, today included). Use from/to for Custom.',
  })
  @IsOptional()
  @IsEnum(TransactionRangeEnum)
  range?: TransactionRangeEnum;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Made on or after this day (Lagos)',
  })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({
    example: '2026-12-15',
    description: 'Made on or before this day (Lagos)',
  })
  @IsOptional()
  @IsDateString()
  to?: string;
}

export class TransactionListDto extends TransactionFilterDto {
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

export class VerifyPaymentDto {
  @ApiProperty({
    example: 'INV-37I55TK54MD2BZ',
    description:
      'The reference Paystack adds to the callback URL (?reference=...)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  reference: string;
}

/** Initiate Refund. Leave amount out to refund everything that is left. */
export class RefundDto {
  @ApiPropertyOptional({
    example: 50000,
    description:
      'Naira to refund; up to what is left (refundableAmount on the details). Omit for a full refund. Refunding everything left cancels the bookings.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount?: number;

  @ApiPropertyOptional({ example: 'Board unavailable for the booked dates' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
