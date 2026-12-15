import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { randomDigits } from '@app/util';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import {
  PaymentMethodEnum,
  RefundStatusEnum,
  TransactionRefundStatusEnum,
  TransactionStatusEnum,
} from '../enum/transaction.enum';

/** One refund of a paid transaction (full or partial). */
@Schema({ timestamps: true })
export class Refund {
  _id: Types.ObjectId;

  /** In naira. */
  @Prop({ required: true })
  amount: number;

  @Prop()
  reason?: string;

  @Prop({
    type: String,
    enum: RefundStatusEnum,
    default: RefundStatusEnum.PENDING,
  })
  status: RefundStatusEnum;

  /** Paystack's refund id. */
  @Prop()
  paystackId?: number;

  /** Why it failed, from Paystack. */
  @Prop()
  failureReason?: string;

  @Prop()
  processedAt?: Date;

  /** The admin who started it. */
  @Prop({ type: SchemaTypes.ObjectId })
  initiatedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}
export const RefundSchema = SchemaFactory.createForClass(Refund);

/**
 * One Paystack payment attempt for an order. Made Pending when a payment
 * link is created, then settled by verify or the webhook.
 */
@Schema({ timestamps: true })
export class Transaction {
  /** What the admin sees as Transaction ID. */
  @Prop({ default: () => randomDigits(8, 'TXN-'), unique: true })
  reference: string;

  /** The reference Paystack knows the payment by. */
  @Prop({ required: true, unique: true })
  paymentReference: string;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Order', required: true })
  order: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  user: Types.ObjectId;

  /** In naira. */
  @Prop({ required: true })
  amount: number;

  @Prop({ default: 'NGN' })
  currency: string;

  @Prop({
    type: String,
    enum: TransactionStatusEnum,
    default: TransactionStatusEnum.PENDING,
  })
  status: TransactionStatusEnum;

  /** Set once Paystack says how the customer paid. */
  @Prop({ type: String, enum: PaymentMethodEnum })
  method?: PaymentMethodEnum;

  @Prop()
  paidAt?: Date;

  /** Paystack's own transaction id. */
  @Prop()
  paystackId?: number;

  /** Paystack's message, or why we failed it. */
  @Prop()
  gatewayResponse?: string;

  /** Naira returned to the customer so far (processed refunds only). */
  @Prop({ default: 0 })
  refundedAmount: number;

  @Prop({ type: String, enum: TransactionRefundStatusEnum })
  refundStatus?: TransactionRefundStatusEnum;

  @Prop({ type: [RefundSchema], default: [] })
  refunds: Refund[];

  createdAt?: Date;
  updatedAt?: Date;
}

export type TransactionDocument = HydratedDocument<Transaction>;
export const TransactionSchema = SchemaFactory.createForClass(Transaction);
TransactionSchema.index({ order: 1, status: 1 });
TransactionSchema.index({ status: 1, createdAt: -1 });
