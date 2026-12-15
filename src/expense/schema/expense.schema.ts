import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { randomDigits } from '@app/util';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { ExpensePaymentMethodEnum } from '../enum/expense.enum';

/** Money VAAD paid out, e.g. to a media partner for a board. */
@Schema({ timestamps: true })
export class Expense {
  /** What the table shows in the Expense column. */
  @Prop({ default: () => randomDigits(8, 'EXP-'), unique: true })
  reference: string;

  @Prop({ required: true, trim: true })
  title: string;

  /** Set when Paid To is a media partner. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'MediaPartner' })
  mediaPartner?: Types.ObjectId;

  /** Who was paid, as shown; kept even if the partner is removed. */
  @Prop({ required: true, trim: true })
  vendorName: string;

  /** The day it was paid (start of that day, Lagos time). */
  @Prop({ required: true })
  transactionDate: Date;

  @Prop({ type: String, enum: ExpensePaymentMethodEnum, required: true })
  paymentMethod: ExpensePaymentMethodEnum;

  /** In naira. */
  @Prop({ required: true })
  amount: number;

  @Prop({ trim: true })
  paymentReference?: string;

  @Prop({ trim: true })
  description?: string;

  /** The uploaded receipt or proof of payment. */
  @Prop()
  receiptUrl?: string;

  /** The admin who recorded it. */
  @Prop({ type: SchemaTypes.ObjectId })
  recordedBy?: Types.ObjectId;

  /** Set when deleted; deleted expenses are kept but hidden. */
  @Prop()
  deletedAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export type ExpenseDocument = HydratedDocument<Expense>;
export const ExpenseSchema = SchemaFactory.createForClass(Expense);
ExpenseSchema.index({ deletedAt: 1, transactionDate: -1 });
ExpenseSchema.index({ mediaPartner: 1 });
