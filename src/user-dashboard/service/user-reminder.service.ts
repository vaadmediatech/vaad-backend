import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron } from '@nestjs/schedule';
import { DateTime } from 'luxon';
import { Model, Types } from 'mongoose';
import { ActivityEntityEnum } from 'src/activity/enum/activity.enum';
import {
  UserNotificationActionEnum,
  UserNotificationTypeEnum,
} from 'src/notification/enum/user-notification.enum';
import { UserNotificationService } from 'src/notification/service/user-notification.service';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { Order } from 'src/order/schema/order.schema';
import { TIME_ZONE } from 'src/order/service/booking-pricing';
import { endOf, UserDashboardService } from './user-dashboard.service';

const HOUR_MS = 60 * 60 * 1000;

/** A payment reminder goes out once an unpaid booking is this old. */
export const PAYMENT_REMINDER_AFTER_HOURS = 24;

/** Customers whose unpaid orders are checked per run. */
const BATCH = 500;

const naira = (amount: number) =>
  `₦${amount.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

/**
 * The customer reminders, each sent once (bell and Notification & Updates):
 * - Payment Reminder: an order still unpaid a day after it was made, while
 *   it can still be paid.
 * - Campaign Expiring Soon: a campaign 7 days or less from its end.
 */
@Injectable()
export class UserReminderService {
  private readonly logger = new Logger(UserReminderService.name);

  constructor(
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    private readonly dashboard: UserDashboardService,
    private readonly notifications: UserNotificationService,
  ) {}

  @Cron('15 * * * *', { timeZone: TIME_ZONE })
  async run(now = new Date()) {
    try {
      const [payments, expiring] = await Promise.all([
        this.paymentReminders(now),
        this.expiringReminders(now),
      ]);
      if (payments || expiring) {
        this.logger.log(
          `Sent ${payments} payment and ${expiring} expiry reminders`,
        );
      }
    } catch (error) {
      this.logger.error(
        'Customer reminders failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async paymentReminders(now: Date) {
    const before = new Date(
      now.getTime() - PAYMENT_REMINDER_AFTER_HOURS * HOUR_MS,
    );
    const users = await this.orders
      .distinct('userId', {
        status: PaymentStatusEnum.PENDING,
        createdAt: { $lte: before },
      })
      .exec();
    let sent = 0;
    for (const user of users.slice(0, BATCH)) {
      const payable = await this.dashboard.payableOrders(
        new Types.ObjectId(String(user)),
        now,
      );
      for (const { order } of payable) {
        if (order.createdAt > before) continue;
        const isNew = await this.notifications.remind({
          user: order.userId,
          type: UserNotificationTypeEnum.PAYMENT_REMINDER,
          title: 'Payment Reminder',
          message: `You have an outstanding payment of ${naira(order.totalAmount)} for booking ${order.bookingRef}.`,
          action: UserNotificationActionEnum.PAY,
          entityType: ActivityEntityEnum.ORDER,
          entityId: order._id,
          dedupeKey: `payment-reminder:${String(order._id)}`,
        });
        if (isNew) sent++;
      }
    }
    return sent;
  }

  async expiringReminders(now: Date) {
    const soon = await this.dashboard.expiringCampaigns(null, now);
    let sent = 0;
    for (const booking of soon) {
      if (!booking.user) continue;
      const end = endOf(booking) as Date;
      const days = Math.max(
        1,
        Math.ceil((end.getTime() - now.getTime()) / (24 * HOUR_MS)),
      );
      const board =
        booking.billboard?.productType || booking.billboard?.mediaType;
      const on = DateTime.fromJSDate(end)
        .setZone(TIME_ZONE)
        .toFormat('d LLLL yyyy');
      const isNew = await this.notifications.remind({
        user: booking.user,
        type: UserNotificationTypeEnum.CAMPAIGN_EXPIRING,
        title: 'Campaign Expiring Soon',
        message: `Your campaign${board ? ` on ${board}` : ''} (${booking.reference}) will expire in ${days} day${days === 1 ? '' : 's'}, on ${on}. Renew now to continue.`,
        action: UserNotificationActionEnum.RENEW,
        entityType: ActivityEntityEnum.BOOKING,
        entityId: booking._id,
        dedupeKey: `campaign-expiring:${String(booking._id)}`,
      });
      if (isNew) sent++;
    }
    return sent;
  }
}
