import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { paginateResult } from '@app/util';
import { PaginationDto } from '@app/util/pagination/dto/paginate.dto';
import { MediaPartnerIdService } from 'src/media-partner-id/service/media-partner-id.service';
import { DiscountService } from '../../discount/service/discount.service';
import {
  BillboardAvailability,
  CreateAdminBillboardDto,
  SearchBillboardFilter,
} from '../dto/billboard.dto';
import { mediaAndProductsTypes } from '../dto/media-type.dto';
import { NigeriaStateCityMap } from '../dto/state-city.dto';
import {
  BillBoardApprovalEnum,
  BillBoardFormatEnum,
  BillBoardIlluminationEnum,
  BillBoardOrientationEnum,
  BillBoardVisibilityEnum,
  BillboardLandmark,
  BillboardPrintProductType,
  BillboardServiceCategory,
  BillboardTargetAudience,
} from '../enum/billboard.enum';
import { Billboard } from '../schema/billboard.schema';
import { getBoardStatus } from './board-status';
import { FavoriteBillboardService } from './favorite-billboard.service';

@Injectable()
export class BillboardService {
  constructor(
    @InjectModel(Billboard.name)
    private readonly BillBoardModel: Model<Billboard>,
    private readonly favoriteBillboardService: FavoriteBillboardService,
    private readonly mediaPartnerIdService: MediaPartnerIdService,
    private readonly discountService: DiscountService,
  ) {}

  assets() {
    return {
      services: Object.values(BillboardServiceCategory),
      mediaAndProductsTypes,
      orientation: Object.values(BillBoardOrientationEnum),
      printProductType: Object.values(BillboardPrintProductType),
      landmarks: Object.values(BillboardLandmark),
      statesAndCites: NigeriaStateCityMap,
      targetAudience: Object.values(BillboardTargetAudience),
      format: Object.values(BillBoardFormatEnum),
      approvalStatus: Object.values(BillBoardApprovalEnum),
      visibility: Object.values(BillBoardVisibilityEnum),
      illumination: Object.values(BillBoardIlluminationEnum),
    };
  }

  async createBillboard(payload: Billboard) {
    return this.BillBoardModel.create(payload);
  }

  createAdminBillboard(dto: CreateAdminBillboardDto) {
    return this.createBoard(dto, BillBoardApprovalEnum.Approved);
  }

  createPartnerBillboard(
    dto: CreateAdminBillboardDto,
    partnerAccountId: string,
  ) {
    return this.createBoard(
      dto,
      BillBoardApprovalEnum.PENDING,
      partnerAccountId,
    );
  }

  private async createBoard(
    dto: CreateAdminBillboardDto,
    approvalStatus: BillBoardApprovalEnum,
    partnerAccountId?: string,
  ) {
    const products = mediaAndProductsTypes[dto.mediaType];

    if (!products?.includes(dto.productType)) {
      throw new BadRequestException(
        'Product Name must belong to the selected Media Type.',
      );
    }

    const state = dto.state.trim();
    const city = dto.city.trim();
    const cities = Object.prototype.hasOwnProperty.call(
      NigeriaStateCityMap,
      state,
    )
      ? NigeriaStateCityMap[state]
      : undefined;

    if (!cities?.includes(city)) {
      throw new BadRequestException('City must belong to the selected State.');
    }

    const now = new Date();
    let availableDate = now;

    if (dto.availability === BillboardAvailability.LATER) {
      availableDate = new Date(dto.availableDate ?? '');

      if (!(availableDate.getTime() > now.getTime())) {
        throw new BadRequestException(
          'Select a valid future availability date.',
        );
      }
    }

    const partnerCode = await this.mediaPartnerIdService.findByCode(
      dto.partnerId,
    );

    if (
      approvalStatus === BillBoardApprovalEnum.PENDING &&
      (!partnerAccountId ||
        partnerCode.mediaPartnerId?.toString() !== partnerAccountId)
    ) {
      throw new ForbiddenException(
        'This media partner ID is not assigned to your account.',
      );
    }

    const discount = dto.discountId
      ? await this.discountService.findById(dto.discountId)
      : undefined;

    return this.BillBoardModel.create({
      partnerId: partnerCode.code,
      availableDate,
      approvalStatus,
      mediaType: dto.mediaType,
      productType: dto.productType,
      discountId: discount?._id,
      price: dto.price,
      locationAddress: dto.locationAddress.trim(),
      landmark: dto.landmark.trim(),
      state,
      city,
      illumination: dto.illumination,
      format: dto.format,
      dimension: 'feet',
      width: dto.width,
      height: dto.height,
      photos: dto.photos ?? [],
      description: dto.description?.trim(),
    });
  }

