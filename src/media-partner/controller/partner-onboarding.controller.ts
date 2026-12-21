import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiPayloadTooLargeResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAdminOnly,
  ApiAuth,
  ApiBadRequest,
  ApiCreated,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import type { UploadedFileLike } from 'src/file/service/file.service';
import {
  onboardingExamples,
  partnerFileExample,
  registrationListExample,
} from '../docs/onboarding.examples';
import {
  PartnerBusinessDto,
  PartnerContactsDto,
  PartnerFileDto,
  PartnerLocationsDto,
  PartnerRegistrationFilterDto,
  ReviewDocumentDto,
  SubmitRegistrationDto,
  VerifyPartnerDto,
} from '../dto/onboarding.dto';
import { PartnerFileKindEnum } from '../enum/partner-onboarding.enum';
import type { PartnerDocumentKind } from '../enum/partner-onboarding.enum';
import {
  MAX_PARTNER_FILE_BYTES,
  PartnerOnboardingService,
} from '../service/partner-onboarding.service';

/** The documents an admin reviews (not the logo). */
const DOCUMENT_KIND_PARAM = {
  CAC_CERTIFICATE: PartnerFileKindEnum.CAC_CERTIFICATE,
  VAT_CERTIFICATE: PartnerFileKindEnum.VAT_CERTIFICATE,
  SSAA_LICENSE: PartnerFileKindEnum.SSAA_LICENSE,
};

/** What the partner can see: the admin-only examples are left out. */
const partnerViewExamples = {
  justSignedUp: onboardingExamples.justSignedUp,
  inProgress: onboardingExamples.inProgress,
  readyToSubmit: onboardingExamples.readyToSubmit,
  submitted: onboardingExamples.submitted,
  rejected: onboardingExamples.rejected,
  approvedForPartner: onboardingExamples.approvedForPartner,
};

const EDIT_ERRORS = [
  'Your registration is under review and cannot be changed now',
  'Your registration is approved. Contact VAAD to change these details',
];

@ApiTags('Media Partner Registration')
@ApiAuth()
@AdminSection(AdminSectionEnum.MEDIA_PARTNERS)
@Controller('media-partners')
export class PartnerOnboardingController {
  constructor(private readonly service: PartnerOnboardingService) {}

  @Get('me/registration')
  @ApiOperation({
    summary: 'My registration (prefill the steps / Registration Submitted)',
    description:
      'Partner token. Everything saved so far, to prefill steps 1-3 and to resume after Skip. sections fills the Registration Submitted card: businessInformation and contactDetails are INCOMPLETE, COMPLETE or SUBMITTED; documentVerification is NOT_SUBMITTED, PENDING, APPROVED or REJECTED (then verificationNote says why). Each document in business.documents has review { status PENDING/APPROVED/REJECTED, reasonLabel, message }: after a rejection, show message under the rejected documents so the partner knows what to replace. canSubmit enables Submit; missing lists what is still needed. File links (url) work for 1 hour.',
  })
  @ApiOkExamples('The registration', partnerViewExamples)
  getMine(@Token() token: TokenDto) {
    return this.service.get(this.partnerId(token));
  }

