import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags, ApiParam } from '@nestjs/swagger';
import { PaginationFilter, SearchBillboardFilter } from '../dto/billboard.dto';
import { BillboardService } from '../service/billboard.service';
import { UpdateBillboardDTO } from '../dto/update-billboard.dto';
import { FavoriteBillboardService } from './../service/favorite-billboard.service';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { Billboard } from '../schema/billboard.schema';
import {
  ApiAuth,
  ApiOk,
  ApiCreated,
  ApiBadRequest,
  ApiNotFound,
  ApiConflict,
} from '@app/util/swagger/api-docs.decorators';
import {
  boardSearchPageExample,
  deletedBoardExample,
  presentedBoardExample,
  storedBoardExample,
} from '../docs/billboard.examples';

@ApiTags('Media Partner Billboards')
@ApiAuth()
@Controller('billboards/media-partners')
export class MediaPartnerBillboardController {
  constructor(
    private readonly billboardService: BillboardService,
    private readonly favoriteBillboardService: FavoriteBillboardService,
  ) {}

  @Post('/admins')
  @ApiOperation({
    summary: 'Create a board (legacy)',
    description: 'No auth check and no validation.',
  })
  @ApiCreated('The saved board document', storedBoardExample)
  adminCreateBillboard(@Body() payload: Billboard) {
    return this.billboardService.createBillboard(payload);
  }

  @Patch('/:id')
  @ApiOperation({
    summary: 'Edit a board',
  })
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiOk('The board document after the edit', storedBoardExample)
  @ApiBadRequest()
  @ApiNotFound('Billboard not found')
  adminUpdateBillboard(
    @Param('id') id: string,
    @Body() payload: UpdateBillboardDTO,
  ) {
    return this.billboardService.updateBillboard(id, payload);
  }

  @Delete('/:id')
  @ApiOperation({
    summary: 'Delete a board',
    description:
      '409 while the board has an unpaid or confirmed booking that has not ended.',
  })
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiOk('Deleted', deletedBoardExample)
  @ApiNotFound('Billboard not found')
  @ApiConflict(
    'This board has an active or upcoming booking, so it can’t be deleted. Cancel the booking or wait until it ends.',
  )
  deleteBillboard(@Param('id') id: string) {
    return this.billboardService.deleteBillboard(id);
  }

  @Post('/partners')
  @ApiOperation({
    summary: 'Create a board (legacy)',
    description: 'No auth check and no validation.',
  })
  @ApiCreated('The saved board document', storedBoardExample)
  partnerCreateBillboard(@Body() payload: Billboard) {
    return this.billboardService.createBillboard(payload);
  }

  @Get('/search')
  @ApiOperation({
    summary: 'Search boards (paged)',
  })
  @ApiOk('One page of boards', boardSearchPageExample)
  @ApiBadRequest()
  searchBillboards(
    @Query() payload: SearchBillboardFilter,
    @Query() pg: PaginationFilter,
    @Token() token: TokenDto,
  ) {
    return this.billboardService.searchBillboards(
      payload,
      pg,
      token?.identifier,
    );
  }

  @Get('/:id')
  @ApiOperation({
    summary: 'One board with pricing',
  })
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiOk('The board with pricing and booking state', presentedBoardExample)
  @ApiNotFound('Billboard not found')
  oneBillboard(@Param('id') id: string) {
    return this.billboardService.getOneBillboardWithPricing(id);
  }
}
