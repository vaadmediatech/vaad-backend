import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  QUOTE_MEDIA_TYPES,
  ServiceTypeEnum,
} from '../enum/service-request.enum';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Contact Details, on every Services form. */
export class ServiceContactDto {
  @ApiProperty({ example: 'John Doe' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter your name' })
  @MaxLength(120)
  name: string;

  @ApiProperty({ example: '08076354265', description: 'Phone/Whatsapp' })
  @Transform(trim)
  @IsString()
  @Matches(/^\+?[\d\s()-]{7,20}$/, {
    message: 'Enter a valid phone number',
  })
  phone: string;

  @ApiPropertyOptional({ example: 'Skyline' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  company?: string;

  @ApiProperty({ example: 'johndoe@company.com' })
  @Transform(trim)
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(254)
  email: string;
}

/** Get a Quick Quote on the Print, Television, Radio and Digital pages. */
export class CreateQuoteRequestDto {
  @ApiProperty({
    enum: QUOTE_MEDIA_TYPES,
    example: ServiceTypeEnum.PRINT,
    description: 'Media type: the page the form is on',
  })
  @IsIn(QUOTE_MEDIA_TYPES, {
    message: `mediaType must be one of ${QUOTE_MEDIA_TYPES.join(', ')}`,
  })
  mediaType: (typeof QUOTE_MEDIA_TYPES)[number];

  @ApiProperty({ example: 'Skyline', description: 'Brand/Company Name' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the brand or company name' })
  @MaxLength(120)
  brandName: string;

  @ApiPropertyOptional({ example: 'Lagos, Nigeria' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(300)
  companyAddress?: string;

  @ApiPropertyOptional({
    example: 'Sales',
    description: 'From GET /services/options campaignObjectives',
  })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(120)
  campaignObjective?: string;

  @ApiPropertyOptional({
    example: 'Below 1M',
    description: 'From GET /services/options campaignBudgets',
  })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  campaignBudget?: string;

  @ApiPropertyOptional({
    example: 'Within 2 weeks',
    description: 'From GET /services/options campaignTimings',
  })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  campaignTiming?: string;

  @ApiPropertyOptional({ example: 'Sales generation' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  desiredConsumerAction?: string;

  @ApiPropertyOptional({ example: 'Lagos', description: 'Location/Scope' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string;

  @ApiPropertyOptional({ example: 'Business owners' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  targetAudience?: string;

  @ApiPropertyOptional({ example: '2026-08-01', description: 'YYYY-MM-DD' })
  @IsOptional()
  @IsDateString({ strict: true })
  commencementDate?: string;

  @ApiPropertyOptional({ example: '10,000 store visits' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  deliverables?: string;

  @ApiPropertyOptional({
    example: '2 weeks',
    description: 'From GET /services/options campaignDurations',
  })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(60)
  campaignDuration?: string;

  @ApiPropertyOptional({ description: 'Campaign Details/Description' })
  @Transform(trim)
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  campaignDetails?: string;

  @ApiProperty({ type: ServiceContactDto })
  @ValidateNested()
  @Type(() => ServiceContactDto)
  contact: ServiceContactDto;
}

/** Request ARCON Vetting. */
export class CreateArconRequestDto {
  @ApiProperty({ example: 'Chivita Foods Nigeria Ltd' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the company or business name' })
  @MaxLength(120)
  companyName: string;

  @ApiProperty({ example: '12 Adeola Odeku Street, Victoria Island, Lagos' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the company address' })
  @MaxLength(300)
  companyAddress: string;

  @ApiProperty({
    example: 'Advertiser',
    description: 'From GET /services/options applicantTypes',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Choose the applicant type' })
  @MaxLength(60)
  applicantType: string;

  @ApiProperty({ example: 'Chivita Foods Nigeria Ltd' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the brand or product name' })
  @MaxLength(120)
  brandName: string;

  @ApiProperty({ example: 'Launch product' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the campaign title' })
  @MaxLength(200)
  campaignTitle: string;

  @ApiProperty({ example: '2026-10-01', description: 'YYYY-MM-DD' })
  @IsDateString({ strict: true })
  proposedStartDate: string;

  @ApiProperty({
    example: 'Outdoor advertising and billboards',
    description: 'From GET /services/options advertisingMediums',
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Choose the advertising medium' })
  @MaxLength(120)
  advertisingMedium: string;

  @ApiProperty({ example: true, description: 'ARCON Renewal: Yes is true' })
  @IsBoolean()
  arconRenewal: boolean;

  @ApiProperty({
    example: '2026-10-01',
    description: 'Campaign Duration, first day (YYYY-MM-DD)',
  })
  @IsDateString({ strict: true })
  campaignStartDate: string;

  @ApiProperty({
    example: '2026-11-12',
    description: 'Campaign Duration, last day (YYYY-MM-DD)',
  })
  @IsDateString({ strict: true })
  campaignEndDate: string;

  @ApiProperty({
    description:
      "Advertiser's authorization letter: fileUrl from POST /services/arcon-vetting/documents",
  })
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  authorizationLetterUrl: string;

  @ApiProperty({
    description:
      'Advertising artwork or creative material: fileUrl from POST /services/arcon-vetting/documents',
  })
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true })
  creativeMaterialUrl: string;

  @ApiProperty({ type: ServiceContactDto })
  @ValidateNested()
  @Type(() => ServiceContactDto)
  contact: ServiceContactDto;
}

/** Search and Filter on All services. */
export class ServiceRequestFilterDto {
  @ApiPropertyOptional({
    description: 'Name, email, company or brand',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ServiceTypeEnum })
  @IsOptional()
  @IsEnum(ServiceTypeEnum)
  serviceType?: ServiceTypeEnum;

  @ApiPropertyOptional({
    example: '2026-02-01',
    description: 'Sent on or after this Lagos day',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-02-28',
    description: 'Sent on or before this Lagos day',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  to?: string;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 10;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;
}