  @Post('me/files')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PARTNER_FILE_BYTES + 1 },
    }),
  )
  @ApiOperation({
    summary: 'Upload a logo or registration document',
    description:
      'Partner token. Upload first, then save fileUrl with PATCH /media-partners/me/registration/business (logoUrl, cacCertificateUrl, vatCertificateUrl or ssaaLicenseUrl). kind LOGO: JPG or PNG, 5 MB at most. CAC_CERTIFICATE, VAT_CERTIFICATE, SSAA_LICENSE: PDF, DOC, DOCX, JPG or PNG, 10 MB at most. The file contents must match the type.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'kind'],
      properties: {
        file: { type: 'string', format: 'binary' },
        kind: {
          type: 'string',
          enum: ['LOGO', 'CAC_CERTIFICATE', 'VAT_CERTIFICATE', 'SSAA_LICENSE'],
        },
      },
    },
  })
  @ApiCreated('The stored file, for the file card', partnerFileExample)
  @ApiPayloadTooLargeResponse({ description: 'Over 10 MB' })
  @ApiBadRequest(
    'Choose a file to upload',
    'The logo must be a JPG or PNG file',
    'The logo must be 5 MB or smaller',
    'Upload a PDF, DOC, DOCX, JPG or PNG file',
    'The document must be 10 MB or smaller',
  )
  uploadFile(
    @Token() token: TokenDto,
    @Body() { kind }: PartnerFileDto,
    @UploadedFile() file: UploadedFileLike,
  ) {
    this.partnerId(token);
    return this.service.uploadFile(kind, file);
  }

  @Patch('me/registration/business')
  @ApiOperation({
    summary: 'Step 1: Tell us about your business (Continue)',
    description:
      'Partner token. businessName, businessType (e.g. Outdoor Media Agency), address and the file URLs. Saves what is sent; leave a field out to keep it, send null for a file to remove it. Replacing or removing a document clears its review, so the admin checks the new file. Returns the registration.',
  })
  @ApiOkExamples('The registration', { saved: onboardingExamples.inProgress })
  @ApiBadRequest(
    ...EDIT_ERRORS,
    'Upload the file with POST /media-partners/me/files first',
  )
  updateBusiness(@Token() token: TokenDto, @Body() body: PartnerBusinessDto) {
    return this.service.updateBusiness(this.partnerId(token), body);
  }

  @Patch('me/registration/contacts')
  @ApiOperation({
    summary: 'Step 2: Contact Persons (Continue)',
    description:
      'Partner token. primaryContact is needed to submit; secondaryContact is optional (null removes it). Each contact needs fullName, designation, phoneNumber and email.',
  })
  @ApiOkExamples('The registration', { saved: onboardingExamples.inProgress })
  @ApiBadRequest(...EDIT_ERRORS)
  updateContacts(@Token() token: TokenDto, @Body() body: PartnerContactsDto) {
    return this.service.updateContacts(this.partnerId(token), body);
  }

  @Patch('me/registration/locations')
  @ApiOperation({
    summary: 'Step 3: Where are your billboards located?',
    description:
      'Partner token. Saves the ticked cities. OTHER needs otherLocation (the typed city). Then call POST /media-partners/me/registration/submit.',
  })
  @ApiOkExamples('The registration', { saved: onboardingExamples.inProgress })
  @ApiBadRequest(...EDIT_ERRORS, 'Enter the other city or location')
  updateLocations(@Token() token: TokenDto, @Body() body: PartnerLocationsDto) {
    return this.service.updateLocations(this.partnerId(token), body);
  }

  @Post('me/registration/submit')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Submit the registration',
    description:
      'Partner token. Needs acceptTerms true, the agency name and address, the 3 documents, a primary contact and at least one location. Sets verificationStatus PENDING and tells the admins (Activity History). A REJECTED registration can be fixed and submitted again: rejected documents go back to PENDING for review, approved ones stay approved. Returns the registration for the Registration Submitted screen.',
  })
  @ApiOkExamples('Submitted', { submitted: onboardingExamples.submitted })
  @ApiBadRequest(
    'Agree to the Terms and Conditions and Media Partner Policy to submit',
    'Complete these first: CAC Certificate, Primary Contact Person',
    'Your registration is already under review',
    ...EDIT_ERRORS,
  )
  submit(@Token() token: TokenDto, @Body() body: SubmitRegistrationDto) {
    return this.service.submit(this.partnerId(token), body.acceptTerms);
  }

  @Get('admins/registrations')
  @ApiOperation({
    summary: 'Registrations to review',
    description:
      'Admin only. Partners by verificationStatus (PENDING by default), oldest submission first. Open one with GET /media-partners/admins/{id}/registration.',
  })
  @ApiAdminOnly()
  @ApiOk('The registrations', registrationListExample)
  @ApiBadRequest()
  listRegistrations(
    @Token() token: TokenDto,
    @Query() { status }: PartnerRegistrationFilterDto,
  ) {
    this.requireAdmin(token);
    return this.service.listRegistrations(status);
  }

  @Get('admins/:id/registration')
  @ApiOperation({
    summary: 'Review Application and the partner Details page',
    description:
      'Admin only. Business Information (status, Partner ID, agency name, business type, address), contacts, Billboard Locations and Business Documents, with links that work for 1 hour.\n\n- status: ACTIVE, PENDING, INCOMPLETE, DECLINED or SUSPENDED (the badge; Verified on the details page is verificationStatus APPROVED).\n- partnerCode: the Media Partner ID; null until an admin creates one for the partner on the Partner IDs page (POST /media-partner-ids/admins with mediaPartnerId). IDs are never made automatically.\n- business.documents.<doc>.review: { status PENDING/APPROVED/REJECTED, reasonLabel, message }; message is the red Reason line.\n- canApprove: enables Approve & Activate Partner (every document approved). canDecline: Decline application. canReviewDocuments: the document dialog\u2019s Approve/Reject.\n- canSuspend / canReactivate: the Manage menu. boardCount and GET /media-partners/admins/{id}/boards: Associated boards.',
  })
  @ApiAdminOnly()
  @ApiParam({ name: 'id', description: 'Partner id' })
  @ApiOkExamples('The registration', {
    review: onboardingExamples.adminView,
    documentsApproved: onboardingExamples.documentsApproved,
    documentRejected: onboardingExamples.documentRejected,
    approved: onboardingExamples.approved,
    suspended: onboardingExamples.suspended,
  })
  @ApiNotFound('Media partner not found')
  getRegistration(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.service.getRegistration(id);
  }

  @Patch('admins/:id/documents/:kind/review')
  @ApiOperation({
    summary: 'Approve or Reject one document (the document dialog)',
    description:
      'Admin only, while the registration is under review. kind: CAC_CERTIFICATE, VAT_CERTIFICATE or SSAA_LICENSE. REJECTED needs reason (GET /media-partners/admins/reasons, documentRejection); OTHER needs note. Returns the Review Application page. When the partner replaces a document its review is cleared; resubmitting sends rejected ones back for review.',
  })
  @ApiAdminOnly()
  @ApiParam({ name: 'id', description: 'Partner id' })
  @ApiParam({ name: 'kind', enum: Object.values(DOCUMENT_KIND_PARAM) })
  @ApiOkExamples('The registration after the review', {
    documentsApproved: onboardingExamples.documentsApproved,
    documentRejected: onboardingExamples.documentRejected,
  })
  @ApiBadRequest(
    'Documents can only be reviewed while the registration is under review',
    'Select a reason for rejecting this document',
    'Provide a reason for rejecting this document',
    'The partner has not uploaded the CAC Certificate',
  )
  @ApiNotFound('Media partner not found')
  reviewDocument(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Param('kind', new ParseEnumPipe(DOCUMENT_KIND_PARAM))
    kind: PartnerDocumentKind,
    @Body() body: ReviewDocumentDto,
  ) {
    this.requireAdmin(token);
    return this.service.reviewDocument(id, kind, body, token.identifier);
  }

  @Patch('admins/:id/verification')
  @ApiOperation({
    summary: 'Approve & Activate Partner, or Decline application',
    description:
      'Admin only, for registrations under review (PENDING).\n\n- APPROVED needs every document approved first (canApprove). It lets their boards be approved and listed. No Media Partner ID is made: create one by hand (POST /media-partner-ids/admins with this partner as mediaPartnerId) before they can add boards.\n- REJECTED: the rejected documents and their reasons are emailed to the partner, with note if given. note is needed only when no document is rejected. They can fix and submit again.\n\nThe partner gets an email either way.',
  })
  @ApiAdminOnly()
  @ApiParam({ name: 'id', description: 'Partner id' })
  @ApiOkExamples('The registration after review', {
    approved: onboardingExamples.approved,
    declined: onboardingExamples.declined,
  })
  @ApiBadRequest(
    'Only registrations under review can be approved or rejected',
    'Approve every document first: VAT Registration Certificate',
    'Give a reason for rejecting',
  )
  @ApiNotFound('Media partner not found')
  verify(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() body: VerifyPartnerDto,
  ) {
    this.requireAdmin(token);
    return this.service.verify(id, body, token.identifier);
  }

  private partnerId(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.MEDIA_PARTNER) {
      throw new ForbiddenException('Media partner access required');
    }
    return token.identifier;
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
