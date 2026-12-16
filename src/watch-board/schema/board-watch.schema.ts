import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { SchemaTypes, Types } from 'mongoose';

/**
 * A customer watching a board: "tell me when it is available". One record
 * per customer and board; unwatching (or an admin removing the customer
 * from the watch list) sets removedAt, and watching again clears it.
 */
@Schema({ timestamps: true })
export class BoardWatch {
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', required: true })
  user!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, ref: 'Billboard', required: true })
  billboard!: Types.ObjectId;

  /** When they (last) started watching. */
  @Prop({ type: Date, required: true })
  watchedAt!: Date;

  /** The last time they opened the board's details page while watching. */
  @Prop({ type: Date })
  lastViewedAt?: Date;

  @Prop({ type: Number, default: 0 })
  viewCount!: number;

  /** When the "board is available" email went out (or was not needed). */
  @Prop({ type: Date, default: null })
  notifiedAt!: Date | null;

  /** When an admin last nudged the customer about their watch list. */
  @Prop({ type: Date })
  nudgedAt?: Date;

  @Prop({ type: Date, default: null })
  removedAt!: Date | null;

  /** The admin who removed the customer from the watch list. */
  @Prop({ type: SchemaTypes.ObjectId })
  removedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const BoardWatchSchema = SchemaFactory.createForClass(BoardWatch);

BoardWatchSchema.index({ user: 1, billboard: 1 }, { unique: true });
BoardWatchSchema.index({ removedAt: 1, watchedAt: -1 });
BoardWatchSchema.index({ billboard: 1, removedAt: 1 });
