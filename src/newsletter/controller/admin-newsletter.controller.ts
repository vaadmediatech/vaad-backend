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
  @ApiBadRequest('from must be on or before to', STATUS_ERROR, RANGE_ERROR)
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
    description: 'The CSV file (Content-Disposition: attachment)',
    content: {
      'text/csv': {
        schema: { type: 'string' },
        example: subscriberCsvExample,
      },
    },
  })
  @ApiBadRequest('from must be on or before to', STATUS_ERROR, RANGE_ERROR)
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
