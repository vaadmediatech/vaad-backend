import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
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
  ApiAdminAuth,
  ApiBadRequest,
  ApiForbidden,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { SubscriberFilterDto, SubscriberListDto } from '../dto/newsletter.dto';
import { NewsletterService } from '../service/newsletter.service';
import {
  emptySubscriberListExample,
  emptySubscriberStatsExample,
  subscriberCsvExample,
  subscriberDeletedExample,
  subscriberListExample,
  subscriberStatsExample,
} from '../docs/newsletter.examples';

const RANGE_ERROR =
  'range must be one of the following values: all, last7days, last30days';
const STATUS_ERROR =
  'status must be one of the following values: ACTIVE, EXPIRED';
const PAGE_ERRORS = [
  'limit must not be greater than 100',
  'limit must not be less than 1',
  'page must not be less than 1',
];

const READ_403 = [
  'Admin access required: signed in, but not as an admin',
  'This account has been deactivated: the admin was deactivated after signing in',
  "Your role does not give access to Subscriptions: the team member's role has no Subscriptions access (Super Admins have it)",
];
const WRITE_403 = [
  ...READ_403,
  'Your role can only view Subscriptions: deleting needs MANAGE',
];

@ApiTags('Admin Subscribers')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.SUBSCRIPTIONS)
@Controller('newsletters/admins')
export class AdminNewsletterController {
  constructor(private readonly newsletterService: NewsletterService) {}

  @Get('stats')
  @ApiOperation({
    summary: 'Cards: Total, Active, Expired Subscribers',
    description:
      'Each card is { value, lastWeekValue, changePercent } ("Compared to last week"; changePercent is null when last week was 0: show "--%").\n\n- totalSubscribers: everyone on the list.\n- activeSubscribers: still subscribed.\n- expiredSubscribers: unsubscribed (POST /newsletters/leave).\n\nSubscribers deleted with the bin icon are not counted.',
  })
  @ApiOkExamples('The three cards', {
    filled: { summary: 'With subscribers', value: subscriberStatsExample },
    empty: {
      summary: 'No subscribers yet',
      value: emptySubscriberStatsExample,
    },
  })
  @ApiForbidden(...READ_403)
  stats(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.newsletterService.getStats();
  }

  @Get()
  @ApiOperation({
    summary: 'The All Subscribers table (paged)',
    description:
      'Newest subscription first. Columns: email (Email Address), dateSubscribed (Date Subscribed), status (ACTIVE shows Active, EXPIRED shows Expired; unsubscribedAt says when). Bin icon: DELETE /newsletters/admins/{subscriberId}. Search: part of the email. Filter: status, and date subscribed (range, or from/to for Custom). count 0 with no search or filter is the empty state ("No subscribers yet").',
  })
  @ApiOkExamples('One page of subscribers', {
    filled: { summary: 'A page', value: subscriberListExample },
    empty: { summary: 'No subscribers yet', value: emptySubscriberListExample },
  })
  @ApiBadRequest(
    'from must be on or before to',
    STATUS_ERROR,
    RANGE_ERROR,
    ...PAGE_ERRORS,
  )
  @ApiForbidden(...READ_403)
  list(@Token() token: TokenDto, @Query() dto: SubscriberListDto) {
    this.requireAdmin(token);
    return this.newsletterService.list(dto);
  }

  @Get('export')
  @ApiOperation({
    summary: 'Export CSV (Export Subscribers List > Download)',
    description:
      "A CSV with Email Address, Account Status (Active or Expired) and Date Subscribed (Lagos day, YYYY-MM-DD). Up to 10,000 rows, newest first. The file is named subscribers-YYYYMMDD.csv.\n\n- Subscribers: All Subscribers sends no search; Subscribers matching current filters sends the table's search (and filters).\n- Date Subscribed: range=all, last7days or last30days; Custom sends from and to (YYYY-MM-DD).\n- Account status: status=ACTIVE or EXPIRED (leave out for both).\n\nCells that start with +, -, = or @ begin with an apostrophe, so spreadsheet apps show them as text and do not run them as formulas.",
  })
  @ApiProduces('text/csv')
  @ApiOkResponse({
    description:
      'The CSV file. Headers: Content-Type text/csv; charset=utf-8, and Content-Disposition attachment; filename="subscribers-YYYYMMDD.csv" (the Lagos date of the download). An empty result is the header row only.',
    headers: {
      'Content-Disposition': {
        description: 'attachment; filename="subscribers-20261221.csv"',
        schema: { type: 'string' },
      },
    },
    content: {
      'text/csv': {
        schema: { type: 'string' },
        example: subscriberCsvExample,
      },
    },
  })
  @ApiBadRequest('from must be on or before to', STATUS_ERROR, RANGE_ERROR)
  @ApiForbidden(...READ_403)
  async export(@Token() token: TokenDto, @Query() dto: SubscriberFilterDto) {
    this.requireAdmin(token);
    const csv = await this.newsletterService.exportCsv(dto);
    return new StreamableFile(Buffer.from(csv.content, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${csv.filename}"`,
    });
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Bin icon: delete a subscriber',
    description:
      'Removes the subscriber for good: they leave the table, the cards and exports. They can subscribe again with POST /newsletters/join. No body.',
  })
  @ApiParam({
    name: 'id',
    description: 'subscriberId from the table',
    example: subscriberDeletedExample.subscriberId,
  })
  @ApiOk('Deleted', subscriberDeletedExample)
  @ApiNotFound('Subscriber not found')
  @ApiForbidden(...WRITE_403)
  remove(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.newsletterService.remove(id);
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
