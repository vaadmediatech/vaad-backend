import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { InjectQueue } from '@nestjs/bullmq';
import { Cron } from '@nestjs/schedule';
import { Queue } from 'bullmq';
import { DateTime } from 'luxon';
import { Model, PipelineStage, Types } from 'mongoose';
import { Billboard } from 'src/billboard/schema/billboard.schema';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { BillBoardApprovalEnum } from 'src/billboard/enum/billboard.enum';
import {
  bookingBlockReason,
  HELD_BOARD_STATUSES,
} from 'src/billboard/service/board-status';
import {
  boardAvailableTemplate,
  watchNudgeTemplate,
} from 'src/notification/templates/account-emails';
import { TIME_ZONE } from 'src/order/service/booking-pricing';
import { metric } from 'src/transaction/service/admin-transaction.service';
import { User } from 'src/users/schema/users.schema';
import {
  MyWatchesDto,
  WatchedBoardsDto,
  WatchListDto,
} from '../dto/watch-board.dto';
import { BoardWatch } from '../schema/board-watch.schema';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Distinct boards active within 24 hours that make High Purchase Intent. */
export const HIGH_INTENT_BOARDS = 3;
/** One nudge per customer per day. */
const NUDGE_GAP_MS = DAY_MS;

/** My Watchlist reads at most this many watches (newest first). */
const MAX_SAVED_BOARDS = 500;

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type BoardFields = {
  _id: Types.ObjectId;
  mediaType?: string;
  productType?: string;
  locationAddress?: string;
  city?: string;
  state?: string;
  approvalStatus?: string;
  availableDate?: Date | null;
  adminStatus?: string | null;
};

/** The board's name as the admin pages show it (boards have no title). */
export const boardName = (board?: Partial<BoardFields> | null) =>
  board?.productType || board?.mediaType || 'Billboard';

/** "Lekki, Lagos": city and state, else the street address. */
export const boardLocation = (board?: Partial<BoardFields> | null) =>
  [board?.city, board?.state].filter(Boolean).join(', ') ||
  board?.locationAddress ||
  '';

/** Digital for LED or digital screens, Static otherwise. */
export const boardType = (board?: Partial<BoardFields> | null) =>
  /led|digital|screen/i.test(
    `${board?.mediaType ?? ''} ${board?.productType ?? ''}`,
  )
    ? 'Digital'
    : 'Static';

/** Bookable: approved and available (as on the board page). */
const isAvailable = (board: Partial<BoardFields> | null, at: Date) =>
  !!board &&
  bookingBlockReason(
    {
      approvalStatus: board.approvalStatus,
      availableDate: board.availableDate,
      adminStatus: board.adminStatus,
    },
    at,
  ) === null;

const BOARD_FIELDS =
  'mediaType productType locationAddress city state approvalStatus availableDate adminStatus';

/**
 * Watch Board: customers watch boards that are not available yet and get
 * an email when they are; admins see who is watching what, nudge them and
 * take them off the list.
 */
@Injectable()
export class WatchBoardService {
  private readonly logger = new Logger(WatchBoardService.name);

  constructor(
    @InjectModel(BoardWatch.name) private readonly watches: Model<BoardWatch>,
    @InjectModel(Billboard.name) private readonly boards: Model<Billboard>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly billboardService: BillboardService,
    private readonly configService: ConfigService,
    @InjectQueue('EMAIL_QUEUE') private readonly emailQueue: Queue,
  ) {}

  // ---------------------------------------------------------------- customer

