import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAdminAuth,
  ApiBadRequest,
  ApiCreated,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import {
  nudgeExample,
  removeWatchExample,
  watchDetailsExample,
  watchDetailsNoIntentExample,
  watchDetailsNudgedExample,
  watchedBoardsDeletedRowExample,
  watchedBoardsExample,
  watchFiltersExample,
  watchListExample,
  watchListFilteredExample,
  watchStatsExample,
} from '../docs/watch-board.examples';
import { WatchedBoardsDto, WatchListDto } from '../dto/watch-board.dto';
import {
  HIGH_INTENT_BOARDS,
  WatchBoardService,
} from '../service/watch-board.service';

const CUSTOMER_PARAM = {
  name: 'customerId',
  description: 'The customer id: customerId from GET /watch-boards/admins',
  example: '6b0d5cf101f96dedc4985bdd',
};

@ApiTags('Admin Watch Billboards')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.WATCH_BOARD)
@Controller('watch-boards/admins')
export class AdminWatchBoardController {
  constructor(private readonly service: WatchBoardService) {}

  @Get('stats')
  @ApiOperation({
    summary: 'Cards: Total Watches, Boards Watched, Available Boards',
    description:
      'Each card is { value, lastWeekValue, changePercent } ("Compared to last week"; changePercent is null when last week was 0, show "--%").\n\n- totalWatches: customer-and-board watches right now.\n- boardsWatched: distinct boards with at least one watcher.\n- availableBoards: watched boards that can be booked now (approved and past their available date): the ones to follow up on.\n\nDeleted customers are not counted.',
  })
  @ApiOk('The three cards', watchStatsExample)
  stats(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.service.getStats();
  }

  @Get('filters')
  @ApiOperation({
    summary: 'Billboard and Location filter options',
    description:
      'The boards customers are watching (send billboardId) and their locations (send state, and city when set).',
  })
  @ApiOk('The dropdown options', watchFiltersExample)
  filters(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.service.filters();
  }

  @Get()
  @ApiOperation({
    summary: 'The Watch Boards table (paged)',
    description:
      "One row per customer, most recent watch first.\n\n- Customer Name: customerName (null if never set; show email).\n- Billboards Viewed: billboardsLabel (or billboards[].name).\n- Location: location, the most recently watched board's \"City, State\".\n- Watched On: watchedOn, their latest watch.\n- Eye: GET /watch-boards/admins/{customerId}.\n\nSearch matches the customer's name or email and the boards' name or location. Filters: billboardId, state/city, and from/to (watched on, Lagos days); with a filter, a row lists only the matching boards. count 0 with no filters is the empty state.",
  })
  @ApiOkExamples('One page of customers watching boards', {
    all: { summary: 'No filters', value: watchListExample },
    filtered: {
      summary: 'Location Lekki, Lagos: the row lists only the matching board',
      value: watchListFilteredExample,
    },
    empty: {
      summary: 'Empty state (No users watching yet)',
      value: {
        count: 0,
        limit: 10,
        totalPages: 0,
        currentPage: 1,
        nextPage: null,
        foundItems: [],
      },
    },
  })
  @ApiBadRequest(
    'from must be on or before to',
    'billboardId must be a mongodb id',
  )
  list(@Token() token: TokenDto, @Query() dto: WatchListDto) {
    this.requireAdmin(token);
    return this.service.list(dto);
  }

  @Get(':customerId')
  @ApiOperation({
    summary: 'Details: intent, Customer details, Watch Information',
    description: `- intent: the High Purchase Intent banner, set when the customer was active on ${HIGH_INTENT_BOARDS} or more watched boards (watched or opened them) within 24 hours of their last activity; null otherwise.\n- customer: name, email, phoneNumber, status. View Customer opens GET /customers/admins/{customerId}.\n- watchInfo: Total Boards Watching, First Watched, Last Activity (latest watch or view).\n- lastNudgedAt and canNudge: Nudge Customer works once a day.\n\n404 when the customer is not watching anything (for example after Delete From Watch List).`,
  })
  @ApiParam(CUSTOMER_PARAM)
  @ApiOkExamples('The details page', {
    highIntent: {
      summary: 'High Purchase Intent banner',
      value: watchDetailsExample,
    },
    noIntent: {
      summary: 'No banner (intent null)',
      value: watchDetailsNoIntentExample,
    },
    nudged: {
      summary: 'Nudged in the last 24 hours (disable Nudge Customer)',
      value: watchDetailsNudgedExample,
    },
  })
  @ApiNotFound('Customer not found', 'This customer is not watching any boards')
  details(@Token() token: TokenDto, @Param('customerId') id: string) {
    this.requireAdmin(token);
    return this.service.details(id);
  }

  @Get(':customerId/boards')
  @ApiOperation({
    summary: 'Details: the watched boards table (paged)',
    description:
      'Last viewed first, 7 a page by default. Billboard: name; Location; Type: Digital (LED or digital screens) or Static; Last Viewed: lastViewedAt (the watch date until they open the board). available is true when the board can be booked now. Eye / View Board: GET /billboards/admins/{billboardId}. name, location and type are null if the board was deleted.',
  })
  @ApiParam(CUSTOMER_PARAM)
  @ApiOkExamples('One page of watched boards', {
    boards: { summary: 'Watched boards', value: watchedBoardsExample },
    deletedBoard: {
      summary: 'A board deleted since (name, location and type null)',
      value: watchedBoardsDeletedRowExample,
    },
  })
  @ApiBadRequest('limit must not be greater than 100')
  @ApiNotFound('Customer not found')
  boards(
    @Token() token: TokenDto,
    @Param('customerId') id: string,
    @Query() dto: WatchedBoardsDto,
  ) {
    this.requireAdmin(token);
    return this.service.customerBoards(id, dto);
  }

  @Post(':customerId/nudge')
  @ApiOperation({
    summary: 'Take Action > Nudge Customer',
    description:
      'Emails the customer a reminder (subject "Still interested in these billboards?") listing up to 10 boards they watch, marking the ones available now, with a button to their watch list. Once per customer per 24 hours: check canNudge on the details first. No body.',
  })
  @ApiParam(CUSTOMER_PARAM)
  @ApiCreated('The email was queued', nudgeExample)
  @ApiBadRequest('This customer was nudged in the last 24 hours')
  @ApiNotFound('Customer not found', 'This customer is not watching any boards')
  nudge(@Token() token: TokenDto, @Param('customerId') id: string) {
    this.requireAdmin(token);
    return this.service.nudge(id);
  }

  @Delete(':customerId')
  @ApiOperation({
    summary: 'Delete From Watch List',
    description:
      'Takes the customer off the Watch Boards page: their watches end and no availability emails go out for them. If they watch a board again, they come back. No body.',
  })
  @ApiParam(CUSTOMER_PARAM)
  @ApiOk('Removed', removeWatchExample)
  @ApiNotFound('Customer not found', 'This customer is not watching any boards')
  remove(@Token() token: TokenDto, @Param('customerId') id: string) {
    this.requireAdmin(token);
    return this.service.remove(id, token.identifier);
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
