import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAuth,
  ApiBadRequest,
  ApiCreated,
  ApiForbidden,
  ApiOk,
} from '@app/util/swagger/api-docs.decorators';
import { MAX_RECEIPT_BYTES } from 'src/file/service/file.service';
import {
  arconDocumentExample,
  arconSubmittedExample,
  quoteSubmittedExample,
  serviceOptionsExample,
} from '../docs/service-request.examples';
import {
  CreateArconRequestDto,
  CreateQuoteRequestDto,
} from '../dto/service-request.dto';
import { ServiceRequestService } from '../service/service-request.service';

/** The Services pages of the web app. */
@ApiTags('Services')
@Controller('services')
export class ServiceRequestController {
  constructor(private readonly service: ServiceRequestService) {}

  @Get('options')
  @ApiOperation({
    summary: 'Dropdowns for the Services forms',
    description:
      'No login needed. mediaTypes for Media type on Get a Quick Quote (send value as mediaType); the other lists fill Campaign objective, Campaign budget, Campaign timing, Campaign Duration, Applicant Type and Advertising medium. Send the chosen text as it is.',
  })
  @ApiOk('The dropdown lists', serviceOptionsExample)
  getOptions() {
    return this.service.getOptions();
  }

  @Post('quotes')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get a Quick Quote (Print, Television, Radio, Digital Marketing)',
    description:
      'No login needed; when a customer token is sent the request is linked to their account. mediaType is the page the form is on (PRINT, TELEVISION, RADIO or DIGITAL_MARKETING). Required: mediaType, brandName and contact { name, phone, email }; the rest is optional. commencementDate is YYYY-MM-DD and cannot be in the past. The request shows on the admin Services page.',
  })
  @ApiCreated('The request was saved', quoteSubmittedExample)
  @ApiBadRequest(
    'mediaType must be one of PRINT, TELEVISION, RADIO, DIGITAL_MARKETING',
    'Enter the brand or company name',
    'Enter a valid phone number',
    'Enter a valid email address',
    'Commencement date cannot be in the past',
  )
  createQuote(@Body() body: CreateQuoteRequestDto, @Token() token?: TokenDto) {
    const userId =
      token?.data?.role === RolesEnum.USER ? token.identifier : undefined;
    return this.service.createQuote(body, userId);
  }

  @Post('arcon-vetting/documents')
  @ApiAuth()
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_RECEIPT_BYTES + 1 } }),
  )
  @ApiOperation({
    summary: 'Upload an ARCON document (form field: file)',
    description:
      "Signed-in customers. Upload the Advertiser's authorization letter and the Advertising artwork or creative material one at a time, then send each fileUrl in POST /services/arcon-vetting. PDF, JPG or PNG, 5 MB at most; the file contents must match the type. previewUrl works for 1 hour.",
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreated('The stored file', arconDocumentExample)
  @ApiPayloadTooLargeResponse({
    description: 'Over 5 MB',
    schema: {
      example: {
        statusCode: 413,
        message: 'File too large',
        error: 'Payload Too Large',
      },
    },
  })
  @ApiBadRequest(
    'Choose a file to upload',
    'Upload a PDF, JPG or PNG file',
    'The file must be 5 MB or smaller',
  )
  @ApiForbidden('Sign in with a customer account to request ARCON vetting')
  uploadArconDocument(
    @Token() token: TokenDto,
    @UploadedFile()
    file: { buffer?: Buffer; originalname?: string; size?: number },
  ) {
    this.requireCustomer(token);
    return this.service.uploadArconDocument(file);
  }

  @Post('arcon-vetting')
  @ApiAuth()
  @ApiOperation({
    summary: 'Request ARCON Vetting',
    description:
      'Signed-in customers. Dates are YYYY-MM-DD: proposedStartDate cannot be in the past, and Campaign Duration is campaignStartDate to campaignEndDate. arconRenewal is true for Yes. authorizationLetterUrl and creativeMaterialUrl are fileUrl values from POST /services/arcon-vetting/documents. The request shows on the admin Services page.',
  })
  @ApiCreated('The request was saved', arconSubmittedExample)
  @ApiBadRequest(
    'Enter the company or business name',
    'Proposed campaign start date cannot be in the past',
    'Campaign end date cannot be before its start date',
    "Upload the advertiser's authorization letter",
    'Upload the advertising artwork or creative material',
  )
  @ApiForbidden('Sign in with a customer account to request ARCON vetting')
  createArcon(@Body() body: CreateArconRequestDto, @Token() token: TokenDto) {
    this.requireCustomer(token);
    return this.service.createArcon(body, token.identifier);
  }

  private requireCustomer(token?: TokenDto) {
    if (!token) throw new UnauthorizedException('Invalid token');
    if (token.data?.role !== RolesEnum.USER) {
      throw new ForbiddenException(
        'Sign in with a customer account to request ARCON vetting',
      );
    }
  }
}
