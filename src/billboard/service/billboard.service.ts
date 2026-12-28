import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { InjectModel } from '@nestjs/mongoose';
import { boardReviewTemplate } from 'src/notification/templates/account-emails';
import { ReviewBillboardDto } from '../dto/review-billboard.dto';
import { HydratedDocument, isValidObjectId, Model, Types } from 'mongoose';
import { BoardWatch } from 'src/watch-board/schema/board-watch.schema';
import { FileService } from 'src/file/service/file.service';
import { paginateResult } from '@app/util';
import { PaginationDto } from '@app/util/pagination/dto/paginate.dto';
import { MediaPartnerIdService } from 'src/media-partner-id/service/media-partner-id.service';
import { DiscountService } from '../../discount/service/discount.service';
import {
  BillboardAvailability,
  CreateAdminBillboardDto,
  SearchBillboardFilter,
} from '../dto/billboard.dto';
import {
  UpdateAdminBillboardDto,
  UpdatePartnerBillboardDto,
} from '../dto/update-billboard.dto';
import { ActivityService } from 'src/activity/service/activity.service';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { mediaAndProductsTypes } from '../dto/media-type.dto';
import { NigeriaStateCityMap } from '../dto/state-city.dto';
import {
  BillBoardApprovalEnum,
  BillBoardFormatEnum,
  BillBoardIlluminationEnum,
  BillBoardOrientationEnum,
  BillBoardStatusEnum,
  BillBoardVisibilityEnum,
  BillboardLandmark,
  BillboardPrintProductType,
  BillboardServiceCategory,
  BoardReviewDecisionEnum,
} from '../enum/billboard.enum';
import { OPEN_BOOKING_STATUSES } from 'src/order/enum/order.enum';
import { Booking } from 'src/order/schema/booking.schema';
import { Cart } from 'src/order/schema/cart.schema';
import { Billboard } from '../schema/billboard.schema';
import { FavoriteBillboard } from '../schema/favorite-billboard.schema';
import {
  bookingBlockReason,
  daysUntil,
  getBoardStatus,
  HELD_BOARD_STATUSES,
} from './board-status';
import { FavoriteBillboardService } from './favorite-billboard.service';

@Injectable()
export class BillboardService {
  constructor(
    @InjectModel(Billboard.name)
    private readonly BillBoardModel: Model<Billboard>,
    @InjectModel(Booking.name)
    private readonly BookingModel: Model<Booking>,
    @InjectModel(Cart.name)
    private readonly CartModel: Model<Cart>,
    @InjectModel(FavoriteBillboard.name)
    private readonly FavoriteModel: Model<FavoriteBillboard>,
    @InjectModel(BoardWatch.name)
    private readonly boardWatchModel: Model<BoardWatch>,
    private readonly favoriteBillboardService: FavoriteBillboardService,
    private readonly mediaPartnerIdService: MediaPartnerIdService,
    private readonly discountService: DiscountService,
    private readonly fileService: FileService,
    private readonly activityService: ActivityService,
    private readonly configService: ConfigService,
    @InjectQueue('EMAIL_QUEUE') private readonly emailQueue: Queue,
  ) {}

  private readonly logger = new Logger(BillboardService.name);

  /** Adds a board event to the admin Activity History. */
  private recordBoardActivity(
    type: ActivityTypeEnum,
    board: HydratedDocument<Billboard>,
    status?: string,
  ) {
    return this.activityService.record({
      type,
      description: board.productType || board.mediaType || 'Billboard',
      subDescription:
        [board.city, board.state].filter(Boolean).join(', ') || undefined,
      status,
      entityType: ActivityEntityEnum.BILLBOARD,
      entityId: board._id,
    });
  }

