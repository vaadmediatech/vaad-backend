import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDefined,
  IsEnum,
  IsInt,
  IsISO8601,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  BillBoardFormatEnum,
  BillBoardIlluminationEnum,
  BillboardMediaTypeEnum,
  BillboardPrintProductType,
  BillboardServiceCategory,
  BillboardTargetAudience,
} from '../enum/billboard.enum';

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

  @ApiProperty({ example: 'Allen Junction' })
  @IsString()
  @Matches(/\S/, { message: 'landmark must not be blank' })
  landmark!: string;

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsMongoId()
  discountId?: string;

  @ApiPropertyOptional({ type: [String] })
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

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  landmark?: string;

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
  @IsArray()
  @IsEnum(BillboardMediaTypeEnum, { each: true })
  mediaTypes?: BillboardMediaTypeEnum[];

  @ApiPropertyOptional({ enum: BillboardTargetAudience, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(BillboardTargetAudience, { each: true })
  targetAudiences?: BillboardTargetAudience[];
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
