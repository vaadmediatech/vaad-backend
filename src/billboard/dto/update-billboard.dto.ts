import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEnum,
  IsISO8601,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { BillboardAvailability } from './billboard.dto';
import {
  BillBoardApprovalEnum,
  BillBoardFormatEnum,
  BillBoardIlluminationEnum,
  BillBoardOrientationEnum,
  BillBoardVisibilityEnum,
  BillboardPrintProductType,
  BillboardServiceCategory,
  BillboardMediaTypeEnum,
  BillboardLandmark,
  BillBoardStatusEnum,
} from '../enum/billboard.enum';

/** Matches the admin form's MAX_FILES. */
export const MAX_BOARD_PHOTOS = 5;

export class UpdateBillboardDTO {
  @ApiProperty()
  @IsString()
  @IsOptional()
  partnerId: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  locationAddress: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  description: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  state: string;

  @ApiProperty()
  @IsString()
  @IsOptional()
  city: string;

  @ApiProperty({
    enum: BillboardLandmark,
    required: false,
    description: 'One of the landmarks from GET /billboards/assets',
  })
  @IsEnum(BillboardLandmark, {
    message: 'landmark must be one of the landmarks from /billboards/assets',
  })
  @IsOptional()
  landmark: BillboardLandmark;

  @ApiProperty()
  @IsNumber()
  @IsPositive()
  @IsOptional()
  height: number;

  @ApiProperty()
  @IsNumber()
  @IsPositive()
  @IsOptional()
  width: number;

  @ApiProperty()
  @IsString()
  @IsOptional()
  units: string;

  @ApiProperty()
  @IsNumber()
  @IsPositive()
  @IsOptional()
  rate: number;

  @ApiProperty({ enum: BillboardPrintProductType })
  @IsEnum(BillboardPrintProductType)
  @IsOptional()
  printProductType: BillboardPrintProductType;

  @ApiProperty({ enum: BillboardServiceCategory })
  @IsEnum(BillboardServiceCategory)
  @IsOptional()
  serviceType: BillboardServiceCategory;

  @ApiProperty({ enum: BillboardMediaTypeEnum })
  @IsEnum(BillboardMediaTypeEnum)
  @IsOptional()
  mediaType: BillboardMediaTypeEnum;

  @ApiProperty({ enum: BillBoardOrientationEnum })
  @IsEnum(BillBoardOrientationEnum)
  @IsOptional()
  orientation: BillBoardOrientationEnum;

  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  photos: string[];

  @ApiProperty()
  @IsBoolean()
  @IsOptional()
  hotDeal: boolean;
}

export class LikeBillboardDto {
  @ApiProperty({ example: '6b17e224c627eefe2f48d638', description: 'Board id' })
  @IsString()
  @IsNotEmpty()
  billboardId: string;
}

/**
 * PATCH /billboards/admins/:id: the Edit Details form. Every field is
 * optional and uses the same names and rules as CreateAdminBillboardDto;
 * only the fields sent are changed.
 */