  assets() {
    return {
      services: Object.values(BillboardServiceCategory),
      mediaAndProductsTypes,
      orientation: Object.values(BillBoardOrientationEnum),
      printProductType: Object.values(BillboardPrintProductType),
      landmarks: Object.values(BillboardLandmark),
      statesAndCites: NigeriaStateCityMap,
      format: Object.values(BillBoardFormatEnum),
      approvalStatus: Object.values(BillBoardApprovalEnum),
      visibility: Object.values(BillBoardVisibilityEnum),
      illumination: Object.values(BillBoardIlluminationEnum),
    };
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
    assertCityInState(state, city);

    const availableDate = resolveAvailableDate(
      dto.availability,
      dto.availableDate,
    );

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

    const board = await this.BillBoardModel.create({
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
      photos: this.fileService.toStoredUrls(dto.photos ?? []),
      description: dto.description?.trim(),
    });

    await this.recordBoardActivity(
      ActivityTypeEnum.BILLBOARD_ADDED,
      board,
      getBoardStatus(board),
    );
    return board;
  }

  /**
   * The admin Edit Details form. Applies only the fields sent, and checks
   * each against the same rules as create, pairing it with the board's
   * current value where a rule spans two fields (media/product, state/city).
   */
  async updateAdminBillboard(id: string, dto: UpdateAdminBillboardDto) {
    const board = await this.getOneBillboard(id);

    // A partner's boards go live only once the partner is verified.
    if (
      dto.approvalStatus === BillBoardApprovalEnum.Approved &&
      board.approvalStatus !== BillBoardApprovalEnum.Approved &&
      !(await this.mediaPartnerIdService.isPartnerVerified(board.partnerId))
    ) {
      throw new BadRequestException(
        "Approve this media partner's registration before approving their boards",
      );
    }
    const set: Partial<Billboard> = {};
    const unset: Record<string, 1> = {};

    if (dto.mediaType !== undefined || dto.productType !== undefined) {
      const mediaType = dto.mediaType ?? board.mediaType;
      const productType = (dto.productType ?? board.productType ?? '').trim();
      const products = (mediaAndProductsTypes as Record<string, string[]>)[
        mediaType
      ];

      if (!products?.includes(productType)) {
        throw new BadRequestException(
          'Product Name must belong to the selected Media Type.',
        );
      }

      set.mediaType = mediaType;
      set.productType = productType;
    }

    if (dto.state !== undefined || dto.city !== undefined) {
      const state = (dto.state ?? board.state ?? '').trim();
      const city = (dto.city ?? board.city ?? '').trim();
      assertCityInState(state, city);

      set.state = state;
      set.city = city;
    }

    if (dto.status !== undefined && dto.availability !== undefined) {
      throw new BadRequestException('Send status or availability, not both');
    }
    // Unavailable takes an optional date (the Select available date
    // dialog); availability LATER takes one too. Nothing else does.
    if (
      dto.availableDate !== undefined &&
      dto.availability === undefined &&
      dto.status !== BillBoardStatusEnum.UNAVAILABLE
    ) {
      throw new BadRequestException(
        'availableDate goes with status unavailable or availability LATER',
      );
    }

    if (dto.availability !== undefined) {
      set.availableDate = resolveAvailableDate(
        dto.availability,
        dto.availableDate,
      );
    }

    // The Status dropdown. Available opens the board from now. Unavailable
    // with a date: unavailable until then, available again from it on its
    // own. Otherwise the status holds the board until changed.
    const statusBefore = getBoardStatus(board);
    if (dto.status !== undefined) {
      const approval = dto.approvalStatus ?? board.approvalStatus;
      if (approval !== BillBoardApprovalEnum.Approved) {
        throw new BadRequestException(
          'Approve this board before changing its status',
        );
      }
      const now = new Date();
      set.adminStatusAt = now;
      if (dto.status === BillBoardStatusEnum.AVAILABLE) {
        unset.adminStatus = 1;
        if (!board.availableDate || board.availableDate > now) {
          set.availableDate = now;
        }
      } else if (
        dto.status === BillBoardStatusEnum.UNAVAILABLE &&
        dto.availableDate !== undefined
      ) {
        unset.adminStatus = 1;
        set.availableDate = resolveAvailableDate(
          BillboardAvailability.LATER,
          dto.availableDate,
        );
      } else {
        set.adminStatus = dto.status;
      }
    }

    if (dto.partnerId !== undefined) {
      const partnerCode = await this.mediaPartnerIdService.findByCode(
        dto.partnerId,
      );
      set.partnerId = partnerCode.code;
    }

    if (dto.discountId === null) {
      unset.discountId = 1;
    } else if (dto.discountId !== undefined) {
      const discount = await this.discountService.findById(dto.discountId);
      set.discountId = discount._id;
    }

    if (dto.locationAddress !== undefined) {
      set.locationAddress = dto.locationAddress.trim();
    }

    if (dto.description !== undefined) {
      const description = dto.description.trim();
      if (description) set.description = description;
      else unset.description = 1;
    }

    if (dto.photos !== undefined) {
      set.photos = this.fileService.toStoredUrls(dto.photos, board.photos);
    }

    const plainFields = [
      'price',
      'landmark',
      'visibility',
      'illumination',
      'format',
      'width',
      'height',
      'approvalStatus',
    ] as const;

    for (const field of plainFields) {
      if (dto[field] !== undefined) {
        (set as Record<string, unknown>)[field] = dto[field];
      }
    }

    const updated = await this.BillBoardModel.findByIdAndUpdate(
      id,
      { $set: set, $unset: unset },
      { returnDocument: 'after', runValidators: true },
    ).orFail(new NotFoundException('Billboard not found'));

    if (
      dto.approvalStatus !== undefined &&
      dto.approvalStatus !== board.approvalStatus
    ) {
      await this.recordBoardActivity(
        ActivityTypeEnum.BILLBOARD_APPROVAL_CHANGED,
        updated,
        updated.approvalStatus,
      );
    }
    const statusAfter = getBoardStatus(updated);
    if (dto.status !== undefined && statusAfter !== statusBefore) {
      await this.recordBoardActivity(
        ActivityTypeEnum.BILLBOARD_STATUS_CHANGED,
        updated,
        statusAfter,
      );
    }
    return updated;
  }

