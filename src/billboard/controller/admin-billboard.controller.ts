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
  Post,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags, ApiParam } from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  CreateAdminBillboardDto,
  PaginationFilter,
  SearchBillboardFilter,
} from '../dto/billboard.dto';
import type { HydratedDocument } from 'mongoose';
import { UpdateAdminBillboardDto } from '../dto/update-billboard.dto';
import { ReviewBillboardDto } from '../dto/review-billboard.dto';
import { Billboard } from '../schema/billboard.schema';
import { getBoardStatus } from '../service/board-status';
import { BillboardService } from '../service/billboard.service';
import { BoardStatsService } from '../service/board-stats.service';
import { FileService } from 'src/file/service/file.service';
import { DiscountService } from 'src/discount/service/discount.service';
import {
  ApiAuth,
  ApiAdminOnly,
  ApiOk,
  ApiCreated,
  ApiBadRequest,
  ApiNotFound,
  ApiConflict,
} from '@app/util/swagger/api-docs.decorators';
import {
  adminBoardExample,
  analyticsExample,
  boardSearchPageExample,
  boardStatsExample,
  NEW_UPLOAD,
  PHOTO,
  createdBoardExample,
  deletedBoardExample,
  storedBoardExample,
} from '../docs/billboard.examples';

@ApiTags('Admin Billboards')
@ApiAuth()
@AdminSection(AdminSectionEnum.BOARDS)
@Controller('billboards/admins')
export class AdminBillboardController {
  constructor(
    private readonly billboardService: BillboardService,
    private readonly boardStatsService: BoardStatsService,
    private readonly fileService: FileService,
    private readonly discountService: DiscountService,
  ) {}

  @Post()
  @ApiOperation({
    summary: 'Add a board',
    description:
      'Unknown fields are rejected. Returns the new board with its status. Photos: send fileUrls from POST /files/uploads/many in photos; the response returns them signed for 1 hour.',
  })
  @ApiAdminOnly()
  @ApiCreated('The new board', createdBoardExample)
  @ApiBadRequest(
    'Product Name must belong to the selected Media Type.',
    'Select a valid future availability date.',
    'Unknown state "Lagoss". Use a state from /billboards/assets.',
    'City "Ikeja" does not belong to Abuja. When changing the state, send a city from that state too.',
  )
  @ApiNotFound('Media partner ID not found')
  async adminCreateBillboard(
    @Token() token: TokenDto,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    payload: CreateAdminBillboardDto,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    const board = await this.billboardService.createAdminBillboard(payload);

    return {
      _id: board._id.toString(),
      partnerId: board.partnerId,
      availableDate: board.availableDate,
      status: getBoardStatus(board),
      mediaType: board.mediaType,
      productType: board.productType,
      price: board.price,
      locationAddress: board.locationAddress,
      landmark: board.landmark,
      illumination: board.illumination,
      format: board.format,
      city: board.city,
      state: board.state,
      width: board.width,
      height: board.height,
      dimension: board.dimension,
      approvalStatus: board.approvalStatus,
      discountId: board.discountId?.toString(),
      photos: await this.fileService.toReadableUrls(board.photos),
      description: board.description,
    };
  }