export class UpdateAdminBillboardDto {
  @ApiPropertyOptional({ example: 'VAAD-MP-0049' })
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: 'partnerId must not be blank' })
  partnerId?: string;

  @ApiPropertyOptional({ enum: BillboardAvailability })
  @IsOptional()
  @IsEnum(BillboardAvailability)
  availability?: BillboardAvailability;

  @ApiPropertyOptional({
    description:
      'Required for availability LATER; optional with status unavailable (when it becomes available again). A future timestamp with a timezone.',
    example: '2026-12-15T00:00:00+01:00',
  })
  @ValidateIf(
    (dto: UpdateAdminBillboardDto) =>
      dto.availability === BillboardAvailability.LATER ||
      dto.availableDate !== undefined,
  )
  @IsDefined({ message: 'availableDate is required for LATER' })
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T\d{2}:\d{2}.*(?:Z|[+-]\d{2}:\d{2})$/, {
    message: 'availableDate must include a time and timezone',
  })
  availableDate?: string;

  @ApiPropertyOptional({ enum: BillboardMediaTypeEnum })
  @IsOptional()
  @IsEnum(BillboardMediaTypeEnum)
  mediaType?: BillboardMediaTypeEnum;

  @ApiPropertyOptional({ example: 'Unipole' })
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: 'productType must not be blank' })
  productType?: string;

  @ApiPropertyOptional({ example: 250000 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  price?: number;

  @ApiPropertyOptional({ example: 'Allen Avenue, Ikeja' })
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: 'locationAddress must not be blank' })
  locationAddress?: string;

  @ApiPropertyOptional({ enum: BillboardLandmark })
  @IsOptional()
  @IsEnum(BillboardLandmark, {
    message: 'landmark must be one of the landmarks from /billboards/assets',
  })
  landmark?: BillboardLandmark;

  @ApiPropertyOptional({ enum: BillBoardVisibilityEnum })
  @IsOptional()
  @IsEnum(BillBoardVisibilityEnum)
  visibility?: BillBoardVisibilityEnum;

  @ApiPropertyOptional({ enum: BillBoardIlluminationEnum })
  @IsOptional()
  @IsEnum(BillBoardIlluminationEnum)
  illumination?: BillBoardIlluminationEnum;

  @ApiPropertyOptional({ enum: BillBoardFormatEnum })
  @IsOptional()
  @IsEnum(BillBoardFormatEnum)
  format?: BillBoardFormatEnum;

  @ApiPropertyOptional({ example: 'Ikeja' })
  @IsOptional()
  @IsString()
  city?: string;

  @ApiPropertyOptional({ example: 'Lagos' })
  @IsOptional()
  @IsString()
  state?: string;

  @ApiPropertyOptional({ description: 'Width in feet', example: 20 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  width?: number;

  @ApiPropertyOptional({ description: 'Height in feet', example: 10 })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  height?: number;

  @ApiPropertyOptional({ enum: BillBoardApprovalEnum })
  @IsOptional()
  @IsEnum(BillBoardApprovalEnum)
  approvalStatus?: BillBoardApprovalEnum;

  @ApiPropertyOptional({
    enum: BillBoardStatusEnum,
    description:
      'The Status dropdown (approved boards only). available opens the board for booking from now; reserved and live take it off the market until set back to available. unavailable with availableDate (the Select available date dialog) makes it unavailable until that date, then available again on its own; without a date it stays unavailable until changed. Not together with availability.',
  })
  @IsOptional()
  @IsEnum(BillBoardStatusEnum)
  status?: BillBoardStatusEnum;

  @ApiPropertyOptional({
    nullable: true,
    description: 'A discount id, or null to remove the board’s discount',
  })
  @IsOptional()
  @IsMongoId()
  discountId?: string | null;

  @ApiPropertyOptional({
    type: [String],
    description:
      "The full photo list after the edit, in display order: kept photos plus new uploads (fileUrls from POST /files/uploads/many). Kept photos can be sent back exactly as GET returned them (signed): each is saved as the board's existing link for that photo, so nothing changes in the database. A photo left out is removed from the board. 1 to 5 photos.",
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'A board must have at least one photo' })
  @ArrayMaxSize(MAX_BOARD_PHOTOS, {
    message: `A board can have at most ${MAX_BOARD_PHOTOS} photos`,
  })
  @IsString({ each: true })
  @Matches(/\S/, { each: true, message: 'Photo references must not be blank' })
  photos?: string[];

  @ApiPropertyOptional({
    description: 'Additional information; send "" to clear it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

/**
 * A media partner editing their own board. Same fields as the admin form
 * except approvalStatus: every edit sends the board back to Pending.
 * partnerId can only move the board to another code assigned to them.
 */
export class UpdatePartnerBillboardDto extends OmitType(
  UpdateAdminBillboardDto,
  ['approvalStatus', 'status'] as const,
) {}
