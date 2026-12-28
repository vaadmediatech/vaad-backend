import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsDefined,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  BillBoardFormatEnum,
  BillBoardIlluminationEnum,
  BillBoardStatusEnum,
  BillboardLandmark,
  BillboardMediaTypeEnum,
  BillboardPrintProductType,
  BillboardServiceCategory,
} from '../enum/billboard.enum';

/** Values for the results page's Availability filter. */
export const BOARD_AVAILABILITY_FILTERS = [
  BillBoardStatusEnum.AVAILABLE,
  BillBoardStatusEnum.UNAVAILABLE,
] as const;

export type BoardAvailabilityFilter =
  (typeof BOARD_AVAILABILITY_FILTERS)[number];

/** The admin Boards table's All Status dropdown. */
export const BOARD_STATUS_FILTERS = [
  'pending',
  BillBoardStatusEnum.AVAILABLE,
  BillBoardStatusEnum.RESERVED,
  BillBoardStatusEnum.LIVE,
  BillBoardStatusEnum.UNAVAILABLE,
] as const;

export type BoardStatusFilter = (typeof BOARD_STATUS_FILTERS)[number];

export enum BillboardAvailability {
  NOW = 'NOW',
  LATER = 'LATER',
}

export class CreateAdminBillboardDto {
  @ApiProperty({ example: 'VAAD-MP-0049' })
  @IsString()
  @Matches(/\S/, { message: 'partnerId must not be blank' })
  partnerId!: string;

  @ApiProperty({ enum: BillboardAvailability })
  @IsEnum(BillboardAvailability)
  availability!: BillboardAvailability;

  @ApiPropertyOptional({
    description: 'Required for LATER. Send a timestamp with a timezone.',
    example: '2026-12-15T00:00:00+01:00',
  })
  @ValidateIf(
    (dto: CreateAdminBillboardDto) =>
      dto.availability === BillboardAvailability.LATER ||
      dto.availableDate !== undefined,
  )
  @IsDefined({ message: 'availableDate is required for LATER' })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/, {
    message: 'availableDate must include a time and timezone',
  })
  availableDate?: string;

  @ApiProperty({ enum: BillboardMediaTypeEnum })
  @IsEnum(BillboardMediaTypeEnum)
  mediaType!: BillboardMediaTypeEnum;

  @ApiProperty({ example: '48 Sheet' })
  @IsString()
  @Matches(/\S/, { message: 'productType must not be blank' })
  productType!: string;

  @ApiProperty({ example: 250000 })
  @IsNumber()
  @IsPositive()
  price!: number;

  @ApiProperty({ example: 'Allen Avenue, Ikeja' })
  @IsString()
  @Matches(/\S/, { message: 'locationAddress must not be blank' })
  locationAddress!: string;

  @ApiProperty({
    enum: BillboardLandmark,
    example: BillboardLandmark.NationalTheatreLagos,
    description: 'One of the landmarks from GET /billboards/assets',
  })
  @IsEnum(BillboardLandmark, {
    message: 'landmark must be one of the landmarks from /billboards/assets',
  })
  landmark!: BillboardLandmark;

  @ApiProperty({ enum: BillBoardIlluminationEnum })
  @IsEnum(BillBoardIlluminationEnum)
  illumination!: BillBoardIlluminationEnum;

  @ApiProperty({ enum: BillBoardFormatEnum })
  @IsEnum(BillBoardFormatEnum)
  format!: BillBoardFormatEnum;

  @ApiProperty({ example: 'Ikeja' })
  @IsString()
  @Matches(/\S/, { message: 'city must not be blank' })
  city!: string;

  @ApiProperty({ example: 'Lagos' })
  @IsString()
  @Matches(/\S/, { message: 'state must not be blank' })
  state!: string;

  @ApiProperty({ description: 'Width in feet', example: 20 })
  @IsNumber()
  @IsPositive()
  width!: number;

  @ApiProperty({ description: 'Height in feet', example: 10 })
  @IsNumber()
  @IsPositive()
  height!: number;

  @ApiPropertyOptional({
    example: '6b17f0943fcafabedd839cb5',
    description: 'A discount id from the Discounts page, to apply to the board',
  })
  @IsOptional()
  @IsMongoId()
  discountId?: string;

  @ApiPropertyOptional({
    type: [String],
    description:
      'Photo links: fileUrls from POST /files/uploads/many (upload first; show its previewUrls on the form). Saved as plain links; responses return them signed for 1 hour. Signed links sent back are saved as plain links. Links to other sites are kept as sent.',
    example: [
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/board.png',
    ],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Matches(/\S/, { each: true, message: 'Photo references must not be blank' })
  photos?: string[];

  @ApiPropertyOptional({ description: 'Additional information from Step 2' })
  @IsOptional()
  @IsString()
  description?: string;
}

export class SearchBillboardFilter {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  partnerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  locationAddress?: string;

  @ApiPropertyOptional({
    isArray: true,
    type: String,
    description:
      'One or more states (Major Markets), e.g. state=Lagos&state=Abia',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? [value] : value))
  @IsArray()
  @IsString({ each: true })
  state?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({
    isArray: true,
    type: String,
    description: 'One or more landmarks, e.g. landmark=National Theatre, Lagos',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? [value] : value))
  @IsArray()
  @IsString({ each: true })
  landmark?: string[];

  @ApiPropertyOptional({
    isArray: true,
    type: String,
    description:
      'Price ranges as "min-max" in naira; either side may be empty, e.g. ' +
      'priceRanges=0-200000&priceRanges=5000000-',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? [value] : value))
  @IsArray()
  @Matches(/^\d*-\d*$/, {
    each: true,
    message:
      'each priceRanges value must look like "min-max", e.g. 200000-500000',
  })
  priceRanges?: string[];

  @ApiPropertyOptional({
    enum: BOARD_AVAILABILITY_FILTERS,
    isArray: true,
    description:
      'available: free today; unavailable: frees up later. ' +
      'Send both, or neither, for all boards.',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? [value] : value))
  @IsArray()
  @IsIn(BOARD_AVAILABILITY_FILTERS, { each: true })
  availability?: BoardAvailabilityFilter[];

  @ApiPropertyOptional({
    enum: BOARD_STATUS_FILTERS,
    description:
      "The All Status dropdown: pending (waiting for approval), or an approved board's status (available, reserved, live, unavailable).",
  })
  @IsOptional()
  @IsIn(BOARD_STATUS_FILTERS)
  status?: BoardStatusFilter;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  height?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  width?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  units?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  maxRate?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  minRate?: number;

  @ApiPropertyOptional({ enum: BillboardPrintProductType, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(BillboardPrintProductType, { each: true })
  printProductTypes?: BillboardPrintProductType[];

  @ApiPropertyOptional({ enum: BillboardServiceCategory, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(BillboardServiceCategory, { each: true })
  serviceTypes?: BillboardServiceCategory[];

  @ApiPropertyOptional({ enum: BillboardMediaTypeEnum, isArray: true })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? [value] : value))
  @IsArray()
  @IsString({ each: true })
  mediaTypes?: string[];

  @ApiPropertyOptional({
    isArray: true,
    type: String,
    description: 'Product types, e.g. Unipole, Gantry (see /billboards/assets)',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? [value] : value))
  @IsArray()
  @IsString({ each: true })
  productTypes?: string[];
}

export class PaginationFilter {
  @ApiPropertyOptional({ default: 10, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit = 10;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;
}

/** Frequently Booked Boards: how many cards. */
export class FrequentlyBookedFilter {
  @ApiPropertyOptional({ default: 3, minimum: 1, maximum: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  limit = 3;
}
