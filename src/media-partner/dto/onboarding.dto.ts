import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Equals,
  IsArray,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  DocumentRejectionReasonEnum,
  PartnerFileKindEnum,
  PartnerLocationEnum,
  PartnerVerificationStatusEnum,
} from '../enum/partner-onboarding.enum';

const fileUrl = (example: string, what: string) =>
  ApiPropertyOptional({
    example,
    nullable: true,
    description: `${what}: fileUrl from POST /media-partners/me/files. null removes it (the bin icon); leave it out to keep it.`,
  });

/** Upload one file for the registration (form field "file"). */
export class PartnerFileDto {
  @ApiProperty({
    enum: PartnerFileKindEnum,
    description:
      'LOGO: JPG or PNG, 5 MB at most. The documents: PDF, DOC, DOCX, JPG or PNG, 10 MB at most.',
  })
  @IsEnum(PartnerFileKindEnum)
  kind: PartnerFileKindEnum;
}

/** Step 1: Tell us about your business. Send only what changed. */
export class PartnerBusinessDto {
  @ApiPropertyOptional({ example: 'Skyline Media Ltd' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  businessName?: string;

  @ApiPropertyOptional({ example: 'Outdoor Media Agency' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  businessType?: string;

  @ApiPropertyOptional({ example: '12 Palmview Estate, Lekki, Lagos' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address?: string;

  @fileUrl(
    'https://bucket.s3.amazonaws.com/image/png/x-logo.png',
    'Business logo',
  )
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @IsUrl({ require_protocol: true })
  logoUrl?: string | null;

  @fileUrl(
    'https://bucket.s3.amazonaws.com/application/pdf/x-cac.pdf',
    'CAC Certificate',
  )
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @IsUrl({ require_protocol: true })
  cacCertificateUrl?: string | null;

  @fileUrl(
    'https://bucket.s3.amazonaws.com/application/pdf/x-vat.pdf',
    'VAT Registration Certificate',
  )
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @IsUrl({ require_protocol: true })
  vatCertificateUrl?: string | null;

  @fileUrl(
    'https://bucket.s3.amazonaws.com/application/pdf/x-ssaa.pdf',
    'State Signage and Advertisement Agencies Licence',
  )
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @IsUrl({ require_protocol: true })
  ssaaLicenseUrl?: string | null;
}

export class PartnerContactDto {
  @ApiProperty({ example: 'John Doe' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  fullName: string;

  @ApiProperty({ example: 'Manager' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  designation: string;

  @ApiProperty({ example: '+2349086377356' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  phoneNumber: string;

  @ApiProperty({ example: 'johndoe@company.com' })
  @IsEmail()
  email: string;
}

/** Step 2: Contact Persons. Primary is needed to submit; secondary is optional. */
export class PartnerContactsDto {
  @ApiPropertyOptional({ type: PartnerContactDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PartnerContactDto)
  primaryContact?: PartnerContactDto;

  @ApiPropertyOptional({
    type: PartnerContactDto,
    nullable: true,
    description: 'null removes it',
  })
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @ValidateNested()
  @Type(() => PartnerContactDto)
  secondaryContact?: PartnerContactDto | null;
}

/** Step 3: Where are your billboards located? */
export class PartnerLocationsDto {
  @ApiProperty({
    enum: PartnerLocationEnum,
    isArray: true,
    example: ['LAGOS', 'OTHER'],
  })
  @IsArray()
  @IsEnum(PartnerLocationEnum, { each: true })
  locations: PartnerLocationEnum[];

  @ApiPropertyOptional({
    example: 'Ibadan',
    description: 'Needed when locations has OTHER',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  otherLocation?: string;
}

/** Submit: agree to the Terms and Conditions and Media Partner Policy. */
export class SubmitRegistrationDto {
  @ApiProperty({ example: true })
  @Equals(true, {
    message:
      'Agree to the Terms and Conditions and Media Partner Policy to submit',
  })
  acceptTerms: boolean;
}

/** Admin: approve or reject a submitted registration. */
export class VerifyPartnerDto {
  @ApiProperty({
    enum: [
      PartnerVerificationStatusEnum.APPROVED,
      PartnerVerificationStatusEnum.REJECTED,
    ],
  })
  @IsIn([
    PartnerVerificationStatusEnum.APPROVED,
    PartnerVerificationStatusEnum.REJECTED,
  ])
  status:
    | PartnerVerificationStatusEnum.APPROVED
    | PartnerVerificationStatusEnum.REJECTED;

  @ApiPropertyOptional({
    example:
      'The CAC certificate is not readable. Please upload a clearer copy.',
    description:
      'Rejecting: a message for the partner. Optional when at least one document is rejected (their reasons are sent); otherwise needed.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

/** Admin: Approve or Reject one document (the document dialog). */
export class ReviewDocumentDto {
  @ApiProperty({
    enum: [
      PartnerVerificationStatusEnum.APPROVED,
      PartnerVerificationStatusEnum.REJECTED,
    ],
  })
  @IsIn([
    PartnerVerificationStatusEnum.APPROVED,
    PartnerVerificationStatusEnum.REJECTED,
  ])
  status:
    | PartnerVerificationStatusEnum.APPROVED
    | PartnerVerificationStatusEnum.REJECTED;

  @ApiPropertyOptional({
    enum: DocumentRejectionReasonEnum,
    description: 'Needed when rejecting. OTHER needs note.',
  })
  @ValidateIf(
    (o: ReviewDocumentDto) =>
      o.status === PartnerVerificationStatusEnum.REJECTED,
  )
  @IsEnum(DocumentRejectionReasonEnum, {
    message: 'Select a reason for rejecting this document',
  })
  reason?: DocumentRejectionReasonEnum;

  @ApiPropertyOptional({
    example: 'The certificate number is cut off at the bottom.',
    description: 'Needed when reason is OTHER',
  })
  @ValidateIf(
    (o: ReviewDocumentDto) =>
      o.status === PartnerVerificationStatusEnum.REJECTED &&
      o.reason === DocumentRejectionReasonEnum.OTHER,
  )
  @IsString()
  @IsNotEmpty({ message: 'Provide a reason for rejecting this document' })
  @MaxLength(500)
  note?: string;
}

/** Admin: the registrations list. */
export class PartnerRegistrationFilterDto {
  @ApiPropertyOptional({
    enum: PartnerVerificationStatusEnum,
    description: 'Default PENDING (waiting for review)',
  })
  @IsOptional()
  @IsEnum(PartnerVerificationStatusEnum)
  status?: PartnerVerificationStatusEnum;
}
