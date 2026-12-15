import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TransactionRangeEnum } from 'src/transaction/dto/transaction.dto';
import { ExpensePaymentMethodEnum } from '../enum/expense.enum';

/** Record an Expense. Paid To is a media partner or a typed vendor name. */
export class CreateExpenseDto {
  @ApiProperty({ example: 'Billboard Payment' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title: string;

  @ApiPropertyOptional({
    example: '6b0d5cf101f96dedc4985bdd',
    description:
      'Paid To, from GET /media-partners/admins/options. Send this or vendorName.',
  })
  @IsOptional()
  @IsMongoId()
  mediaPartnerId?: string;

  @ApiPropertyOptional({
    example: 'Skyline Media',
    description:
      'Paid To when it is not a media partner. Ignored when mediaPartnerId is sent.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  vendorName?: string;

  @ApiProperty({ example: '2026-09-14', description: 'The day it was paid' })
  @IsDateString({ strict: true })
  transactionDate: string;

  @ApiProperty({ enum: ExpensePaymentMethodEnum, example: 'BANK_TRANSFER' })
  @IsEnum(ExpensePaymentMethodEnum)
  paymentMethod: ExpensePaymentMethodEnum;

  @ApiProperty({ example: 700000, description: 'Naira' })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  amount: number;

  @ApiPropertyOptional({ example: 'TRF-20260914-0098' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  paymentReference?: string;

  @ApiPropertyOptional({ example: 'Payment for October slot on 98 Sheet' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({
    description: 'fileUrl from POST /expenses/admins/receipts',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  receiptUrl?: string;
}

/** Search and Filter on All Expenses. */
export class ExpenseFilterDto {
  @ApiPropertyOptional({
    description: 'Expense ID, title, vendor or payment reference',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ExpensePaymentMethodEnum })
  @IsOptional()
  @IsEnum(ExpensePaymentMethodEnum)
  paymentMethod?: ExpensePaymentMethodEnum;

  @ApiPropertyOptional({ description: 'Only expenses paid to this partner' })
  @IsOptional()
  @IsMongoId()
  mediaPartnerId?: string;

  @ApiPropertyOptional({
    enum: TransactionRangeEnum,
    description: 'Preset range of transactionDate; wins over from/to',
  })
  @IsOptional()
  @IsEnum(TransactionRangeEnum)
  range?: TransactionRangeEnum;

  @ApiPropertyOptional({
    example: '2026-09-01',
    description: 'Lagos day, included',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-09-30',
    description: 'Lagos day, included',
  })
  @IsOptional()
  @IsDateString({ strict: true })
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
