import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

/** Who added a campaign image, and so which section of the report shows it. */
export enum CampaignImageSourceEnum {
  /** Campaign Images, uploaded by a VAAD admin. */
  ADMIN = 'ADMIN',
  /** Media Partner Campaign Report, uploaded by the board's partner. */
  MEDIA_PARTNER = 'MEDIA_PARTNER',
}

/**
 * One photo of a running campaign, for the Campaign Report. Images added
 * together share the note written for them.
 */
@Schema({ timestamps: true })
export class CampaignImage {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'Booking', required: true })
  booking: Types.ObjectId;

  /** The stored object's URL in our bucket (signed when read). */
  @Prop({ required: true })
  url: string;

  /** The upload's Additional Information. */
  @Prop()
  note?: string;

  @Prop({ type: String, enum: CampaignImageSourceEnum, required: true })
  source: CampaignImageSourceEnum;

  /** The admin or partner who added it. */
  @Prop({ type: SchemaTypes.ObjectId })
  uploadedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export type CampaignImageDocument = HydratedDocument<CampaignImage>;
export const CampaignImageSchema = SchemaFactory.createForClass(CampaignImage);
CampaignImageSchema.index({ booking: 1, source: 1, createdAt: 1 });
