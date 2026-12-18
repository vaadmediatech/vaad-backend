import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { BillBoardStatusEnum } from '../enum/billboard.enum';
import { HELD_BOARD_STATUSES } from './board-status';
import { Cron } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import {
  OPEN_BOOKING_STATUSES,
  OrderStatusEnum,
} from 'src/order/enum/order.enum';
import { Booking } from 'src/order/schema/booking.schema';
import { BoardStatsSnapshot } from '../schema/board-stats-snapshot.schema';
import { Billboard } from '../schema/billboard.schema';

export const TIME_ZONE = 'Africa/Lagos';
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const dayFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

type BoardCounts = {
  total: number;
  available: number;
  reserved: number;
  live: number;
};

type BookedBoard = { _id: Types.ObjectId; live: boolean };

export function getLastWeekKey(now: Date): string {
  const day = new Date(`${dayFormatter.format(now)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 7);
  return day.toISOString().slice(0, 10);
}

function metric(count: number, lastWeekCount: number | null | undefined) {
  const last = lastWeekCount ?? null;
  const changePercent =
    last !== null && last > 0
      ? Number((((count - last) / last) * 100).toFixed(1))
      : null;

  return { count, lastWeekCount: last, changePercent };
}

/**
 * The Boards page cards. Each board counts in at most one of
 * available / reserved / live:
 * - live: a CONFIRMED booking is running now (startDate <= now < end);
 * - reserved: otherwise, a PENDING or CONFIRMED booking hasn't ended
 *   (pending, or confirmed but not started yet);
 * - available: otherwise, its availableDate has passed.
 * An admin can also set a board Reserved, Live or Unavailable on the
 * Boards table (adminStatus): Live and Reserved then count as such, and
 * none of the three counts as available. adminStatus is the board's
 * current setting, so past counts use it too.
 * A booking ends at startDate + durationInMonths, as in deleteBillboard.
 */
@Injectable()
export class BoardStatsService {
  constructor(
    @InjectModel(Billboard.name)
    private readonly boards: Model<Billboard>,
    @InjectModel(Booking.name)
    private readonly bookings: Model<Booking>,
    @InjectModel(BoardStatsSnapshot.name)
    private readonly snapshots: Model<BoardStatsSnapshot>,
  ) {}

  /**
   * Boards with a booking that hadn't ended at `now`, and whether it was
   * running. Bookings made after `now` are left out, so a past `now`
   * gives that moment's picture (using each booking's current status).
   */
  private findBookedBoards(now: Date) {
    return this.bookings
      .aggregate<BookedBoard>([
        {
          $match: {
            billboard: { $ne: null },
            createdAt: { $lte: now },
            status: { $in: OPEN_BOOKING_STATUSES },
          },
        },
        {
          $addFields: {
            endsAt: {
              $dateAdd: {
                startDate: '$startDate',
                unit: 'month',
                amount: { $ifNull: ['$durationInMonths', 0] },
              },
            },
          },
        },
        { $match: { endsAt: { $gt: now } } },
        {
          $group: {
            _id: '$billboard',
            live: {
              $max: {
                $and: [
                  { $eq: ['$status', OrderStatusEnum.CONFIRMED] },
                  { $lte: ['$startDate', now] },
                ],
              },
            },
          },
        },
      ])
      .exec();
  }

  private async countBoards(now: Date): Promise<BoardCounts> {
    const booked = await this.findBookedBoards(now);

    const liveIds = booked.filter((b) => b.live).map((b) => b._id);
    const reservedIds = booked.filter((b) => !b.live).map((b) => b._id);
    const bookedIds = booked.map((b) => b._id);

    // Counting through the boards collection skips bookings whose board
    // was deleted; boards added after `now` didn't exist yet.
    const existed = { createdAt: { $lte: now } };

    const isLive = {
      $or: [
        { _id: { $in: liveIds } },
        { adminStatus: BillBoardStatusEnum.LIVE },
      ],
    };
    const [total, available, reserved, live] = await Promise.all([
      this.boards.countDocuments(existed).exec(),
      this.boards
        .countDocuments({
          ...existed,
          availableDate: { $lte: now },
          adminStatus: { $nin: HELD_BOARD_STATUSES },
          _id: { $nin: bookedIds },
        })
        .exec(),
      this.boards
        .countDocuments({
          ...existed,
          $or: [
            { _id: { $in: reservedIds } },
            { adminStatus: BillBoardStatusEnum.RESERVED },
          ],
          $nor: [isLive],
        })
        .exec(),
      this.boards.countDocuments({ ...existed, ...isLive }).exec(),
    ]);

    return { total, available, reserved, live };
  }

  @Cron('0 0 * * *', { timeZone: TIME_ZONE })
  async captureDailySnapshot(): Promise<void> {
    const now = new Date();
    const counts = await this.countBoards(now);

    await this.snapshots
      .updateOne(
        { _id: dayFormatter.format(now) },
        { $setOnInsert: { capturedAt: now, ...counts } },
        { upsert: true },
      )
      .exec();
  }

  /**
   * Today's counts, each against seven days ago: the daily snapshot when
   * one was taken, otherwise counts rebuilt from boards' and bookings'
   * createdAt (bookings keep their current status, so a booking cancelled
   * since then no longer counts). changePercent is null only when last
   * week's count is 0.
   */
  async getStats() {
    const now = new Date();
    const weekAgo = new Date(now.getTime() - WEEK_MS);

    const [current, snapshot, rebuilt] = await Promise.all([
      this.countBoards(now),
      this.snapshots.findById(getLastWeekKey(now)).lean().exec(),
      this.countBoards(weekAgo),
    ]);

    return {
      total: metric(current.total, snapshot?.total ?? rebuilt.total),
      available: metric(
        current.available,
        snapshot?.available ?? rebuilt.available,
      ),
      reserved: metric(
        current.reserved,
        snapshot?.reserved ?? rebuilt.reserved,
      ),
      live: metric(current.live, snapshot?.live ?? rebuilt.live),
    };
  }
}