  @Patch('/:id')
  @ApiOperation({
    summary: 'Edit a board (Edit Details)',
    description:
      'Send only what changed; unknown fields are rejected. Returns the board as GET /billboards/admins/{id} does. Setting approvalStatus to Approved on a media partner\u2019s board needs that partner\u2019s registration approved first (PATCH /media-partners/admins/{id}/verification).\n\n**Status dropdown** (approved boards; Pending boards show the badge only): send { "status": ... } alone.\n- available: open for booking now (an availableDate in the future becomes now).\n- reserved, live, unavailable: off the market (customers see it but cannot book or add it to the cart) until set back to available. The board keeps its availableDate.\n- unavailable with availableDate (the Select available date dialog): unavailable until that date, then available again on its own (customers see "available in N days" and Watch Board emails go out then). Send a future timestamp with a timezone, e.g. the picked day at 00:00 Lagos time: 2027-01-15T00:00:00+01:00. Cancel in the dialog sends nothing.\n\nThe response status, the table, the cards (GET /billboards/admins/stats) and the All Status filter (?status=) follow it. Each change is in the activity log.\n\n**Photos:** send the full list: the photos kept, as GET returned them (signed links are fine), plus fileUrls of new uploads. The response returns them signed for 1 hour; the database keeps the plain links.',
  })
  @ApiAdminOnly()
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiBody({
    type: UpdateAdminBillboardDto,
    examples: {
      reserved: { summary: 'Status: Reserved', value: { status: 'reserved' } },
      live: { summary: 'Status: Live', value: { status: 'live' } },
      unavailableUntil: {
        summary:
          'Status: Unavailable until a date (Select available date > Save)',
        value: {
          status: 'unavailable',
          availableDate: '2027-01-15T00:00:00+01:00',
        },
      },
      unavailable: {
        summary: 'Status: Unavailable (no date: until changed)',
        value: { status: 'unavailable' },
      },
      available: {
        summary: 'Status: Available (open for booking now)',
        value: { status: 'available' },
      },
      details: {
        summary: 'Edit Details',
        value: { price: 275000, locationAddress: 'Allen Avenue, Ikeja' },
      },
      photos: {
        summary: 'Photos: keep one (as shown) and add a new upload',
        value: { photos: [PHOTO, NEW_UPLOAD] },
      },
    },
  })
  @ApiOk('The board after the edit', {
    ...adminBoardExample,
    status: 'reserved',
  })
  @ApiBadRequest(
    'Approve this board before changing its status',
    'Send status or availability, not both',
    'availableDate goes with status unavailable or availability LATER',
    'Select a valid future availability date.',
    'availableDate must include a time and timezone',
    'status must be one of the following values: available, reserved, live, unavailable',
    'Product Name must belong to the selected Media Type.',
    'Select a valid future availability date.',
    'Unknown state "Lagoss". Use a state from /billboards/assets.',
    'City "Ikeja" does not belong to Abuja. When changing the state, send a city from that state too.',
    "Approve this media partner's registration before approving their boards",
  )
  @ApiNotFound('Billboard not found')
  async adminUpdateBillboard(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    payload: UpdateAdminBillboardDto,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    const board = await this.billboardService.updateAdminBillboard(id, payload);

    return this.toAdminView(board);
  }

  @Post('/:id/review')
  @ApiOperation({
    summary: 'Review a board (Review board dialog > Done)',
    description:
      'For boards with approvalStatus Pending (a media partner added or edited them). Fill the dialog from GET /billboards/admins/{id}. One option is ticked:\n- APPROVE (Approve & publish): approvalStatus Approved, so customers can see and book it. The partner\u2019s registration must be approved first.\n- REQUEST_CHANGES (Request changes): approvalStatus "Changes Requested"; note is required. When the partner edits the board it goes back to Pending for review.\n- CANCEL (Cancel board request): approvalStatus Declined.\n\nThe partner is emailed the decision with the note. Returns the board as GET /billboards/admins/{id} does, with reviewNote, reviewedAt and reviewedBy. Needs Boards MANAGE access; recorded in the activity log.',
  })
  @ApiAdminOnly()
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiBody({
    type: ReviewBillboardDto,
    examples: {
      approve: {
        summary: 'Approve & publish',
        value: { decision: 'APPROVE' },
      },
      changes: {
        summary: 'Request changes',
        value: {
          decision: 'REQUEST_CHANGES',
          note: 'Please upload a daytime photo that shows the full structure.',
        },
      },
      cancel: {
        summary: 'Cancel board request',
        value: { decision: 'CANCEL', note: 'This location is already listed.' },
      },
    },
  })
  @ApiOk('The board after the review', {
    ...adminBoardExample,
    approvalStatus: 'Approved',
    reviewNote: 'Looks good',
    reviewedAt: '2026-12-21T10:00:00.000Z',
    reviewedBy: '6b0f1c2a9d3e4f5a6b7c8d9e',
  })
  @ApiBadRequest(
    'Add a note telling the partner what to change',
    "Approve this media partner's registration before approving their boards",
    'decision must be one of the following values: APPROVE, REQUEST_CHANGES, CANCEL',
  )
  @ApiNotFound('Billboard not found')
  @ApiConflict(
    'This board is not waiting for review (it is Approved)',
    'This board was just reviewed by someone else. Reload and try again',
  )
  async reviewBillboard(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    payload: ReviewBillboardDto,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    const board = await this.billboardService.reviewBillboard(
      id,
      payload,
      token?.identifier,
    );
    return this.toAdminView(board);
  }

