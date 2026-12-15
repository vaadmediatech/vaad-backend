import { ApiProperty } from '@nestjs/swagger';
import { IsUrl, MaxLength } from 'class-validator';

export type DownloadFileDto = {
  key: string;
  contentType: string;
};
export type UploadFileOptions = {
  createdBy: string;
  organization: string;
};

/** Import from URL: copy a public JPG or PNG into our storage. */
export class ImportImageDto {
  @ApiProperty({
    example: 'https://example.com/photos/board-live.jpg',
    description: 'A public http(s) link to a JPG or PNG of 5MB or less',
  })
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Enter a valid image URL' },
  )
  @MaxLength(2048)
  url: string;
}
