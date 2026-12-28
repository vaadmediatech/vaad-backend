import {
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiForbiddenResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAuth,
  ApiBadRequest,
  ApiCreatedExamples,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import {
  myWatchesExample,
  myWatchStatsEmptyExample,
  myWatchStatsExample,
  unwatchExample,
  watchAvailableStateExample,
  watchStateExample,
  watchStatusExample,
} from '../docs/watch-board.examples';
import { MyWatchesDto } from '../dto/watch-board.dto';
import { WatchBoardService } from '../service/watch-board.service';

const BOARD_PARAM = {
  name: 'billboardId',
  description: 'The board id (_id from the board pages)',
  example: '6b17e224c627eefe2f48d638',
};

@ApiTags('Watch Board (customers)')
@ApiAuth()
@ApiForbiddenResponse({
  description:
    'Signed in, but not as a customer (an admin or media partner token).',
  schema: {
    example: {
      statusCode: 403,
      message: 'Customer access required',
      error: 'Forbidden',
    },
  },
})
@Controller('watch-boards')
export class WatchBoardController {
  constructor(private readonly service: WatchBoardService) {}

  @Get('me/stats')
  @ApiOperation({
    summary: 'My Watchlist cards',
    description:
      'Customer only. totalSaved: boards on the watch list; available: can be booked now; unavailable: the rest (not free yet, reserved, live, or no longer open for booking). Boards deleted since are not counted. boardTypes: the media types on the list, for the Board Type filter. All 0 is the empty state ("No saved billboards found").',
  })
  @ApiOkExamples('The three cards', {
    some: { summary: 'Boards saved', value: myWatchStatsExample },
    empty: { summary: 'Nothing saved', value: myWatchStatsEmptyExample },
  })
  myStats(@Token() token: TokenDto) {
    this.requireCustomer(token);
    return this.service.myStats(token.identifier);
  }

  @Get('me')
  @ApiOperation({
    summary: 'Watched Billboards (paged)',
    description:
      'Customer only. The boards the customer watches, newest first, each as on the board page (status, availableInDays, bookable, currentPrice, signed photos). available is the pill: true shows Available and turns Book billboard on; false shows Unavailable and disables it. Filters: search (name, type, address, city, state), availability (available | unavailable) and mediaTypes (Board Type). Remove opens the confirm dialog, then DELETE /watch-boards/{billboardId}. Boards deleted since are left out. An empty first page with no filters is "No saved billboards found".',
  })
  @ApiOkExamples('One page of watched boards', {
    some: { summary: 'Boards saved', value: myWatchesExample },
    empty: {
      summary: 'No saved billboards found',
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
  @ApiBadRequest()
  mine(@Token() token: TokenDto, @Query() dto: MyWatchesDto) {
    this.requireCustomer(token);
    return this.service.mine(token.identifier, dto);
  }

  @Get('me/:billboardId')
  @ApiOperation({
    summary: 'Am I watching this board? (Watch button state)',
    description:
      'Customer only. Use it to show Watch or Watching on the board page. watchedAt is null when not watching.',
  })
  @ApiParam(BOARD_PARAM)
  @ApiOkExamples('Whether the customer watches the board', {
    watching: { summary: 'Watching', value: watchStatusExample },
    notWatching: {
      summary: 'Not watching',
      value: {
        billboardId: watchStatusExample.billboardId,
        watching: false,
        watchedAt: null,
      },
    },
  })
  @ApiNotFound('Billboard not found (the id is not a valid id)')
  status(@Token() token: TokenDto, @Param('billboardId') id: string) {
    this.requireCustomer(token);
    return this.service.status(token.identifier, id);
  }

  @Post(':billboardId')
  @ApiOperation({
    summary: 'Watch a board',
    description:
      'Customer only; no body. For boards that are not available yet: the customer gets one email (subject "A billboard you are watching is available", with a View board button to {FRONTEND_USER_BASEURL}/billboards/{id}) as soon as the board can be booked (checked every 10 minutes). Watching a board that is already available is allowed but sends no email. Watching twice changes nothing. Only approved boards can be watched (404 otherwise). Opening a watched board (GET /billboards/{id}) records a view for the admin Watch Board page.',
  })
  @ApiParam(BOARD_PARAM)
  @ApiCreatedExamples('The customer is watching the board', {
    comingSoon: {
      summary: 'Not available yet: an email goes out when it is',
      value: watchStateExample,
    },
    availableNow: {
      summary: 'Already available: no email (book it instead)',
      value: watchAvailableStateExample,
    },
  })
  @ApiNotFound('Billboard not found (no such board, or it is not approved yet)')
  watch(@Token() token: TokenDto, @Param('billboardId') id: string) {
    this.requireCustomer(token);
    return this.service.watch(token.identifier, id);
  }

  @Delete(':billboardId')
  @ApiOperation({
    summary: 'Stop watching a board (Remove from Watchlist)',
    description:
      'Customer only. Yes, Remove in the Remove from Watchlist dialog. The board leaves their watch list and no availability email goes out for it. Not watching it already is not an error. Watching it again later starts a new watch.',
  })
  @ApiParam(BOARD_PARAM)
  @ApiOk('The customer no longer watches the board', unwatchExample)
  @ApiNotFound('Billboard not found (the id is not a valid id)')
  unwatch(@Token() token: TokenDto, @Param('billboardId') id: string) {
    this.requireCustomer(token);
    return this.service.unwatch(token.identifier, id);
  }

  private requireCustomer(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.USER) {
      throw new ForbiddenException('Customer access required');
    }
  }
}
