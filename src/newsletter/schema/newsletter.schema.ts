import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ timestamps: true })
export class Newsletter {
  @Prop({
    required: true,
    index: true,
    lowercase: true,
    trim: true,
  })
  email: string;

  /** false once they unsubscribe: shown as Expired on the admin page. */
  @Prop({ default: true })
  active: boolean;

  /** When they last subscribed (Date Subscribed); joining again resets it. */
  @Prop({ index: true })
  subscribedAt?: Date;

  /** When they last unsubscribed; kept if they subscribe again. */
  @Prop()
  unsubscribedAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export const NewsletterSchema = SchemaFactory.createForClass(Newsletter);
