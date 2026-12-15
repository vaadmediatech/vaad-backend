import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** The dashboard's figures as they stood one day; _id is YYYY-MM-DD in Lagos. */
@Schema()
export class DashboardSnapshot {
  @Prop({ type: String, required: true })
  _id!: string;

  @Prop({ type: Date, required: true })
  capturedAt!: Date;

  @Prop({ type: Number, required: true })
  activeCampaigns!: number;

  @Prop({ type: Number, required: true })
  pendingBookings!: number;

  @Prop({ type: Number, required: true })
  revenue!: number;
}

export const DashboardSnapshotSchema =
  SchemaFactory.createForClass(DashboardSnapshot);