  /**
   * Watch a board. Watching again after unwatching (or after an admin took
   * the customer off the list) starts a fresh watch. A board that is
   * already available is marked as notified, so no email goes out for it.
   */
  async watch(userId: string, billboardId: string, now = new Date()) {
    const board = await this.findBoard(billboardId);
    if (board.approvalStatus !== BillBoardApprovalEnum.Approved) {
      throw new NotFoundException('Billboard not found');
    }
    const user = this.objectId(userId, 'Customer not found');
    const available = isAvailable(board, now);

    const existing = await this.watches
      .findOne({ user, billboard: board._id })
      .lean()
      .exec();
    if (existing && !existing.removedAt) {
      return this.watchState(existing, board, now);
    }
    const saved = await this.watches
      .findOneAndUpdate(
        { user, billboard: board._id },
        {
          $set: {
            watchedAt: now,
            removedAt: null,
            notifiedAt: available ? now : null,
          },
          $unset: { removedBy: 1 },
          $setOnInsert: { viewCount: 0 },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .lean()
      .exec();
    return this.watchState(saved, board, now);
  }

  async unwatch(userId: string, billboardId: string) {
    const user = this.objectId(userId, 'Customer not found');
    const billboard = this.objectId(billboardId, 'Billboard not found');
    await this.watches
      .updateOne(
        { user, billboard, removedAt: null },
        { $set: { removedAt: new Date() } },
      )
      .exec();
    return { billboardId, watching: false };
  }

  /** Is the customer watching this board? For the Watch button. */
  async status(userId: string, billboardId: string) {
    const user = this.objectId(userId, 'Customer not found');
    const billboard = this.objectId(billboardId, 'Billboard not found');
    const watch = await this.watches
      .findOne({ user, billboard, removedAt: null })
      .lean()
      .exec();
    return {
      billboardId,
      watching: !!watch,
      watchedAt: watch?.watchedAt ?? null,
    };
  }

  /**
   * My Watchlist cards: boards saved, how many can be booked now and how
   * many cannot; boardTypes feeds the Board Type filter.
   */
  async myStats(userId: string, now = new Date()) {
    const saved = await this.savedBoards(userId, now);
    const available = saved.filter((row) => row.available).length;
    const boardTypes = [
      ...new Set(
        saved
          .map((row) => row.board.mediaType)
          .filter((type): type is string => !!type),
      ),
    ].sort((a, b) => a.localeCompare(b));
    return {
      totalSaved: saved.length,
      available,
      unavailable: saved.length - available,
      boardTypes,
    };
  }

  /**
   * Watched Billboards: the customer's watch list, newest first, as board
   * cards, with Search and the Availability and Board Type filters.
   * Boards deleted since are left out.
   */
  async mine(userId: string, dto: MyWatchesDto, now = new Date()) {
    const { page = 1, limit = 10, search, availability, mediaTypes } = dto;
    let rows = await this.savedBoards(userId, now);

    const text = search?.trim();
    if (text) {
      const pattern = new RegExp(escapeRegex(text), 'i');
      rows = rows.filter(({ board }) =>
        [
          boardName(board),
          board.mediaType,
          board.locationAddress,
          board.city,
          board.state,
        ].some((value) => !!value && pattern.test(value)),
      );
    }
    if (availability) {
      const wanted = availability === 'available';
      rows = rows.filter((row) => row.available === wanted);
    }
    if (mediaTypes?.length) {
      const types = new Set(mediaTypes.map((type) => type.toLowerCase()));
      rows = rows.filter((row) =>
        types.has((row.board.mediaType ?? '').toLowerCase()),
      );
    }

    const shownRows = rows.slice((page - 1) * limit, page * limit);
    const boards = await this.boards
      .find({ _id: { $in: shownRows.map((row) => row.board._id) } })
      .exec();
    const shown = await this.billboardService.presentBoards(boards);
    const byId = new Map(
      shown.map((board) => [String(board._id), board] as const),
    );
    return this.page(
      shownRows
        .filter((row) => byId.has(String(row.board._id)))
        .map((row) => ({
          watchedAt: row.watchedAt,
          available: row.available,
          billboard: byId.get(String(row.board._id)),
        })),
      rows.length,
      page,
      limit,
    );
  }

  /**
   * The customer's live watches with their boards, newest first, deleted
   * boards left out. A watch list is short, so it is filtered in memory
   * with the same availability rule as the board page.
   */
  private async savedBoards(userId: string, now: Date) {
    const user = this.objectId(userId, 'Customer not found');
    const watches = await this.watches
      .find({ user, removedAt: null })
      .sort({ watchedAt: -1, _id: -1 })
      .select('billboard watchedAt')
      .limit(MAX_SAVED_BOARDS)
      .lean()
      .exec();
    if (!watches.length) return [];
    const boards = await this.boards
      .find({ _id: { $in: watches.map((watch) => watch.billboard) } })
      .select(BOARD_FIELDS)
      .lean<BoardFields[]>()
      .exec();
    const byId = new Map(boards.map((board) => [String(board._id), board]));
    return watches.flatMap((watch) => {
      const board = byId.get(String(watch.billboard));
      return board
        ? [
            {
              watchedAt: watch.watchedAt,
              board,
              available: isAvailable(board, now),
            },
          ]
        : [];
    });
  }

  /**
   * Every 10 minutes: email customers whose watched board has become
   * available (approved and past its available date), once per watch.
   */
  @Cron('*/10 * * * *', { timeZone: TIME_ZONE })
  async notifyAvailable(now = new Date()) {
    const pending = await this.watches
      .aggregate<{
        _id: Types.ObjectId;
        board: BoardFields;
        user: { fullName?: string; email: string; deletedAt?: Date | null };
      }>([
        { $match: { removedAt: null, notifiedAt: null } },
        {
          $lookup: {
            from: this.boards.collection.name,
            localField: 'billboard',
            foreignField: '_id',
            as: 'board',
          },
        },
        { $unwind: '$board' },
        {
          $match: {
            'board.approvalStatus': BillBoardApprovalEnum.Approved,
            'board.availableDate': { $lte: now },
            'board.adminStatus': { $nin: HELD_BOARD_STATUSES },
          },
        },
        {
          $lookup: {
            from: this.users.collection.name,
            localField: 'user',
            foreignField: '_id',
            as: 'user',
          },
        },
        { $unwind: '$user' },
        { $limit: 500 },
      ])
      .exec();

    const base = this.configService.get<string>('FRONTEND_USER_BASEURL', '');
    let sent = 0;
    for (const row of pending) {
      // Claim it first, so two runs never email twice.
      const claimed = await this.watches
        .updateOne(
          { _id: row._id, notifiedAt: null },
          { $set: { notifiedAt: now } },
        )
        .exec();
      if (!claimed.modifiedCount || row.user.deletedAt) continue;
      await this.email(
        row.user.email,
        'A billboard you are watching is available',
        boardAvailableTemplate(
          row.user.fullName ?? '',
          { name: boardName(row.board), location: boardLocation(row.board) },
          `${base}/billboards/${String(row.board._id)}`,
        ),
      );
      sent++;
    }
    return { sent };
  }

  // ------------------------------------------------------------------- admin

  /**
   * Total Watches (customers watching a board), Boards Watched (distinct
   * boards) and Available Boards (watched boards that can be booked now),
   * each against 7 days ago, rebuilt from watch and removal dates.
   */
  async getStats(now = new Date()) {
    const weekAgo = new Date(now.getTime() - WEEK_MS);
    const counts = async (at: Date) => {
      const [row] = await this.watches
        .aggregate<{ total: number; boards: number; available: number }>([
          {
            $match: {
              watchedAt: { $lte: at },
              $or: [{ removedAt: null }, { removedAt: { $gt: at } }],
            },
          },
          ...this.joinLiveCustomers(),
          {
            $lookup: {
              from: this.boards.collection.name,
              localField: 'billboard',
              foreignField: '_id',
              as: 'board',
            },
          },
          { $unwind: '$board' },
          {
            $group: {
              _id: '$billboard',
              watches: { $sum: 1 },
              available: {
                $max: {
                  $and: [
                    {
                      $eq: [
                        '$board.approvalStatus',
                        BillBoardApprovalEnum.Approved,
                      ],
                    },
                    { $lte: ['$board.availableDate', at] },
                    {
                      $ne: [{ $ifNull: ['$board.availableDate', null] }, null],
                    },
                    {
                      $not: [
                        {
                          $in: [
                            { $ifNull: ['$board.adminStatus', ''] },
                            HELD_BOARD_STATUSES,
                          ],
                        },
                      ],
                    },
                  ],
                },
              },
            },
          },
          {
            $group: {
              _id: null,
              total: { $sum: '$watches' },
              boards: { $sum: 1 },
              available: { $sum: { $cond: ['$available', 1, 0] } },
            },
          },
        ])
        .exec();
      return row ?? { total: 0, boards: 0, available: 0 };
    };
    const [current, lastWeek] = await Promise.all([
      counts(now),
      counts(weekAgo),
    ]);
    return {
      totalWatches: metric(current.total, lastWeek.total),
      boardsWatched: metric(current.boards, lastWeek.boards),
      availableBoards: metric(current.available, lastWeek.available),
    };
  }

  /** The Billboard and Location dropdowns: what customers are watching. */
  async filters() {
    const rows = await this.watches
      .aggregate<{ _id: Types.ObjectId; board: BoardFields }>([
        { $match: { removedAt: null } },
        ...this.joinLiveCustomers(),
        { $group: { _id: '$billboard' } },
        {
          $lookup: {
            from: this.boards.collection.name,
            localField: '_id',
            foreignField: '_id',
            as: 'board',
          },
        },
        { $unwind: '$board' },
      ])
      .exec();
    const billboards = rows
      .map((row) => ({
        billboardId: row._id,
        name: boardName(row.board),
        location: boardLocation(row.board),
      }))
      .sort((a, b) =>
        `${a.name} ${a.location}`.localeCompare(`${b.name} ${b.location}`),
      );
    const places = new Map<string, { state: string; city: string | null }>();
    for (const { board } of rows) {
      if (!board.state) continue;
      const key = `${board.city ?? ''}|${board.state}`;
      places.set(key, { state: board.state, city: board.city ?? null });
    }
    const locations = [...places.values()]
      .map((place) => ({
        ...place,
        label: [place.city, place.state].filter(Boolean).join(', '),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return { billboards, locations };
  }

  /**
   * The Watch Boards table: one row per customer, latest watch first. The
   * filters pick the watches that count; the row shows those boards.
   */
  async list(dto: WatchListDto) {
    const { page = 1, limit = 10 } = dto;
    const watchMatch: Record<string, unknown> = { removedAt: null };
    if (dto.billboardId) {
      watchMatch.billboard = new Types.ObjectId(dto.billboardId);
    }
    const watched = this.dayRange(dto.from, dto.to);
    if (watched) watchMatch.watchedAt = watched;

    const boardMatch: Record<string, unknown> = {};
    if (dto.state) boardMatch['board.state'] = this.exact(dto.state);
    if (dto.city) boardMatch['board.city'] = this.exact(dto.city);

    const search = dto.search?.trim();
    const pattern = search ? new RegExp(escapeRegex(search), 'i') : null;

    const pipeline: PipelineStage[] = [
      { $match: watchMatch },
      {
        $lookup: {
          from: this.boards.collection.name,
          localField: 'billboard',
          foreignField: '_id',
          as: 'board',
        },
      },
      { $unwind: '$board' },
      ...(Object.keys(boardMatch).length ? [{ $match: boardMatch }] : []),
      ...this.joinLiveCustomers(),
      ...(pattern
        ? [
            {
              $match: {
                $or: [
                  { 'customer.fullName': pattern },
                  { 'customer.email': pattern },
                  { 'board.productType': pattern },
                  { 'board.mediaType': pattern },
                  { 'board.city': pattern },
                  { 'board.state': pattern },
                  { 'board.locationAddress': pattern },
                ],
              },
            },
          ]
        : []),
      { $sort: { watchedAt: -1, _id: -1 } },
      {
        $group: {
          _id: '$user',
          customer: { $first: '$customer' },
          latest: { $first: '$watchedAt' },
          boards: {
            $push: {
              _id: '$board._id',
              mediaType: '$board.mediaType',
              productType: '$board.productType',
              locationAddress: '$board.locationAddress',
              city: '$board.city',
              state: '$board.state',
            },
          },
        },
      },
      { $sort: { latest: -1, _id: -1 } },
      {
        $facet: {
          rows: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          total: [{ $count: 'count' }],
        },
      },
    ];

    const [result] = await this.watches
      .aggregate<{
        rows: {
          _id: Types.ObjectId;
          customer: { fullName?: string; email: string };
          latest: Date;
          boards: BoardFields[];
        }[];
        total: { count: number }[];
      }>(pipeline)
      .exec();
    const count = result?.total[0]?.count ?? 0;
    return this.page(
      (result?.rows ?? []).map((row) => {
        const names = row.boards.map((board) => boardName(board));
        return {
          customerId: row._id,
          customerName: row.customer.fullName ?? null,
          email: row.customer.email,
          /** Billboards Viewed: the boards, newest watch first. */
          billboards: row.boards.map((board) => ({
            billboardId: board._id,
            name: boardName(board),
            location: boardLocation(board),
          })),
          billboardsLabel: names.join(', '),
          /** The most recently watched board's location. */
          location: boardLocation(row.boards[0]),
          watchedOn: row.latest,
          boardCount: row.boards.length,
        };
      }),
      count,
      page,
      limit,
    );
  }

  /** Details: intent banner, Customer details and Watch Information. */
  async details(customerId: string, now = new Date()) {
    const user = await this.findCustomer(customerId);
    const watches = await this.watches
      .find({ user: user._id, removedAt: null })
      .lean()
      .exec();
    if (!watches.length) {
      throw new NotFoundException('This customer is not watching any boards');
    }
    const activity = watches.map((watch) =>
      Math.max(watch.watchedAt.getTime(), watch.lastViewedAt?.getTime() ?? 0),
    );
    const last = Math.max(...activity);
    const recent = activity.filter((at) => at > last - DAY_MS).length;
    const lastNudge = Math.max(
      0,
      ...watches.map((watch) => watch.nudgedAt?.getTime() ?? 0),
    );

    return {
      customerId: user._id,
      intent:
        recent >= HIGH_INTENT_BOARDS
          ? {
              level: 'HIGH',
              title: 'High Purchase Intent',
              message: `Customer has viewed ${recent} billboards within 24 hours.`,
              boards: recent,
            }
          : null,
      customer: {
        customerId: user._id,
        name: user.fullName ?? null,
        email: user.email,
        phoneNumber: user.phoneNumber ?? null,
        status: user.status,
      },
      watchInfo: {
        totalBoardsWatching: watches.length,
        firstWatched: new Date(
          Math.min(...watches.map((watch) => watch.watchedAt.getTime())),
        ),
        lastActivity: new Date(last),
      },
      lastNudgedAt: lastNudge ? new Date(lastNudge) : null,
      canNudge: now.getTime() - lastNudge >= NUDGE_GAP_MS,
    };
  }

  /** Details: the boards table, last viewed first. */
  async customerBoards(customerId: string, dto: WatchedBoardsDto) {
    const user = await this.findCustomer(customerId);
    const { page = 1, limit = 7 } = dto;
    const now = new Date();
    const pipeline: PipelineStage[] = [
      { $match: { user: user._id, removedAt: null } },
      {
        $addFields: {
          lastViewed: { $ifNull: ['$lastViewedAt', '$watchedAt'] },
        },
      },
      { $sort: { lastViewed: -1, _id: -1 } },
      {
        $facet: {
          rows: [
            { $skip: (page - 1) * limit },
            { $limit: limit },
            {
              $lookup: {
                from: this.boards.collection.name,
                localField: 'billboard',
                foreignField: '_id',
                as: 'board',
              },
            },
            { $unwind: { path: '$board', preserveNullAndEmptyArrays: true } },
          ],
          total: [{ $count: 'count' }],
        },
      },
    ];
    const [result] = await this.watches
      .aggregate<{
        rows: (BoardWatch & {
          _id: Types.ObjectId;
          lastViewed: Date;
          board?: BoardFields;
        })[];
        total: { count: number }[];
      }>(pipeline)
      .exec();
    return this.page(
      (result?.rows ?? []).map((row) => ({
        billboardId: row.billboard,
        // null when the board was deleted since.
        name: row.board ? boardName(row.board) : null,
        location: row.board ? boardLocation(row.board) : null,
        type: row.board ? boardType(row.board) : null,
        mediaType: row.board?.mediaType ?? null,
        watchedAt: row.watchedAt,
        lastViewedAt: row.lastViewed,
        viewCount: row.viewCount ?? 0,
        available: isAvailable(row.board ?? null, now),
      })),
      result?.total[0]?.count ?? 0,
      page,
      limit,
    );
  }

  /** Nudge Customer: an email listing their watched boards, once a day. */
  async nudge(customerId: string, now = new Date()) {
    const info = await this.details(customerId, now);
    if (!info.canNudge) {
      throw new BadRequestException(
        'This customer was nudged in the last 24 hours',
      );
    }
    const user = await this.findCustomer(customerId);
    const watches = await this.watches
      .find({ user: user._id, removedAt: null })
      .sort({ watchedAt: -1 })
      .limit(10)
      .lean()
      .exec();
    const boards = await this.boards
      .find({ _id: { $in: watches.map((watch) => watch.billboard) } })
      .select(BOARD_FIELDS)
      .lean<BoardFields[]>()
      .exec();
    await this.watches
      .updateMany(
        { user: user._id, removedAt: null },
        { $set: { nudgedAt: now } },
      )
      .exec();
    const base = this.configService.get<string>('FRONTEND_USER_BASEURL', '');
    await this.email(
      user.email,
      'Still interested in these billboards?',
      watchNudgeTemplate(
        user.fullName ?? '',
        boards.map((board) => ({
          name: boardName(board),
          location: boardLocation(board),
          available: isAvailable(board, now),
        })),
        `${base}/watch-boards`,
      ),
    );
    return { customerId: user._id, nudged: true, nudgedAt: now };
  }

  /**
   * Delete From Watch List: the customer leaves the page. If they watch a
   * board again they come back.
   */
  async remove(customerId: string, adminId?: string) {
    const user = await this.findCustomer(customerId);
    const result = await this.watches
      .updateMany(
        { user: user._id, removedAt: null },
        {
          $set: {
            removedAt: new Date(),
            ...(adminId && Types.ObjectId.isValid(adminId)
              ? { removedBy: new Types.ObjectId(adminId) }
              : {}),
          },
        },
      )
      .exec();
    if (!result.modifiedCount) {
      throw new NotFoundException('This customer is not watching any boards');
    }
    return {
      customerId: user._id,
      removed: true,
      boardsRemoved: result.modifiedCount,
    };
  }

  // ----------------------------------------------------------------- helpers

  /** Joins the customer and drops watches of deleted customers. */
  private joinLiveCustomers(): PipelineStage[] {
    return [
      {
        $lookup: {
          from: this.users.collection.name,
          localField: 'user',
          foreignField: '_id',
          as: 'customer',
        },
      },
      { $unwind: '$customer' },
      { $match: { 'customer.deletedAt': null } },
    ];
  }

  private watchState(
    watch: { watchedAt: Date } | null,
    board: BoardFields,
    now: Date,
  ) {
    return {
      billboardId: board._id,
      watching: true,
      watchedAt: watch?.watchedAt ?? now,
      available: isAvailable(board, now),
    };
  }

  private async findBoard(id: string) {
    const board = await this.boards
      .findById(this.objectId(id, 'Billboard not found'))
      .select(BOARD_FIELDS)
      .lean<BoardFields>()
      .exec();
    if (!board) throw new NotFoundException('Billboard not found');
    return board;
  }

  private async findCustomer(id: string) {
    const user = await this.users
      .findOne({
        _id: this.objectId(id, 'Customer not found'),
        deletedAt: null,
      })
      .lean<User & { _id: Types.ObjectId }>()
      .exec();
    if (!user) throw new NotFoundException('Customer not found');
    return user;
  }

  private objectId(id: string, message: string) {
    if (!Types.ObjectId.isValid(id)) throw new NotFoundException(message);
    return new Types.ObjectId(id);
  }

  private exact(text: string) {
    return new RegExp(`^${escapeRegex(text.trim())}$`, 'i');
  }

  /** Whole Lagos days. */
  private dayRange(from?: string, to?: string) {
    if (!from && !to) return null;
    if (from && to && from > to) {
      throw new BadRequestException('from must be on or before to');
    }
    const day = (date: string) =>
      DateTime.fromISO(date, { zone: TIME_ZONE }).startOf('day');
    return {
      ...(from ? { $gte: day(from).toJSDate() } : {}),
      ...(to ? { $lt: day(to).plus({ days: 1 }).toJSDate() } : {}),
    };
  }

  private page<T>(rows: T[], count: number, page: number, limit: number) {
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: rows,
    };
  }

  private async email(to: string, subject: string, template: string) {
    await this.emailQueue
      .add('send-email', { email: to, subject, template })
      .catch((error: unknown) =>
        this.logger.error(`Could not queue the email: ${String(error)}`),
      );
  }
}
