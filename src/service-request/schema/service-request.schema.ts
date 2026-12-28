import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';
import { ServiceTypeEnum } from '../enum/service-request.enum';

/** Contact Details, on every form. */
@Schema({ _id: false })
export class ServiceContact {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, trim: true })
  phone: string;

  @Prop({ trim: true })
  company?: string;

  @Prop({ required: true, trim: true, lowercase: true })
  email: string;
}
const ServiceContactSchema = SchemaFactory.createForClass(ServiceContact);

/** Get a Quick Quote (Print, Television, Radio, Digital Marketing). */
@Schema({ _id: false })
export class QuoteDetails {
  @Prop({ required: true, trim: true })
  brandName: string;

  @Prop({ trim: true })
  companyAddress?: string;

  @Prop({ trim: true })
  campaignObjective?: string;

  @Prop({ trim: true })
  campaignBudget?: string;

  @Prop({ trim: true })
  campaignTiming?: string;

  @Prop({ trim: true })
  desiredConsumerAction?: string;

  @Prop({ trim: true })
  location?: string;

  @Prop({ trim: true })
  targetAudience?: string;

  @Prop()
  commencementDate?: Date;

  @Prop({ trim: true })
  deliverables?: string;

  @Prop({ trim: true })
  campaignDuration?: string;

  @Prop({ trim: true })
  campaignDetails?: string;
}
const QuoteDetailsSchema = SchemaFactory.createForClass(QuoteDetails);

/** Request ARCON Vetting. */
@Schema({ _id: false })
export class ArconDetails {
  @Prop({ required: true, trim: true })
  companyName: string;

  @Prop({ required: true, trim: true })
  companyAddress: string;

  @Prop({ required: true, trim: true })
  applicantType: string;

  @Prop({ required: true, trim: true })
  brandName: string;

  @Prop({ required: true, trim: true })
  campaignTitle: string;

  @Prop({ required: true })
  proposedStartDate: Date;

  @Prop({ required: true, trim: true })
  advertisingMedium: string;

  @Prop({ required: true })
  arconRenewal: boolean;

  /** Campaign Duration, from and to (Lagos days). */
  @Prop({ required: true })
  campaignStartDate: Date;

  @Prop({ required: true })
  campaignEndDate: Date;

  /** Plain bucket URLs; responses sign them. */
  @Prop({ required: true })
  authorizationLetterUrl: string;

  @Prop({ required: true })
  creativeMaterialUrl: string;
}
const ArconDetailsSchema = SchemaFactory.createForClass(ArconDetails);

/**
 * One form sent from a Services page of the web app: a quote request for
 * Print, Television, Radio or Digital Marketing (quote is set), or an ARCON
 * vetting request (arcon is set).
 */
@Schema({ timestamps: true })
export class ServiceRequest {
  @Prop({ type: String, enum: ServiceTypeEnum, required: true })
  serviceType: ServiceTypeEnum;

  @Prop({ type: ServiceContactSchema, required: true })
  contact: ServiceContact;

  @Prop({ type: QuoteDetailsSchema })
  quote?: QuoteDetails;

  @Prop({ type: ArconDetailsSchema })
  arcon?: ArconDetails;

  /** The customer, when they were signed in. */
  @Prop({ type: SchemaTypes.ObjectId, ref: 'User', index: true })
  user?: Types.ObjectId;

  createdAt: Date;
  updatedAt: Date;
}

export type ServiceRequestDocument = HydratedDocument<ServiceRequest>;
export const ServiceRequestSchema =
  SchemaFactory.createForClass(ServiceRequest);
ServiceRequestSchema.index({ createdAt: -1 });
ServiceRequestSchema.index({ serviceType: 1, createdAt: -1 });
