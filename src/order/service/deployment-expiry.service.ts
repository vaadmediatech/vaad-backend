import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import { DeploymentStatusEnum, OrderStatusEnum } from '../enum/order.enum';
import { Booking } from '../schema/booking.schema';
import { TIME_ZONE } from './booking-pricing';
import { OrderService } from './order.service';

/** At most this many campaigns per run; the next run takes the rest. */
export const EXPIRY_BATCH = 500;

/**
 * Moves campaigns to Expired (deploymentStatus COMPLETED) once their end
 * date has passed, whatever stage they reached. endDate is when the
 * campaign ends; older bookings without one end at startDate +
 * durationInMonths. Each expiry is dated on the tracker and logged in the
 * activity log, as when an admin completes the last stage.
 */
@Injectable()
export class DeploymentExpiryService {
  private readonly logger = new Logger(DeploymentExpiryService.name);

  constructor(
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    private readonly orderService: OrderService,
  ) {}

  @Cron('5 * * * *', { timeZone: TIME_ZONE })
  async expireEndedCampaigns(now = new Date()) {
    const ended = await this.bookings
      .find({
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: {
          $exists: true,
          $nin: [null, DeploymentStatusEnum.COMPLETED],
        },
        $or: [
          { endDate: { $lte: now } },
          {
            endDate: null,
            startDate: { $ne: null },
            $expr: {
              $lte: [
                {
                  $dateAdd: {
                    startDate: '$startDate',
                    unit: 'month',
                    amount: { $ifNull: ['$durationInMonths', 0] },
                    timezone: TIME_ZONE,
                  },
                },
                now,
              ],
            },
          },
        ],
      })
      .select('deploymentStatus')
      .sort({ endDate: 1, _id: 1 })
      .limit(EXPIRY_BATCH)
      .lean<{ _id: Types.ObjectId; deploymentStatus: DeploymentStatusEnum }[]>()
      .exec();

    let expired = 0;
    for (const booking of ended) {
      try {
        // Only from the stage read above: an admin's change in between wins.
        await this.orderService.updateDeploymentStatus(
          booking._id.toString(),
          DeploymentStatusEnum.COMPLETED,
          booking.deploymentStatus,
        );
        expired += 1;
      } catch (error) {
        this.logger.warn(
          `Could not expire campaign ${booking._id.toString()}: ${String(error)}`,
        );
      }
    }

    if (expired) {
      this.logger.log(`Expired ${expired} ended campaign(s)`);
    }
    return { expired };
  }
}