  /**
   * The admin Review board dialog, for boards waiting for review (Pending).
   * APPROVE lists the board (its partner must be verified), REQUEST_CHANGES
   * sends it back to the partner (their next edit makes it Pending again),
   * CANCEL declines it. The partner is emailed the decision and the note.
   */
  async reviewBillboard(id: string, dto: ReviewBillboardDto, adminId?: string) {
    const board = await this.getOneBillboard(id);
    if (board.approvalStatus !== BillBoardApprovalEnum.PENDING) {
      throw new ConflictException(
        `This board is not waiting for review (it is ${board.approvalStatus})`,
      );
    }

    const approvalStatus = {
      [BoardReviewDecisionEnum.APPROVE]: BillBoardApprovalEnum.Approved,
      [BoardReviewDecisionEnum.REQUEST_CHANGES]:
        BillBoardApprovalEnum.CHANGES_REQUESTED,
      [BoardReviewDecisionEnum.CANCEL]: BillBoardApprovalEnum.DECLINED,
    }[dto.decision];

    if (
      approvalStatus === BillBoardApprovalEnum.Approved &&
      !(await this.mediaPartnerIdService.isPartnerVerified(board.partnerId))
    ) {
      throw new BadRequestException(
        "Approve this media partner's registration before approving their boards",
      );
    }

    const note = dto.note?.trim();
    const set: Partial<Billboard> = { approvalStatus, reviewedAt: new Date() };
    const unset: Record<string, 1> = {};
    if (note) set.reviewNote = note;
    else unset.reviewNote = 1;
    if (adminId && Types.ObjectId.isValid(adminId)) {
      set.reviewedBy = new Types.ObjectId(adminId);
    }

    // Only while still Pending, so two admins can't both review it.
    const updated = await this.BillBoardModel.findOneAndUpdate(
      { _id: board._id, approvalStatus: BillBoardApprovalEnum.PENDING },
      { $set: set, $unset: unset },
      { returnDocument: 'after' },
    );
    if (!updated) {
      throw new ConflictException(
        'This board was just reviewed by someone else. Reload and try again',
      );
    }

    await this.activityService.record({
      type: ActivityTypeEnum.BILLBOARD_APPROVAL_CHANGED,
      description: updated.productType || updated.mediaType || 'Billboard',
      subDescription:
        [updated.city, updated.state].filter(Boolean).join(', ') || undefined,
      status: approvalStatus,
      entityType: ActivityEntityEnum.BILLBOARD,
      entityId: updated._id,
      ...(set.reviewedBy ? { actor: set.reviewedBy } : {}),
    });
    await this.emailReviewDecision(updated, dto.decision, note);
    return updated;
  }

