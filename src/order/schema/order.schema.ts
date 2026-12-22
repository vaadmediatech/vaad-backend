import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes } from 'mongoose';
import { randomDigits } from '@app/util';
import { PaymentStatusEnum, PaymentType } from '../enum/payment.enum';
import { Booking } from '../schema/booking.schema';
import { FeePayerEnum } from 'src/pricing/enum/pricing.enum';

@Schema({ _id: false })
export class OrderBankAccount {
  @Prop({ required: true })
  reference: string;

  @Prop({ required: true })
  bankName: string;

  @Prop({ required: true })
  accountName: string;

  @Prop({ required: true })
  accountNumber: string;

  @Prop({ required: true })
  expiresAt: Date;
}

export const OrderBankAccountSchema =
  SchemaFactory.createForClass(OrderBankAccount);

@Schema({ timestamps: true })
export class Order {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  userId: string;

  @Prop({ default: () => randomDigits(14, 'INV-') })
  reference: string;

  @Prop({ default: () => randomDigits(4, 'VAAD-BK-') })
  bookingRef: string;

  @Prop({ type: [Booking], required: true })
  bookings: Booking[];

  /** What is charged: subtotal + serviceFee + vat. */
  @Prop({ required: true })
  totalAmount: number;

  /** Naira refunded so far; revenue counts totalAmount minus this. */
  @Prop({ default: 0 })
  refundedAmount?: number;

  /** The bookings' amounts added up. */
  @Prop()
  subtotal?: number;

  /**
   * The checkout fee the customer pays (Payment & Checkout Fees, as set
   * when the order was placed); 0 when the platform absorbs it.
   */
  @Prop()
  serviceFee?: number;

  /** Who paid the checkout fee: CUSTOMER or PLATFORM. */
  @Prop({ type: String, enum: FeePayerEnum })
  serviceFeePaidBy?: FeePayerEnum;

  /** The checkout fee the platform absorbed (not charged to the customer). */
  @Prop()
  absorbedServiceFee?: number;

  /** VAT_RATE of the subtotal. */
  @Prop()
  vat?: number;

  @Prop()
  coupon: string;

  @Prop()
  discount: string;

  @Prop()
  paymentLink: string;

  /**
   * The Paystack reference of the latest payment link. Pay Now uses the
   * order's reference; each Resume & Pay makes a new one, since Paystack
   * accepts a reference only once.
   */
  @Prop()
  paymentReference?: string;

  @Prop({ type: OrderBankAccountSchema })
  bankAccount?: OrderBankAccount;

  @Prop({
    type: String,
    enum: PaymentType,
    required: true,
  })
  paymentType: PaymentType;

  @Prop({
    type: String,
    enum: PaymentStatusEnum,
    default: PaymentStatusEnum.INITIATED,
  })
  status: PaymentStatusEnum;

  @Prop()
  brandName: string;

  @Prop()
  industry: string;

  @Prop()
  campaignObjective: string;

  @Prop()
  additionalInfo: string;

  @Prop({ type: [String] })
  documents: string[];

  @Prop()
  couponCode: string;

  @Prop()
  acceptTermsAndConditions: boolean;
}

export const OrderSchema = SchemaFactory.createForClass(Order);
