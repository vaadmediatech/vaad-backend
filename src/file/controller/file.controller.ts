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
@Controller('files')
export class FileController {
  private readonly logger = new Logger(FileController.name);
  constructor(private readonly fileService: FileService) {}

  @Post('uploads/many')
  @UseInterceptors(FilesInterceptor('files'))
  @ApiOperation({
    summary: 'Upload several files (form field: files)',
    description: 'Returns { fileUrls }.',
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
  @ApiCreated('Plain bucket links, in upload order', {
    fileUrls: [
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/artwork.png',
    ],
  })
  async uploadFiles(@UploadedFiles() files: any[]) {
    const results = await this.fileService.uploadFiles(files);
    return { fileUrls: results.map((f) => f.url) };
  }

  @Post('uploads')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Upload one file, e.g. artwork (form field: file)',
    description: 'Returns { fileUrl }. Send it in documents when booking.',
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
  @ApiCreated('A plain bucket link; save it in documents when booking', {
    fileUrl:
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/artwork.png',
  })
  async uploadFile(@UploadedFile() file: any) {
    const result = await this.fileService.uploadFile(file);
    return { fileUrl: result.url };
  }

  @Post('imports/images')
  @ApiOperation({
    summary: 'Import an image from a URL (Upload image > Import from URL)',
    description:
      'Downloads a public JPG or PNG (5MB at most) and stores a copy, so the image stays if the original link breaks. Returns { fileUrl } like /files/uploads; send it as an image of a campaign report.',
  })
  @ApiCreated('The stored copy', {
    fileUrl:
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/0b9c-imported.jpg',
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
    return { fileUrl: result.url };
  }
}
