import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAdminOnly,
  ApiAuth,
  ApiBadRequest,
  ApiConflict,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { onboardingExamples } from '../docs/onboarding.examples';
import {
  partnerBoardsExample,
  partnerCsvExample,
  partnerDeletedExample,
  partnerPageEmptyExample,
  partnerPageExample,
  partnerStatsEmptyExample,
  partnerStatsExample,
} from '../docs/partner-admin.examples';
import {
  AdminUpdatePartnerDto,
  DeletePartnerDto,
  PartnerBoardsDto,
  PartnerExportDto,
  PartnerListDto,
  SuspendPartnerDto,
} from '../dto/partner-admin.dto';
import {
  DELETION_REASON_LABELS,
  DOCUMENT_REJECTION_REASONS,
  SUSPENSION_REASON_LABELS,
} from '../enum/partner-onboarding.enum';
import { PartnerAdminService } from '../service/partner-admin.service';

const options = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

/** The three dropdowns, for the Review, Suspend and Delete dialogs. */
export const PARTNER_REASONS = {
  documentRejection: Object.entries(DOCUMENT_REJECTION_REASONS).map(
    ([value, { label, message }]) => ({ value, label, message }),
  ),
  suspension: options(SUSPENSION_REASON_LABELS),
  deletion: options(DELETION_REASON_LABELS),
};

@ApiTags('Admin Media Partners')
@ApiAuth()
@ApiAdminOnly()
@AdminSection(AdminSectionEnum.MEDIA_PARTNERS)
@Controller('media-partners/admins')
export class PartnerAdminController {
  constructor(private readonly service: PartnerAdminService) {}

  @Get('stats')
  @ApiOperation({
    summary: 'The four cards',
    description:
      'Total Partners, Active Partners (registration approved, not suspended), Pending Requests (submitted, waiting for review) and Suspended Partners. Each is { value, lastWeekValue, changePercent }: changePercent is null when last week was 0 (show "—%").',
  })
  @ApiOkExamples('The cards', {
    normal: { summary: 'Partners on the platform', value: partnerStatsExample },
    empty: { summary: 'No partners yet', value: partnerStatsEmptyExample },
  })
  getStats(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.service.getStats();
  }

  @Get('reasons')
  @ApiOperation({
    summary: 'Dropdown reasons',
    description:
      'Reason for rejection (document dialog), Reason for suspension and Reason for Deletion. Send value. OTHER / CUSTOM need a typed note. documentRejection[].message is what the partner is told.',
  })
  @ApiOk('The reasons', PARTNER_REASONS)
  reasons(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return PARTNER_REASONS;
  }

  @Get()
  @ApiOperation({
    summary: 'All Media Partners table',
    description:
      'Newest first. search matches business name, partner name, email, primary contact or Partner ID. status: ACTIVE, PENDING, INCOMPLETE (registration not submitted), DECLINED, SUSPENDED. Date joined: range (all, last7days, last30days) or from/to. mediaPartner is the business name (or the name or email until they add one). partnerCode is null until approval makes one. Open a row with GET /media-partners/admins/{id}/registration.',
  })
  @ApiOkExamples('One page of partners', {
    normal: { summary: 'Partners', value: partnerPageExample },
    empty: { summary: 'No media partners yet', value: partnerPageEmptyExample },
  })
  @ApiBadRequest()
  list(@Token() token: TokenDto, @Query() dto: PartnerListDto) {
    this.requireAdmin(token);
    return this.service.list(dto);
  }

  @Get('export')
  @ApiOperation({
    summary: "Export CSV (Export Media Partner's List > Download)",
    description:
      'A CSV with Partner ID, First Name, Last Name, Email Address, Contact Person, No of Boards, Account Status and Date Joined (Lagos day). Media partner: mediaPartnerId, or leave out for all. Date joined: range or from/to. Account status: status. search works too. Up to 10,000 rows, newest first.',
  })
  @ApiProduces('text/csv')
  @ApiOkResponse({
    description: 'The CSV file (Content-Disposition: attachment)',
    content: {
      'text/csv': { schema: { type: 'string' }, example: partnerCsvExample },
    },
  })
  @ApiBadRequest()
  async export(@Token() token: TokenDto, @Query() dto: PartnerExportDto) {
    this.requireAdmin(token);
    const csv = await this.service.exportCsv(dto);
    return new StreamableFile(Buffer.from(csv.content, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${csv.filename}"`,
    });
  }

