import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { OtpTypeEnum } from '../dto/otp.dto';

@Schema({ timestamps: true })
export class Otp {
  @Prop({ index: true, lowercase: true, trim: true })
  email: string;

  @Prop({ type: String, required: true, enum: OtpTypeEnum })
  type: OtpTypeEnum;

  @Prop({ required: true })
  code: string;

  @Prop()
  expirationDate: Date;

  /**
   * Reset tokens only: a SHA-256 of the token, so the token alone finds
   * its record (and the account's email) without being stored.
   */
  @Prop({ type: String })
  lookup?: string;

  /** Reset tokens only: which kind of account (customer, partner, admin). */
  @Prop({ type: String })
  audience?: string;
}

export const OtpSchema = SchemaFactory.createForClass(Otp);

OtpSchema.index({ lookup: 1 }, { unique: true, sparse: true });
