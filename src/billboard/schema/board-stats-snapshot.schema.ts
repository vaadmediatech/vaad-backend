import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema()
export class BoardStatsSnapshot {
  @Prop({ type: String, required: true })
  _id!: string;

  @Prop({ type: Date, required: true })
  capturedAt!: Date;

  @Prop({ type: Number, required: true })
  total!: number;

  @Prop({ type: Number, required: true })
  available!: number;

  /** Missing on snapshots taken before these were counted. */
  @Prop({ type: Number })
  reserved?: number;

  @Prop({ type: Number })
  live?: number;
}

export const BoardStatsSnapshotSchema =
  SchemaFactory.createForClass(BoardStatsSnapshot);
