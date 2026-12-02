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
import { ApiTags } from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  CreateAdminBillboardDto,
  PaginationFilter,
  SearchBillboardFilter,
} from '../dto/billboard.dto';
import { UpdateBillboardDTO } from '../dto/update-billboard.dto';
import { Billboard } from '../schema/billboard.schema';
import { getBoardStatus } from '../service/board-status';
import { BillboardService } from '../service/billboard.service';
import { BoardStatsService } from '../service/board-stats.service';

@ApiTags('Admin Billboards')
@Controller('billboards/admins')
export class AdminBillboardController {
  constructor(
    private readonly billboardService: BillboardService,
    private readonly boardStatsService: BoardStatsService,
  ) {}

  @Post()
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
      status: getBoardStatus(board.availableDate),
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
      photos: board.photos,
      description: board.description,
    };
  }

  @Patch('/:id')
  adminUpdateBillboard(
    @Param('id') id: string,
    @Body() payload: UpdateBillboardDTO,
  ) {
    return this.billboardService.updateBillboard(id, payload);
  }

  @Delete('/:id')
  deleteBillboard(@Param('id') id: string) {
    return this.billboardService.deleteBillboard(id);
  }

  @Post('/partners')
  partnerCreateBillboard(@Body() payload: Billboard) {
    return this.billboardService.createBillboard(payload);
  }

  @Get('/search')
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

  @Get('/analytics')
  billboardAnalytics() {
    return this.billboardService.analytics();
  }

  @Get('stats')
  getBoardStats(@Token() token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.boardStatsService.getStats();
  }

  @Get('/:id')
  async oneBillboard(@Param('id') id: string) {
    const board = await this.billboardService.getOneBillboard(id);

    return {
      ...board.toJSON(),
      status: getBoardStatus(board.availableDate),
    };
  }
}
