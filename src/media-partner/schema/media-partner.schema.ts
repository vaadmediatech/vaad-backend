import { transform } from '@app/util/general/function/pascal-case.function';
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { UserStatusEnum } from 'src/users/dto/user.dto';
import {
  PartnerLocationEnum,
  PartnerVerificationStatusEnum,
} from '../enum/partner-onboarding.enum';

/** A contact person (sign-up step 2). */
@Schema({ _id: false })
export class PartnerContact {
  @Prop({ trim: true })
  fullName: string;

  @Prop({ trim: true })
  designation: string;

  @Prop({ trim: true })
  phoneNumber: string;

  @Prop({ trim: true, lowercase: true })
  email: string;
}
export const PartnerContactSchema =
  SchemaFactory.createForClass(PartnerContact);

/** Business registration documents (sign-up step 1); each a stored file URL. */
@Schema({ _id: false })
export class PartnerDocuments {
  @Prop()
  cacCertificate?: string;

  @Prop()
  vatCertificate?: string;

  @Prop()
  ssaaLicense?: string;
}
export const PartnerDocumentsSchema =
  SchemaFactory.createForClass(PartnerDocuments);

@Schema({ timestamps: true })
export class MediaPartner {
  @Prop({ uppercase: true, trim: true })
  partnerId: string;

  @Prop({ transform })
  fullName: string;

  @Prop({
    required: true,
    unique: true,
    index: true,
    lowercase: true,
    trim: true,
  })
  email: string;

  @Prop({ transform })
  address: string;

  @Prop({ transform })
  state: string;

  @Prop({ transform })
  city: string;

  @Prop({ transform })
  country: string;

  @Prop({ transform })
  businessName: string;

  @Prop()
  logo: string;

  @Prop()
  termsAndConditions: boolean;

  @Prop({
    type: String,
    enum: UserStatusEnum,
    default: UserStatusEnum.AWAITING_EMAIL_VERIFICATION,
  })
  status: UserStatusEnum;

  @Prop({ default: null })
  deletedAt: Date;

  /* ---- Registration (sign-up steps 1-3) ---- */

  @Prop({ type: PartnerDocumentsSchema, default: () => ({}) })
  documents?: PartnerDocuments;

  @Prop({ type: PartnerContactSchema })
  primaryContact?: PartnerContact;

  @Prop({ type: PartnerContactSchema })
  secondaryContact?: PartnerContact;

  @Prop({ type: [String], enum: PartnerLocationEnum, default: undefined })
  locations?: PartnerLocationEnum[];

  /** The typed city when locations has OTHER. */
  @Prop({ trim: true })
  otherLocation?: string;

  /**
   * Unset for partners from before self sign-up (admin-made): they count
   * as APPROVED.
   */
  @Prop({ type: String, enum: PartnerVerificationStatusEnum })
  verificationStatus?: PartnerVerificationStatusEnum;

  /** Why the registration was rejected. */
  @Prop()
  verificationNote?: string;

  @Prop()
  submittedAt?: Date;

  @Prop()
  verifiedAt?: Date;

  @Prop({ type: SchemaTypes.ObjectId })
  verifiedBy?: Types.ObjectId;

  @Prop()
  termsAcceptedAt?: Date;

  createdAt?: Date;
  updatedAt?: Date;
}

export type MediaPartnerDocument = HydratedDocument<MediaPartner>;

export const MediaPartnerSchema = SchemaFactory.createForClass(MediaPartner);