  @Get(':id/boards')
  @ApiOperation({
    summary: 'Associated boards (details page)',
    description:
      'Boards under the partner’s Partner IDs, newest first. status is the board approval: Approved, Pending or Declined. Default 5 a page.',
  })
  @ApiParam({ name: 'id', description: 'Partner id' })
  @ApiOk('One page of boards', partnerBoardsExample)
  @ApiBadRequest()
  @ApiNotFound('Media partner not found')
  boards(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Query() dto: PartnerBoardsDto,
  ) {
    this.requireAdmin(token);
    return this.service.boards(id, dto);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Manage > Edit details',
    description:
      'Send only what changed: fullName, businessName, businessType, address, primaryContact, secondaryContact (null removes it), locations, otherLocation (needed with OTHER). Works whatever the review state. Returns the details page.',
  })
  @ApiParam({ name: 'id', description: 'Partner id' })
  @ApiOkExamples('The partner after the edit', {
    approved: onboardingExamples.approved,
  })
  @ApiBadRequest('Enter the other city or location')
  @ApiNotFound('Media partner not found')
  update(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() dto: AdminUpdatePartnerDto,
  ) {
    this.requireAdmin(token);
    return this.service.update(id, dto, token.identifier);
  }

  @Patch(':id/suspend')
  @ApiOperation({
    summary: 'Manage > Suspend Account',
    description:
      'reason from GET /media-partners/admins/reasons (suspension); CUSTOM needs note. The partner is logged out at once and cannot log in or manage listings; records, boards, bookings and transactions are kept. They get an email. Undo with PATCH .../reactivate.',
  })
  @ApiParam({ name: 'id', description: 'Partner id' })
  @ApiOkExamples('The partner, now suspended', {
    suspended: onboardingExamples.suspended,
  })
  @ApiBadRequest(
    'This account is already suspended',
    'Select a reason for suspension',
    'Type the reason for suspension',
  )
  @ApiNotFound('Media partner not found')
  suspend(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() dto: SuspendPartnerDto,
  ) {
    this.requireAdmin(token);
    return this.service.suspend(id, dto, token.identifier);
  }

  @Patch(':id/reactivate')
  @ApiOperation({
    summary: 'Reactivate a suspended account',
    description:
      'Lifts the suspension: the account goes back to how it was before (usually ACTIVE) and the partner can log in again. They get an email.',
  })
  @ApiParam({ name: 'id', description: 'Partner id' })
  @ApiOkExamples('The partner, active again', {
    approved: onboardingExamples.approved,
  })
  @ApiBadRequest('This account is not suspended')
  @ApiNotFound('Media partner not found')
  reactivate(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.service.reactivate(id, token.identifier);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Manage > Delete Partner',
    description:
      'Body: reason from GET /media-partners/admins/reasons (deletion); CUSTOM needs note. Refused (409) while any of their boards has an unpaid or confirmed booking that has not ended. The partner is hidden from the pages and logged out, and cannot log in. Boards, bookings and payments are kept; the email stays taken.',
  })
  @ApiParam({ name: 'id', description: 'Partner id' })
  @ApiOk('Deleted', partnerDeletedExample)
  @ApiBadRequest('Select a reason for deletion', 'Type the reason for deletion')
  @ApiNotFound('Media partner not found')
  @ApiConflict(
    "This partner's boards have active or upcoming bookings. Resolve them before deleting the partner.",
  )
  remove(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() dto: DeletePartnerDto,
  ) {
    this.requireAdmin(token);
    return this.service.remove(id, dto, token.identifier);
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
