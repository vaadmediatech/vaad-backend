import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import { MediaPartner } from '../../media-partner/schema/media-partner.schema';

@Schema({ timestamps: true })
export class MediaPartnerId {
  @Prop({ type: String, required: true, trim: true, uppercase: true })
  code!: string;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: MediaPartner.name,
    default: null,
  })
  mediaPartnerId!: Types.ObjectId | null;
}

export const MediaPartnerIdSchema =
  SchemaFactory.createForClass(MediaPartnerId);

MediaPartnerIdSchema.index({ code: 1 }, { unique: true });
