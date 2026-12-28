import { Type } from 'class-transformer';
import { PaymentType } from '../enum/payment.enum';
import {
  BookingCancellationReasonEnum,
  DeploymentStatusEnum,
  OrderStatusEnum,
} from '../enum/order.enum';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  Matches,
  MaxLength,
  ValidateIf,
  Equals,
  IsArray,
  ArrayNotEmpty,
  ValidateNested,
  IsMongoId,
  IsEnum,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  IsUrl,
} from 'class-validator';

export class OrderItemDTO {
  @ApiProperty({ example: 2, description: 'How many months to book' })
  @IsNumber()
  @IsPositive()
  @IsNotEmpty()
  durationInMonths: number;

  @ApiProperty({ example: '6b17e224c627eefe2f48d638' })
  @IsString()
  @IsNotEmpty()
  @IsMongoId()
  billboardId: string;

  @ApiPropertyOptional({
    example: '2027-06-01',
    description:
      'First day of the campaign (YYYY-MM-DD, Lagos). Optional in the cart; required to book.',
  })
  @IsDateString()
  @IsOptional()
  startDate: Date;
}

/**
 * Where Paystack sends the customer after checkout. Both must be pages on
 * our frontends (CORS_ALLOWED_ORIGINS).
 */
export class PaymentUrlsDTO {
  @ApiPropertyOptional({
    example: 'https://app.vaad.ng/payment/callback',
    description:
      "Where Paystack sends the customer after paying (Paystack's callback_url). Paystack adds ?reference=...&trxref=...; call GET /payments/verify?reference=<reference> from that page. Defaults to PAYSTACK_CALLBACK_URL. Must be a page on one of our frontends.",
  })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_tld: false })
  redirect_url?: string;

  @ApiPropertyOptional({
    example: 'https://app.vaad.ng/checkout',
    description:
      'Where Paystack sends the customer if they cancel on the checkout page (sent as metadata.cancel_action). Without it Paystack shows no way back. Must be a page on one of our frontends.',
  })
  @IsOptional()
  @IsUrl({ protocols: ['http', 'https'], require_tld: false })
  cancel_url?: string;
}

export class CreateOrderPaymentDTO extends PaymentUrlsDTO {
  @ApiProperty({ type: [OrderItemDTO] })
  @IsArray()
  @IsNotEmpty()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDTO)
  orderItems: OrderItemDTO[];

  @ApiProperty({ example: 'VAAD Limited' })
  @IsString()
  brandName: string;

  @ApiProperty({ example: 'Media' })
  @IsString()
  industry: string;

  @ApiProperty({ example: 'Brand awareness' })
  @IsString()
  campaignObjective: string;

  @ApiPropertyOptional({ example: 'Please use the night-time artwork' })
  @IsOptional()
  @IsString()
  additionalInfo?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Artwork: fileUrl values from POST /files/uploads (show previewUrl on the form). Saved as plain links; order responses return them signed for 1 hour. Signed links sent back are saved as plain links.',
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  documents?: string[];

  @ApiPropertyOptional({
    description: 'Saved with the order; not applied to the price yet.',
  })
  @IsOptional()
  @IsString()
  couponCode?: string;

  @ApiProperty({
    enum: PaymentType,
    description:
      'PAY_LATER saves the booking without payment (pay later with POST /orders/{id}/pay). CONFIRMED (pay now) also returns a Paystack paymentLink.',
  })
  @IsString()
  @IsNotEmpty()
  @IsEnum(PaymentType)
  paymentType: PaymentType;

  @ApiProperty({ example: true, description: 'Must be true to book.' })
  @Equals(true, { message: 'You must accept the terms and conditions' })
  acceptTermsAndConditions: boolean;
}

/** The boards for the Booking Summary page, from the cart or Book Now. */
export class BookingSummaryDTO {
  @ApiProperty({ type: [OrderItemDTO] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDTO)
  orderItems: OrderItemDTO[];
}

/** Changing a cart item from the cart: send only what changed. */
export class UpdateCartItemDTO {
  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  durationInMonths?: number;

  @ApiPropertyOptional({ example: '2027-07-01' })
  @IsOptional()
  @IsDateString()
  startDate?: Date;
}

export class PaginationFilter {
  @ApiProperty()
  @IsOptional()
  limit: number = 10;

  @ApiProperty()
  @IsOptional()
  page: number = 1;
}

export class UpdateDeploymentStatusDTO {
  @ApiProperty({ enum: DeploymentStatusEnum })
  @IsEnum(DeploymentStatusEnum)
  deploymentStatus: DeploymentStatusEnum;
}

/** Cancel Booking dialog. CUSTOM needs a note (the typed reason). */
export class CancelBookingDTO {
  @ApiProperty({
    enum: BookingCancellationReasonEnum,
    description: 'From GET /orders/admins/bookings/cancellation-reasons',
  })
  @IsEnum(BookingCancellationReasonEnum)
  reason: BookingCancellationReasonEnum;

  @ApiPropertyOptional({
    example: 'Brand moved the campaign to Q2',
    description: 'Required for CUSTOM (the typed reason); optional otherwise',
  })
  @ValidateIf(
    (dto: CancelBookingDTO) =>
      dto.reason === BookingCancellationReasonEnum.CUSTOM ||
      dto.note !== undefined,
  )
  @IsString()
  @Matches(/\S/, { message: 'Write a reason for cancellation' })
  @MaxLength(500)
  note?: string;
}

export class UpdateBookingStatusDTO {
  @ApiProperty({ enum: OrderStatusEnum })
  @IsEnum(OrderStatusEnum)
  status: OrderStatusEnum;
}