  async updateBillboard(id: string, payload: Partial<Billboard>) {
    return this.BillBoardModel.findByIdAndUpdate(id, payload, {
      returnDocument: 'after',
    });
  }

  async deleteBillboard(id: string) {
    return this.BillBoardModel.findByIdAndDelete(id).orFail(
      new NotFoundException('Billboard not found'),
    );
  }

  async getOneBillboard(id: string) {
    return this.BillBoardModel.findById(id).orFail(
      new NotFoundException('Billboard not found'),
    );
  }

  async addFavoritesToBillboards(
    data: Billboard[],
    userId?: string,
  ): Promise<Billboard[]> {
    let favorites: string[] = [];

    if (userId) {
      const userFav =
        await this.favoriteBillboardService.getOrCreateFavorites(userId);
      favorites = userFav.favorites;
    }

    return data.map((item) => {
      const board = item as Billboard & { _id: { toString(): string } };
      board.favorite = favorites.includes(board._id.toString());
      return board;
    });
  }

  async searchBillboards(
    query: SearchBillboardFilter,
    pg: PaginationDto = { page: 1, limit: 10 },
    userId?: string,
  ) {
    const filter: Record<string, unknown> = {};
    const rate: { $gte?: number; $lte?: number } = {};

    if (query.maxRate !== undefined) {
      rate.$lte = query.maxRate;
    }

    if (query.minRate !== undefined) {
      rate.$gte = query.minRate;
    }

    if (rate.$gte !== undefined || rate.$lte !== undefined) {
      filter.rate = rate;
    }

    if (query.partnerId !== undefined) {
      filter.partnerId = query.partnerId;
    }

    if (query.locationAddress !== undefined) {
      filter.locationAddress = query.locationAddress;
    }

    if (query.state !== undefined) {
      filter.state = query.state;
    }

    if (query.city !== undefined) {
      filter.city = query.city;
    }

    if (query.landmark !== undefined) {
      filter.landmark = query.landmark;
    }

    if (query.mediaTypes !== undefined) {
      filter.mediaType = { $in: query.mediaTypes };
    }

    if (query.printProductTypes !== undefined) {
      filter.printProductType = { $in: query.printProductTypes };
    }

    if (query.targetAudiences !== undefined) {
      filter.targetAudience = { $in: query.targetAudiences };
    }

    if (query.serviceTypes !== undefined) {
      filter.serviceType = { $in: query.serviceTypes };
    }

    if (query.height !== undefined) {
      filter.height = query.height;
    }

    if (query.width !== undefined) {
      filter.width = query.width;
    }

    if (query.units !== undefined) {
      filter.units = query.units;
    }

    const response = await paginateResult<Billboard>(
      pg,
      filter,
      this.BillBoardModel as any,
      [],
    );

    const boards = await this.addFavoritesToBillboards(
      response.foundItems,
      userId,
    );
    const now = new Date();

    return {
      ...response,
      foundItems: boards.map((board) => {
        const row = board as Billboard & { toJSON?: () => Billboard };
        const item = row.toJSON?.() ?? row;

        return {
          ...item,
          favorite: row.favorite,
          status: getBoardStatus(row.availableDate, now),
        };
      }),
    };
  }

  analytics() {
    return {
      totalBoards: 1,
      pendingBoards: 0,
      declinedBoards: 1,
      approvedBoards: 0,
      totalMediaPartners: 1,
    };
  }

  async getBillboardsByIds(ids: string[]) {
    return this.BillBoardModel.find({ _id: { $in: ids } });
  }

  async getPartnerIds() {
    return this.BillBoardModel.distinct('partnerId');
  }
}
