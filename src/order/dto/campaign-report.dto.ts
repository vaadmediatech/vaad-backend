import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from 'class-validator';

/** The Upload image dialog's Done: the uploaded images and their note. */
export class AddCampaignImagesDto {
  @ApiProperty({
    type: [String],
    example: [
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/0b9c-live.jpg',
    ],
    description:
      'fileUrl values from POST /files/uploads or POST /files/imports/images (1 to 10)',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsUrl({ require_protocol: true }, { each: true })
  images: string[];

  @ApiPropertyOptional({
    example:
      'Your campaign is now live. Here are the latest images from the billboard locations.',
    description: 'Additional Information, shown under each of these images',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
