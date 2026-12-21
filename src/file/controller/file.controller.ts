import { AnyAdmin } from 'src/admin/admin-context';
import {
  Body,
  Controller,
  Post,
  UseInterceptors,
  UploadedFile,
  Logger,
  UploadedFiles,
} from '@nestjs/common';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { FileService } from '../service/file.service';
import { ImportImageDto } from '../dto/file.dto';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  ApiAuth,
  ApiCreated,
  ApiBadRequest,
} from '@app/util/swagger/api-docs.decorators';

@ApiTags('Files')
@ApiAuth()
@AnyAdmin()
@Controller('files')
export class FileController {
  private readonly logger = new Logger(FileController.name);
  constructor(private readonly fileService: FileService) {}

  @Post('uploads/many')
  @UseInterceptors(FilesInterceptor('files'))
  @ApiOperation({
    summary: 'Upload several files (form field: files)',
    description:
      "Returns { fileUrls, previewUrls }, in upload order. Save fileUrls (for example in a board's photos); show previewUrls, which are signed and work for 1 hour (the bucket is private, so fileUrls answer 403 in an <img>).",
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiCreated('Links to save, and signed links to show', {
    fileUrls: [
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/artwork.png',
    ],
    previewUrls: [
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/artwork.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=3600&X-Amz-Signature=<signature>',
    ],
  })
  async uploadFiles(@UploadedFiles() files: any[]) {
    const results = await this.fileService.uploadFiles(files);
    const fileUrls = results.map((f) => f.url);
    // fileUrls go into saved records (such as a board's photos); the
    // bucket is private, so show previewUrls (signed, 1 hour) instead.
    return {
      fileUrls,
      previewUrls: await this.fileService.toReadableUrls(fileUrls),
    };
  }

  @Post('uploads')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Upload one file, e.g. artwork (form field: file)',
    description:
      'Returns { fileUrl, previewUrl }. Save fileUrl (for example in documents when booking); show previewUrl, signed for 1 hour.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiCreated('A link to save, and a signed link to show', {
    fileUrl:
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/artwork.png',
    previewUrl:
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/artwork.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=3600&X-Amz-Signature=<signature>',
  })
  async uploadFile(@UploadedFile() file: any) {
    const result = await this.fileService.uploadFile(file);
    const [previewUrl] = await this.fileService.toReadableUrls([result.url]);
    return { fileUrl: result.url, previewUrl };
  }

  @Post('imports/images')
  @ApiOperation({
    summary: 'Import an image from a URL (Upload image > Import from URL)',
    description:
      'Downloads a public JPG or PNG (5MB at most) and stores a copy, so the image stays if the original link breaks. Returns { fileUrl, previewUrl } like /files/uploads; send fileUrl as an image of a campaign report and show previewUrl.',
  })
  @ApiCreated('The stored copy', {
    fileUrl:
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/0b9c-imported.jpg',
    previewUrl:
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/0b9c-imported.jpg?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=3600&X-Amz-Signature=<signature>',
  })
  @ApiBadRequest(
    'Only JPG and PNG images can be imported',
    'Image is larger than 5MB',
    'Could not download that image',
    'That image URL is not allowed',
    'Image URL must start with http:// or https://',
  )
  async importImage(@Body() { url }: ImportImageDto) {
    const result = await this.fileService.importImage(url);
    const [previewUrl] = await this.fileService.toReadableUrls([result.url]);
    return { fileUrl: result.url, previewUrl };
  }
}
