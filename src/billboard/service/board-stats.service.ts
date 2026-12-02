import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron } from '@nestjs/schedule';
import { Model } from 'mongoose';
import { BoardStatsSnapshot } from '../schema/board-stats-snapshot.schema';
import { Billboard } from '../schema/billboard.schema';

const TIME_ZONE = 'Africa/Lagos';

const dayFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

type BoardCounts = {
  total: number;
  available: number;
};

function getLastWeekKey(now: Date): string {
  const day = new Date(`${dayFormatter.format(now)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 7);
  return day.toISOString().slice(0, 10);
}

function metric(count: number | null, lastWeekCount: number | null) {
  const changePercent =
    count !== null && lastWeekCount !== null && lastWeekCount > 0
      ? Number((((count - lastWeekCount) / lastWeekCount) * 100).toFixed(1))
      : null;

  return { count, lastWeekCount, changePercent };
}

@Injectable()
export class BoardStatsService {
  constructor(
    @InjectModel(Billboard.name)
    private readonly boards: Model<Billboard>,
    @InjectModel(BoardStatsSnapshot.name)
    private readonly snapshots: Model<BoardStatsSnapshot>,
  ) {}

  private async countBoards(now: Date): Promise<BoardCounts> {
    const [counts] = await this.boards
      .aggregate<BoardCounts>([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            available: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: [{ $type: '$availableDate' }, 'date'] },
                      { $lte: ['$availableDate', now] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
        { $project: { _id: 0, total: 1, available: 1 } },
      ])
      .exec();

    return counts ?? { total: 0, available: 0 };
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

  async getStats() {
    const now = new Date();

    const [current, lastWeek] = await Promise.all([
      this.countBoards(now),
      this.snapshots.findById(getLastWeekKey(now)).lean().exec(),
    ]);

    return {
      total: metric(current.total, lastWeek?.total ?? null),
      available: metric(current.available, lastWeek?.available ?? null),
      reserved: metric(null, null),
      live: metric(null, null),
    };
  }
}