  private async emailReviewDecision(
    board: HydratedDocument<Billboard>,
    decision: BoardReviewDecisionEnum,
    note?: string,
  ) {
    try {
      const partner = await this.mediaPartnerIdService.partnerOfCode(
        board.partnerId,
      );
      if (!partner?.email) return;

      const base = this.configService.get<string>(
        'FRONTEND_MEDIA_PARTNER_BASEURL',
        '',
      );
      const name = [board.productType, board.locationAddress || board.city]
        .filter(Boolean)
        .join(', ');
      const kind = {
        [BoardReviewDecisionEnum.APPROVE]: 'approved',
        [BoardReviewDecisionEnum.REQUEST_CHANGES]: 'changes',
        [BoardReviewDecisionEnum.CANCEL]: 'cancelled',
      }[decision] as 'approved' | 'changes' | 'cancelled';
      const subject = {
        approved: 'Your VAAD billboard is approved',
        changes: 'Your VAAD billboard needs changes',
        cancelled: 'Your VAAD billboard request was cancelled',
      }[kind];

      await this.emailQueue.add('send-email', {
        email: partner.email,
        subject,
        template: boardReviewTemplate({
          name: partner.fullName || partner.businessName || '',
          board: name || 'listing',
          decision: kind,
          note,
          link: `${base}/dashboard`,
        }),
      });
    } catch (error) {
      // The decision is saved; a failed email must not undo it.
      this.logger.error(`Could not queue the review email: ${String(error)}`);
    }
  }

  /**
   * A media partner editing their own board. The board must use a code
   * assigned to them, a new partnerId must be theirs too, and any change
   * sends the board back to Pending for an admin to review again.
   */
  async updatePartnerBillboard(
    id: string,
    dto: UpdatePartnerBillboardDto,
    partnerAccountId: string,
  ) {
    const board = await this.getOwnedBoard(id, partnerAccountId);

    if (dto.partnerId !== undefined) {
      const partnerCode = await this.mediaPartnerIdService.findByCode(
        dto.partnerId,
      );
      if (partnerCode.mediaPartnerId?.toString() !== partnerAccountId) {
        throw new ForbiddenException(
          'This media partner ID is not assigned to your account.',
        );
      }
    }

    if (Object.values(dto).every((value) => value === undefined)) {
      return board;
    }

    return this.updateAdminBillboard(id, {
      ...dto,
      approvalStatus: BillBoardApprovalEnum.PENDING,
    });
  }

  /**
   * Watch Board: a customer opening a board they watch counts as a view
   * (Last Viewed and High Purchase Intent on the admin Watch Board pages).
   */
  async recordWatchView(userId: string, billboardId: string) {
    if (!isValidObjectId(userId) || !isValidObjectId(billboardId)) return;
    await this.boardWatchModel
      .updateOne(
        {
          user: new Types.ObjectId(userId),
          billboard: new Types.ObjectId(billboardId),
          removedAt: null,
        },
        { $set: { lastViewedAt: new Date() }, $inc: { viewCount: 1 } },
      )
      .exec()
      .catch(() => undefined);
  }

  /** The partner account the board's Media Partner ID is assigned to. */
  partnerOfBoard(board: { partnerId?: string | null }) {
    return this.mediaPartnerIdService.partnerOfCode(board.partnerId);
  }

  /** The codes assigned to a partner account. */
  partnerCodes(partnerAccountId: string) {
    return this.mediaPartnerIdService.codesOf(partnerAccountId);
  }

  /** One of the partner's own boards, as GET /billboards/{id} shows it. */
  async getPartnerBillboardWithPricing(id: string, partnerAccountId: string) {
    const board = await this.getOwnedBoard(id, partnerAccountId);
    const [shown] = await this.presentBoards([board]);
    return shown;
  }

