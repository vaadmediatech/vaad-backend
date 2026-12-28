import { AnyAdmin } from 'src/admin/admin-context';
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  ApiOperation,
  ApiTags,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import {
  FrequentlyBookedFilter,
  PaginationFilter,
  SearchBillboardFilter,
} from '../dto/billboard.dto';
import { BillboardService } from '../service/billboard.service';
import { LikeBillboardDto } from '../dto/update-billboard.dto';
import { FavoriteBillboardService } from '../service/favorite-billboard.service';
import { Token } from '@app/util';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { BillboardMediaTypeEnum } from '../enum/billboard.enum';
import {
  ApiAuth,
  ApiOk,
  ApiCreated,
  ApiBadRequest,
  ApiNotFound,
} from '@app/util/swagger/api-docs.decorators';
import {
  assetsExample,
  exploreExample,
  favoriteExample,
  frequentlyBookedExample,
  landingPageExample,
  presentedBoardExample,
} from '../docs/billboard.examples';

@ApiTags('Billboards')
@AnyAdmin()
@Controller('billboards')
export class BillboardController {
  constructor(
    private readonly billboardService: BillboardService,
    private readonly favoriteBillboardService: FavoriteBillboardService,
  ) {}

  @Get('/assets')
  @ApiOperation({
    summary: 'Dropdown options for the board filters',
    description:
      'services, mediaAndProductsTypes, orientation, printProductType, landmarks, statesAndCites, format, approvalStatus, visibility and illumination.',
  })
  @ApiOk(
    'No token needed. Shortened example: the real lists are longer.',
    assetsExample,
  )
  assets() {
    return this.billboardService.assets();
  }

  @Get('/explore')
  @ApiOperation({
    summary: 'Explore boards (paged)',
    description:
      'Approved boards only, filtered by the query. Returns { result } in the paged shape. Photos on every board are signed links that work for 1 hour (the bucket is private); refetch after that rather than caching them.',
  })
  @ApiOk(
    'No token needed. favorite is filled only when a token is sent.',
    exploreExample,
  )
  @ApiBadRequest()
  async searchBillboards(
    @Query() payload: SearchBillboardFilter,
    @Query() pg: PaginationFilter,
    @Token() token: TokenDto,
  ) {
    const result = await this.billboardService.searchBillboards(
      payload,
      { page: +pg.page, limit: +pg.limit },
      token?.identifier,
      { approvedOnly: true },
    );

    return { result };
  }

  @Get('/search')
  @ApiOperation({
    summary: 'Landing page boards, grouped by media type',
    description:
      'Approved boards only. Returns { landingPageBillboards: { <mediaType>: boards[] } }. Photos on every board are signed links that work for 1 hour (the bucket is private); refetch after that rather than caching them.',
  })
  @ApiBearerAuth()
  @ApiOk(
    'No token needed; send one to fill favorite. Up to 500 boards.',
    landingPageExample,
  )
  async ladingPageBillboards(
    @Query() payload: SearchBillboardFilter,
    @Token() token: TokenDto,
  ) {
    const result = await this.billboardService.searchBillboards(
      payload,
      { page: 1, limit: 500 },
      token?.identifier,
      { approvedOnly: true },
    );

    const landingPageBillboards = {
      [BillboardMediaTypeEnum.StaticBillboard]: result.foundItems.filter(
        (item) => item.mediaType === BillboardMediaTypeEnum.StaticBillboard,
      ),

      [BillboardMediaTypeEnum.LEDBillboard]: result.foundItems.filter(
        (item) => item.mediaType === BillboardMediaTypeEnum.LEDBillboard,
      ),

      [BillboardMediaTypeEnum.LamppostAdvertising]: result.foundItems.filter(
        (item) => item.mediaType === BillboardMediaTypeEnum.LamppostAdvertising,
      ),

      [BillboardMediaTypeEnum.AirportAdvertising]: result.foundItems.filter(
        (item) => item.mediaType === BillboardMediaTypeEnum.AirportAdvertising,
      ),
    };

    return { landingPageBillboards };
  }

  @Get('/frequently-booked')
  @ApiOperation({
    summary: 'Frequently Booked Boards (landing page)',
    description:
      'No login needed; send a customer token to fill favorite (the heart). Approved boards with the most bookings (cancelled bookings left out), most booked first; while few boards have bookings the newest approved boards fill the rest. Returns { boards }, each as on the board details page plus bookingCount and favorite. Card: status available shows "Available"; otherwise availableInDays > 0 shows "Available in {availableInDays} days" (reserved, live or unavailable boards show their status); productType or mediaType as the title; city, state; currentPrice per month; Book Now when bookable, else View (opens GET /billboards/{id}). Photos are signed links that work for 1 hour.',
  })
  @ApiBearerAuth()
  @ApiOk('Up to limit boards', frequentlyBookedExample)
  @ApiBadRequest('limit must not be greater than 12')
  async frequentlyBooked(
    @Query() { limit }: FrequentlyBookedFilter,
    @Token() token?: TokenDto,
  ) {
    const userId =
      token?.data?.role === RolesEnum.USER ? token.identifier : undefined;
    return {
      boards: await this.billboardService.frequentlyBooked(limit, userId),
    };
  }

  @Get('/:id')
  @ApiOperation({
    summary: 'Board details page',
    description:
      'The board with signed photo links (1 hour), price, discountedPrice, currentPrice, status, availableInDays, bookable and unavailableReason. 404 if it does not exist.',
  })
  @ApiAuth()
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiOk(
    'Photo links are signed and expire after 1 hour',
    presentedBoardExample,
  )
  @ApiNotFound('Billboard not found')
  async oneBillboard(@Param('id') id: string, @Token() token: TokenDto) {
    const board = await this.billboardService.getOneBillboardWithPricing(id);
    // A customer opening a board they watch counts as a view.
    if (token?.data?.role === RolesEnum.USER) {
      await this.billboardService.recordWatchView(token.identifier, id);
    }
    return board;
  }

  @Post('favorite')
  @ApiOperation({
    summary: 'Like or unlike a board (toggles)',
    description:
      'Signed-in users. Body: billboardId. Adds the board to the user favourites, or removes it if already there. Board lists and details show favorite: true for liked boards when a token is sent. The board id is not checked: an unknown id is still saved.',
  })
  @ApiAuth()
  @ApiCreated('status is like when added, unlike when removed', favoriteExample)
  @ApiBadRequest()
  likeBillboard(
    @Token() { identifier }: TokenDto,
    @Body() { billboardId }: LikeBillboardDto,
  ) {
    return this.favoriteBillboardService.saveFavorite(identifier, billboardId);
  }
}
