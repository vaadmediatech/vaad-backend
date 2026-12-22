import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsMongoId,
  IsNumber,
  IsOptional,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  AmountTypeEnum,
  CommissionBaseEnum,
  CommissionScopeEnum,
  FeePayerEnum,
  ReferralBaseEnum,
  ReferralTriggerEnum,
} from '../enum/pricing.enum';

const MONEY = { maxDecimalPlaces: 2 };
/** Large enough for any fee; stops typos like 1e15. */
const MAX_NAIRA = 1_000_000_000;

/**
 * Payment & Checkout Fees > Save changes, and the Enable checkout fee
 * toggle. Send only what changed; the rest keeps its saved value.
 */
export class UpdateCheckoutFeeDto {
  @ApiPropertyOptional({
    example: true,
    description: 'The Enable checkout fee toggle. Off: no fee is charged.',
  })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({
    enum: AmountTypeEnum,
    example: AmountTypeEnum.PERCENTAGE,
  })
  @IsOptional()
  @IsEnum(AmountTypeEnum, { message: 'Select a fee type' })
  feeType?: AmountTypeEnum;

  @ApiPropertyOptional({
    example: 2.5,
    description: 'PERCENTAGE: 0-100 (% of the booking subtotal). FIXED: naira.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(MONEY, { message: 'Enter a valid fee value' })
  @Min(0, { message: 'Fee value cannot be negative' })
  @Max(MAX_NAIRA, { message: 'Fee value is too large' })
  feeValue?: number;

  @ApiPropertyOptional({
    enum: FeePayerEnum,
    example: FeePayerEnum.CUSTOMER,
    description:
      'CUSTOMER: added to the checkout total. PLATFORM: the customer is not charged it.',
  })
  @IsOptional()
  @IsEnum(FeePayerEnum, { message: 'Select who pays the fee' })
  paidBy?: FeePayerEnum;

  @ApiPropertyOptional({
    example: 600,
    nullable: true,
    description:
      'Maximum fee (Optional), in naira: a percentage fee never goes above it. null or 0: no cap. Not used with FIXED.',
  })
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @Type(() => Number)
  @IsNumber(MONEY, { message: 'Enter a valid maximum fee' })
  @Min(0, { message: 'Maximum fee cannot be negative' })
  @Max(MAX_NAIRA, { message: 'Maximum fee is too large' })
  maxFee?: number | null;
}

/** Commission Configuration > Booking Commission > Save changes. */
export class UpdateBookingCommissionDto {
  @ApiPropertyOptional({
    enum: AmountTypeEnum,
    example: AmountTypeEnum.PERCENTAGE,
  })
  @IsOptional()
  @IsEnum(AmountTypeEnum, { message: 'Select a commission type' })
  commissionType?: AmountTypeEnum;

  @ApiPropertyOptional({
    example: 10,
    description: 'PERCENTAGE: 0-100. FIXED: naira per booking.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(MONEY, { message: 'Enter a valid commission rate' })
  @Min(0, { message: 'Commission rate cannot be negative' })
  @Max(MAX_NAIRA, { message: 'Commission rate is too large' })
  rate?: number;

  @ApiPropertyOptional({
    enum: CommissionBaseEnum,
    example: CommissionBaseEnum.BOARD_BOOKING_AMOUNT,
    description:
      "BOARD_BOOKING_AMOUNT: the board's normal price × months. AMOUNT_AFTER_DISCOUNTS: what the booking costs after discounts.",
  })
  @IsOptional()
  @IsEnum(CommissionBaseEnum, {
    message: 'Select what the commission is calculated on',
  })
  calculatedOn?: CommissionBaseEnum;

  @ApiPropertyOptional({
    enum: CommissionScopeEnum,
    example: CommissionScopeEnum.ALL_BOOKINGS,
  })
  @IsOptional()
  @IsEnum(CommissionScopeEnum, {
    message: 'Select which bookings it applies to',
  })
  appliesTo?: CommissionScopeEnum;

  @ApiPropertyOptional({
    type: [String],
    example: ['6760c2a5f1d2a3b4c5d6e7f8'],
    description:
      'Media partner account ids (the partner _id from the Media Partners list). Needed when appliesTo is SELECTED_MEDIA_PARTNERS; replaces the whole list.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsMongoId({ each: true, message: 'Select valid media partners' })
  mediaPartnerIds?: string[];
}

/**
 * Commission Configuration > Referral Commission > Save changes, and the
 * Enable referral rewards toggle.
 */
export class UpdateReferralRewardDto {
  @ApiPropertyOptional({
    example: true,
    description: 'Enable referral rewards',
  })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({
    enum: AmountTypeEnum,
    example: AmountTypeEnum.PERCENTAGE,
  })
  @IsOptional()
  @IsEnum(AmountTypeEnum, { message: 'Select a reward type' })
  rewardType?: AmountTypeEnum;

  @ApiPropertyOptional({
    example: 5,
    description: 'PERCENTAGE: 0-100. FIXED: naira per reward.',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber(MONEY, { message: 'Enter a valid reward value' })
  @Min(0, { message: 'Reward value cannot be negative' })
  @Max(MAX_NAIRA, { message: 'Reward value is too large' })
  rewardValue?: number;

  @ApiPropertyOptional({
    enum: ReferralBaseEnum,
    example: ReferralBaseEnum.ELIGIBLE_BOOKING_AMOUNT,
    description:
      "Calculate percentage on. ELIGIBLE_BOOKING_AMOUNT: the paid order's bookings after discounts, without fees or VAT. PLATFORM_COMMISSION: the booking commission earned on that order.",
  })
  @IsOptional()
  @IsEnum(ReferralBaseEnum, {
    message: 'Select what the percentage is calculated on',
  })
  calculatedOn?: ReferralBaseEnum;

  @ApiPropertyOptional({
    enum: ReferralTriggerEnum,
    example: ReferralTriggerEnum.FIRST_PAID_BOOKING,
    description: 'When is the reward earned?',
  })
  @IsOptional()
  @IsEnum(ReferralTriggerEnum, { message: 'Select when the reward is earned' })
  earnedOn?: ReferralTriggerEnum;
}