  /** A media partner deleting their own board; same rules as an admin. */
  async deletePartnerBillboard(id: string, partnerAccountId: string) {
    await this.getOwnedBoard(id, partnerAccountId);
    return this.deleteBillboard(id);
  }

  /** 404 if the board is missing, 403 if its code is not the partner's. */
  private async getOwnedBoard(id: string, partnerAccountId: string) {
    const board = await this.getOneBillboard(id);
    const codes = await this.mediaPartnerIdService.codesOf(partnerAccountId);
    if (!board.partnerId || !codes.includes(board.partnerId)) {
      throw new ForbiddenException(
        'This board does not belong to your account.',
      );
    }
    return board;
  }

  /**
   * Permanently deletes a board, its uploaded files, and the cart and
   * favourite entries that point at it. Refused while the board has a
   * pending or confirmed booking that hasn't ended, so a live or upcoming
   * campaign never loses its board.
   */
  async deleteBillboard(id: string) {
    const board = await this.getOneBillboard(id);
    const boardId = board._id.toString();
    const now = new Date();

    const activeBooking = await this.BookingModel.exists({
      billboard: boardId,
      status: { $in: OPEN_BOOKING_STATUSES },
      // Ends at startDate + durationInMonths; still running or upcoming.
      $expr: {
        $gte: [
          {
            $dateAdd: {
              startDate: '$startDate',
              unit: 'month',
              amount: { $ifNull: ['$durationInMonths', 0] },
            },
          },
          now,
        ],
      },
    });

    if (activeBooking) {
      throw new ConflictException(
        'This board has an active or upcoming booking, so it can’t be ' +
          'deleted. Cancel the booking or wait until it ends.',
      );
    }

    await this.BillBoardModel.deleteOne({ _id: board._id });
    await this.recordBoardActivity(ActivityTypeEnum.BILLBOARD_DELETED, board);

    await Promise.all([
      this.CartModel.deleteMany({ billboard: boardId }),
      this.boardWatchModel.deleteMany({ billboard: board._id }),
      this.FavoriteModel.updateMany(
        { favorites: boardId },
        { $pull: { favorites: boardId } },
      ),
    ]);

    // Uploads are keyed by file name, so another board may use the same
    // object; keep any file that is still referenced.
    const photos = board.photos ?? [];
    const stillUsed = new Set<string>(
      photos.length
        ? await this.BillBoardModel.distinct('photos', {
            photos: { $in: photos },
          })
        : [],
    );
    await this.fileService.deleteStoredFiles(
      photos.filter((url) => !stillUsed.has(url)),
    );

    return { id: boardId, deleted: true };
  }

  /**
   * A saved board as create and edit return it, with photos as signed
   * links (the stored ones answer 403: the bucket is private).
   */
  async withReadablePhotos(board: HydratedDocument<Billboard>) {
    const json = board.toJSON();
    return {
      ...json,
      photos: await this.fileService.toReadableUrls(json.photos),
    };
  }

  async getOneBillboard(id: string) {
    if (!isValidObjectId(id)) {
      throw new NotFoundException('Billboard not found');
    }

    return this.BillBoardModel.findById(id).orFail(
      new NotFoundException('Billboard not found'),
    );
  }

  /**
   * One board as the board details page shows it: see presentBoards.
   */
  async getOneBillboardWithPricing(id: string) {
    const board = await this.getOneBillboard(id);
    const [shown] = await this.presentBoards([board]);
    return shown;
  }

  /**
   * Boards as customers see them, in the same order:
   * - price, discountedPrice, discount (see DiscountService.priceBoards)
   * - currentPrice: what one month costs now, which is what orders charge
   * - photos: signed URLs, since the bucket is private
   * - status ("Available" or not, i.e. "Coming soon") and availableInDays
   * - bookable, and unavailableReason when it isn't: Book Now and Add to
   *   Cart should be disabled for boards that aren't bookable
   */
  async presentBoards(boards: HydratedDocument<Billboard>[], now = new Date()) {
    const pricing = await this.discountService.priceBoards(boards, now);

    return Promise.all(
      boards.map(async (board, index) => {
        const item = board.toJSON();
        const reason = bookingBlockReason(board, now);

        return {
          ...item,
          ...pricing[index],
          currentPrice: pricing[index].discountedPrice ?? pricing[index].price,
          photos: await this.fileService.toReadableUrls(item.photos),
          status: getBoardStatus(board, now),
          availableInDays: daysUntil(board.availableDate, now),
          bookable: reason === null,
          unavailableReason: reason,
        };
      }),
    );
  }

