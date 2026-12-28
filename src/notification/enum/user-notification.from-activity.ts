import { ActivityTypeEnum } from 'src/activity/enum/activity.enum';
import {
  DEPLOYMENT_STATUS_LABELS,
  DeploymentStatusEnum,
} from 'src/order/enum/order.enum';
import {
  UserNotificationActionEnum,
  UserNotificationTypeEnum,
} from './user-notification.enum';

type ActivityLike = {
  type: ActivityTypeEnum;
  description: string;
  status?: string;
};

export type CustomerNotificationText = {
  type: UserNotificationTypeEnum;
  title: string;
  message: string;
  action: UserNotificationActionEnum;
};

const naira = (amount: number) =>
  `₦${amount.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

/**
 * What the customer is told about an activity recorded with them as its
 * actor, or null when it is not for them. paid is the order's amount and
 * booking reference, for Payment successful.
 */
export function customerNotificationOf(
  activity: ActivityLike,
  paid?: { amount?: number; bookingRef?: string },
): CustomerNotificationText | null {
  const what = activity.description;
  switch (activity.type) {
    case ActivityTypeEnum.NEW_BOOKING_ORDER:
      return {
        type: UserNotificationTypeEnum.BOOKING_SUBMITTED,
        title: 'Booking request submitted',
        message: `You requested booking ${what}.`,
        action: UserNotificationActionEnum.VIEW_ORDER,
      };
    case ActivityTypeEnum.PAYMENT_RECEIVED: {
      const amount = paid?.amount != null ? `of ${naira(paid.amount)} ` : '';
      const ref = paid?.bookingRef ?? what;
      return {
        type: UserNotificationTypeEnum.PAYMENT_SUCCESSFUL,
        title: 'Payment successful',
        message: `Your payment ${amount}for ${ref} was successful.`,
        action: UserNotificationActionEnum.VIEW_ORDER,
      };
    }
    case ActivityTypeEnum.BOOKING_CONFIRMED:
      return {
        type: UserNotificationTypeEnum.BOOKING_CONFIRMED,
        title: 'Campaign approved',
        message: `Your campaign ${what} has been approved.`,
        action: UserNotificationActionEnum.VIEW_CAMPAIGN,
      };
    case ActivityTypeEnum.BOOKING_CANCELLED:
      return {
        type: UserNotificationTypeEnum.BOOKING_CANCELLED,
        title: 'Booking cancelled',
        message: `Your booking ${what} has been cancelled.`,
        action: UserNotificationActionEnum.VIEW_CAMPAIGN,
      };
    case ActivityTypeEnum.DEPLOYMENT_STATUS_CHANGED: {
      const status = activity.status as DeploymentStatusEnum | undefined;
      if (status === DeploymentStatusEnum.LIVE) {
        return {
          type: UserNotificationTypeEnum.CAMPAIGN_LIVE,
          title: 'Campaign is live',
          message: `Your campaign ${what} is now live!`,
          action: UserNotificationActionEnum.VIEW_CAMPAIGN,
        };
      }
      if (status === DeploymentStatusEnum.COMPLETED) {
        return {
          type: UserNotificationTypeEnum.CAMPAIGN_ENDED,
          title: 'Campaign ended',
          message: `Your campaign ${what} has ended. Renew it to keep your ad up.`,
          action: UserNotificationActionEnum.RENEW,
        };
      }
      const label = status ? DEPLOYMENT_STATUS_LABELS[status] : undefined;
      if (!label) return null;
      return {
        type: UserNotificationTypeEnum.CAMPAIGN_UPDATE,
        title: 'Campaign update',
        message: `Your campaign ${what} is now at ${label}.`,
        action: UserNotificationActionEnum.VIEW_CAMPAIGN,
      };
    }
    case ActivityTypeEnum.PAYMENT_REFUNDED:
      return {
        type: UserNotificationTypeEnum.REFUND_PROCESSED,
        title: 'Refund processed',
        message: `A refund for ${what} has been processed.`,
        action: UserNotificationActionEnum.VIEW_ORDER,
      };
    case ActivityTypeEnum.REFERRAL_REWARD_EARNED:
      return {
        type: UserNotificationTypeEnum.REFERRAL_REWARD,
        title: 'Referral reward earned',
        message: `You earned ${what}.`,
        action: UserNotificationActionEnum.VIEW_REFERRALS,
      };
    default:
      return null;
  }
}