  @Delete('/:id')
  @ApiOperation({
    summary: 'Delete a board',
    description:
      '409 while the board has an unpaid or confirmed booking that has not ended. Also removes it from carts and favourites.',
  })
  @ApiAdminOnly()
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiOk('Deleted; also removed from carts and favourites', deletedBoardExample)
  @ApiNotFound('Billboard not found')
  @ApiConflict(
    'This board has an active or upcoming booking, so it can’t be deleted. Cancel the booking or wait until it ends.',
  )
  deleteBillboard(@Token() token: TokenDto, @Param('id') id: string) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.billboardService.deleteBillboard(id);
  }

  @Post('/partners')
  @ApiOperation({
    summary: 'Add a board for a partner (same as POST /billboards/admins)',
    description:
      'Admin only. Same body and rules as POST /billboards/admins, which new code should use. The board is Approved. Photos come back signed for 1 hour.',
  })
  @ApiAdminOnly()
  @ApiCreated('The saved board (photos signed)', storedBoardExample)
  @ApiBadRequest('Product Name must belong to the selected Media Type.')
  @ApiNotFound('Media partner ID not found')
  async partnerCreateBillboard(
    @Token() token: TokenDto,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    payload: CreateAdminBillboardDto,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
    return this.billboardService.withReadablePhotos(
      await this.billboardService.createAdminBillboard(payload),
    );
  }

  @Get()
  @ApiOperation({
    summary: 'The Boards table (paged)',
    description:
      'Same as /billboards/admins/search. Photos on every board are signed links that work for 1 hour (the bucket is private); refetch after that rather than caching them.',
  })
  @ApiAdminOnly()
  @ApiOk('One page of boards', boardSearchPageExample)
  @ApiBadRequest()
  listBillboards(
    @Query() payload: SearchBillboardFilter,
    @Query() pg: PaginationFilter,
    @Token() token: TokenDto,
  ) {
    return this.searchBillboards(payload, pg, token);
  }

  @Get('/search')
  @ApiOperation({
    summary: 'Search boards (paged)',
    description:
      'Includes boards not approved yet. Photos on every board are signed links that work for 1 hour (the bucket is private); refetch after that rather than caching them.',
  })
  @ApiAdminOnly()
  @ApiOk('One page of boards', boardSearchPageExample)
  @ApiBadRequest()
  searchBillboards(
    @Query() payload: SearchBillboardFilter,
    @Query() pg: PaginationFilter,
    @Token() token: TokenDto,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.billboardService.searchBillboards(
      payload,
      pg,
      token?.identifier,
    );
  }

  @Get('/analytics')
  @ApiOperation({
    summary: 'Board counts for analytics (placeholder)',
    description:
      'Returns fixed sample numbers, not real counts. Use /billboards/admins/stats.',
  })
  @ApiAdminOnly()
  @ApiOk('Fixed sample numbers', analyticsExample)
  billboardAnalytics(@Token() token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.billboardService.analytics();
  }

  @Get('stats')
  @ApiOperation({
    summary: 'Boards page cards',
    description:
      'Total, available, reserved and live boards, each compared to last week.',
  })
  @ApiAdminOnly()
  @ApiOk(
    'Each card: count now, count 7 days ago, and the change in percent (null when last week was 0)',
    boardStatsExample,
  )
  getBoardStats(@Token() token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.boardStatsService.getStats();
  }

  @Get('/:id')
  @ApiOperation({
    summary: 'One board, for the details page and Edit Details form',
    description:
      'price is the normal price; discountedPrice is what customers pay now. partnerId is the Media Partner ID; mediaPartnerId is the account _id of the partner it is assigned to (null if unassigned), for the link to GET /media-partners/admins/{id}/registration. After a Review board decision, reviewNote, reviewedAt and reviewedBy are set. Photos are signed links that work for 1 hour; the Edit Details form can send them back unchanged in photos.',
  })
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiAdminOnly()
  @ApiOk('The board', adminBoardExample)
  @ApiNotFound('Billboard not found')
  async oneBillboard(@Param('id') id: string, @Token() token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    const board = await this.billboardService.getOneBillboard(id);
    return this.toAdminView(board);
  }

  /** The board as the admin details page and Edit Details form read it. */
  private async toAdminView(board: HydratedDocument<Billboard>) {
    const json = board.toJSON();
    // `price` stays the normal price, so the Edit Details form saves it back
    // unchanged; discountedPrice is what customers pay right now.
    const [[pricing], partner] = await Promise.all([
      this.discountService.priceBoards([board]),
      this.billboardService.partnerOfBoard(board),
    ]);

    return {
      ...json,
      ...pricing,
      // The partner's account _id, for the Media Partner ID link.
      mediaPartnerId: partner?._id ?? null,
      // Stored photo URLs point at a private bucket; return signed ones.
      photos: await this.fileService.toReadableUrls(json.photos),
      status: getBoardStatus(board),
    };
  }
}