  /**
   * Frequently Booked Boards on the landing page: approved boards with the
   * most bookings (cancelled ones left out), most booked first. While few
   * boards have bookings, the newest approved boards fill the rest, so the
   * section is never empty. Each board is as presentBoards shows it, plus
   * bookingCount and favorite.
   */
  async frequentlyBooked(limit: number, userId?: string, now = new Date()) {
    const ranked = await this.BookingModel.aggregate<{
      _id: Types.ObjectId;
      count: number;
    }>([
      { $match: { status: { $in: OPEN_BOOKING_STATUSES } } },
      { $group: { _id: '$billboard', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      // Extra rows, since some boards may since be unapproved or deleted.
      { $limit: limit * 5 },
    ]).exec();
    const counts = new Map(ranked.map((r) => [String(r._id), r.count]));

    const approved = { approvalStatus: BillBoardApprovalEnum.Approved };
    const booked = await this.BillBoardModel.find({
      ...approved,
      _id: { $in: ranked.map((r) => r._id) },
    }).exec();
    booked.sort(
      (a, b) =>
        (counts.get(String(b._id)) ?? 0) - (counts.get(String(a._id)) ?? 0),
    );
    const boards = booked.slice(0, limit);

    if (boards.length < limit) {
      const newest = await this.BillBoardModel.find({
        ...approved,
        _id: { $nin: boards.map((b) => b._id) },
      })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit - boards.length)
        .exec();
      boards.push(...newest);
    }

    const [shown, liked] = await Promise.all([
      this.presentBoards(boards, now),
      this.addFavoritesToBillboards(
        boards.map((b) => ({ _id: b._id }) as unknown as Billboard),
        userId,
      ),
    ]);
    return shown.map((board, index) => ({
      ...board,
      bookingCount: counts.get(String(boards[index]._id)) ?? 0,
      favorite: liked[index].favorite ?? false,
    }));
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
    options: { approvedOnly?: boolean; partnerCodes?: string[] } = {},
  ) {
    const filter: Record<string, unknown> = {};

    // Public search must never surface pending or declined boards.
    if (options.approvedOnly) {
      filter.approvalStatus = BillBoardApprovalEnum.Approved;
    }

    const now = new Date();

    // The schema field is `price`; minRate/maxRate keep their old names
    // so existing clients don't break.
    const price: { $gte?: number; $lte?: number } = {};

    if (query.maxRate !== undefined) {
      price.$lte = query.maxRate;
    }

    if (query.minRate !== undefined) {
      price.$gte = query.minRate;
    }

    if (price.$gte !== undefined || price.$lte !== undefined) {
      filter.price = price;
    }

    // Ticked pricing checkboxes: a board matches if it falls in any of them.
    if (query.priceRanges?.length) {
      filter.$or = query.priceRanges.map((range) => {
        const [min, max] = range.split('-');
        const bounds: { $gte?: number; $lte?: number } = {};
        if (min) bounds.$gte = Number(min);
        if (max) bounds.$lte = Number(max);
        return { price: bounds };
      });
    }

    // As getBoardStatus: available once availableDate has passed, unless
    // an admin set the board Reserved, Live or Unavailable. $nin and $not
    // also match boards without the field.
    const availableNow = {
      availableDate: { $lte: now },
      adminStatus: { $nin: HELD_BOARD_STATUSES },
    };
    const notYet = {
      adminStatus: { $nin: HELD_BOARD_STATUSES },
      availableDate: { $not: { $lte: now } },
    };
    const and: Record<string, unknown>[] = [];

    // Both or neither ticked means no availability filter.
    const availability = new Set(query.availability ?? []);
    if (availability.size === 1) {
      and.push(
        availability.has(BillBoardStatusEnum.AVAILABLE)
          ? availableNow
          : { $or: [{ adminStatus: { $in: HELD_BOARD_STATUSES } }, notYet] },
      );
    }

    // The admin table's All Status dropdown.
    if (query.status === 'pending') {
      and.push({ approvalStatus: BillBoardApprovalEnum.PENDING });
    } else if (query.status) {
      and.push({ approvalStatus: BillBoardApprovalEnum.Approved });
      if (query.status === BillBoardStatusEnum.AVAILABLE) {
        and.push(availableNow);
      } else if (query.status === BillBoardStatusEnum.UNAVAILABLE) {
        and.push({
          $or: [{ adminStatus: BillBoardStatusEnum.UNAVAILABLE }, notYet],
        });
      } else {
        and.push({ adminStatus: query.status });
      }
    }
    if (and.length) filter.$and = and;

    if (query.partnerId !== undefined) {
      filter.partnerId = query.partnerId;
    }

    // A media partner's search: only boards under their own codes.
    if (options.partnerCodes) {
      filter.partnerId =
        query.partnerId !== undefined
          ? query.partnerId
          : { $in: options.partnerCodes };
    }

    if (query.locationAddress !== undefined) {
      filter.locationAddress = query.locationAddress;
    }

    if (query.state?.length) {
      filter.state = { $in: query.state };
    }

    if (query.city !== undefined) {
      filter.city = query.city;
    }

    if (query.landmark?.length) {
      filter.landmark = { $in: query.landmark };
    }

    if (query.mediaTypes !== undefined) {
      filter.mediaType = { $in: query.mediaTypes };
    }

    if (query.productTypes !== undefined) {
      filter.productType = { $in: query.productTypes };
    }

    if (query.printProductTypes !== undefined) {
      filter.printProductType = { $in: query.printProductTypes };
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
    const pricing = await this.discountService.priceBoards(boards, now);

    return {
      ...response,
      foundItems: await Promise.all(
        boards.map(async (board, index) => {
          const row = board as Billboard & { toJSON?: () => Billboard };
          const item = row.toJSON?.() ?? row;

          return {
            ...item,
            ...pricing[index],
            // Stored photo URLs point at a private bucket; return signed ones.
            photos: await this.fileService.toReadableUrls(item.photos),
            favorite: row.favorite,
            status: getBoardStatus(row, now),
            availableInDays: daysUntil(row.availableDate, now),
          };
        }),
      ),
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

  /**
   * Board id → what the board costs per month right now: the discounted
   * price while a discount runs, otherwise the normal price.
   */
  async getCurrentPricesByIds(ids: string[]): Promise<Map<string, number>> {
    const boards = await this.getBillboardsByIds(ids);
    const pricing = await this.discountService.priceBoards(boards);

    return new Map(
      boards.map((board, index) => [
        board._id.toString(),
        pricing[index].discountedPrice ?? pricing[index].price,
      ]),
    );
  }

  async getPartnerIds() {
    return this.BillBoardModel.distinct('partnerId');
  }
}

/** NOW is the current time; LATER must be a valid date in the future. */
function resolveAvailableDate(
  availability: BillboardAvailability,
  availableDate: string | undefined,
): Date {
  const now = new Date();

  if (availability !== BillboardAvailability.LATER) {
    return now;
  }

  const date = new Date(availableDate ?? '');

  if (!(date.getTime() > now.getTime())) {
    throw new BadRequestException('Select a valid future availability date.');
  }

  return date;
}

/**
 * State must be a key of NigeriaStateCityMap and city one of its cities.
 * Search matches these exactly, so a bad pair would hide the board.
 */
function assertCityInState(state: string, city: string): void {
  const cities = Object.prototype.hasOwnProperty.call(
    NigeriaStateCityMap,
    state,
  )
    ? NigeriaStateCityMap[state]
    : undefined;

  if (!cities) {
    throw new BadRequestException(
      `Unknown state "${state}". Use a state from /billboards/assets.`,
    );
  }

  if (!cities.includes(city)) {
    throw new BadRequestException(
      `City "${city}" does not belong to ${state}. ` +
        'When changing the state, send a city from that state too.',
    );
  }
}
