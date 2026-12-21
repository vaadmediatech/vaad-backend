import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import { transform } from '@app/util/general/function/pascal-case.function';
import {
  BillBoardApprovalEnum,
  BillBoardFormatEnum,
  BillBoardIlluminationEnum,
  BillBoardOrientationEnum,
  BillBoardStatusEnum,
  BillBoardVisibilityEnum,
  BillboardMediaTypeEnum,
  BillboardPrintProductType,
} from '../enum/billboard.enum';

@Schema({ timestamps: true })
export class Billboard {
  @Prop({ type: String, trim: true, uppercase: true })
  partnerId?: string;

  @Prop({ type: Date, default: () => new Date() })
  availableDate!: Date;

  @Prop({ type: String, required: true })
  mediaType!: BillboardMediaTypeEnum;

  @Prop({ type: String, trim: true })
  productType?: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Discount' })
  discountId?: Types.ObjectId;

  @Prop({ type: String })
  printProductType?: BillboardPrintProductType;

  @Prop({ type: String })
  orientation?: BillBoardOrientationEnum;

  @Prop({ type: String })
  visibility?: BillBoardVisibilityEnum;

  @Prop({ type: String, required: true })
  illumination!: BillBoardIlluminationEnum;

  @Prop({ type: String, required: true })
  format!: BillBoardFormatEnum;

  @Prop({ type: String, trim: true })
  description?: string;

  @Prop({ type: String, transform })
  locationAddress?: string;

  @Prop({ type: String, transform })
  landmark?: string;

  @Prop({ type: String, transform })
  city?: string;

  @Prop({ type: String, transform })
  state?: string;

  @Prop({ type: String, default: 'meters' })
  dimension!: string;

  @Prop({ type: Number, required: true })
  height!: number;

  @Prop({ type: Number })
  width?: number;

  @Prop({ type: String })
  size?: string;

  @Prop({ type: Number, required: true })
  price!: number;

  @Prop({ type: [String], default: [] })
  photos!: string[];

  @Prop({ type: String, default: BillBoardApprovalEnum.DECLINED })
  approvalStatus!: BillBoardApprovalEnum;

  @Prop({ type: String, enum: Object.values(BillBoardStatusEnum) })
  status?: BillBoardStatusEnum;

  /**
   * The Status dropdown on the admin Boards table. RESERVED, LIVE and
   * UNAVAILABLE take the board off the market; unset (Available) means it
   * follows availableDate. The older status field above is not used.
   */
  @Prop({ type: String, enum: Object.values(BillBoardStatusEnum) })
  adminStatus?: BillBoardStatusEnum;

  @Prop({ type: Date })
  adminStatusAt?: Date;

  /** The last Review board decision: its note, when, and which admin. */
  @Prop({ type: String, trim: true })
  reviewNote?: string;

  @Prop({ type: Date })
  reviewedAt?: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Admin' })
  reviewedBy?: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  hotDeal!: boolean;

  @Prop({ type: Number, default: 5 })
  rating!: number;

  @Prop({ type: Boolean })
  favorite?: boolean;

  @Prop({ type: [String], default: [] })
  features!: string[];
}

export const BillboardSchema = SchemaFactory.createForClass(Billboard);
