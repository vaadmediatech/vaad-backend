/** What a customer notification is about. */
export enum UserNotificationTypeEnum {
  BOOKING_SUBMITTED = 'BOOKING_SUBMITTED',
  PAYMENT_SUCCESSFUL = 'PAYMENT_SUCCESSFUL',
  BOOKING_CONFIRMED = 'BOOKING_CONFIRMED',
  BOOKING_CANCELLED = 'BOOKING_CANCELLED',
  CAMPAIGN_UPDATE = 'CAMPAIGN_UPDATE',
  CAMPAIGN_LIVE = 'CAMPAIGN_LIVE',
  CAMPAIGN_ENDED = 'CAMPAIGN_ENDED',
  REFUND_PROCESSED = 'REFUND_PROCESSED',
  REFERRAL_REWARD = 'REFERRAL_REWARD',
  /** Reminders: sent by the daily job, not shown in Recent Activity. */
  PAYMENT_REMINDER = 'PAYMENT_REMINDER',
  CAMPAIGN_EXPIRING = 'CAMPAIGN_EXPIRING',
}

/** The Filter on Notification & Updates. */
export enum UserNotificationCategoryEnum {
  BOOKINGS = 'BOOKINGS',
  PAYMENTS = 'PAYMENTS',
  CAMPAIGNS = 'CAMPAIGNS',
  REFERRALS = 'REFERRALS',
}

/** What the "Action" link opens. */
export enum UserNotificationActionEnum {
  /** Resume & Pay / View Invoice for the order (entityId is the order). */
  PAY = 'PAY',
  /** The order (GET /orders/{entityId}). */
  VIEW_ORDER = 'VIEW_ORDER',
  /** The booking / campaign (entityId is the booking). */
  VIEW_CAMPAIGN = 'VIEW_CAMPAIGN',
  /** Renew Campaign for the booking (entityId is the booking). */
  RENEW = 'RENEW',
  /** The referrals page. */
  VIEW_REFERRALS = 'VIEW_REFERRALS',
}

export const USER_NOTIFICATION_CATEGORIES: Record<
  UserNotificationTypeEnum,
  UserNotificationCategoryEnum
> = {
  [UserNotificationTypeEnum.BOOKING_SUBMITTED]:
    UserNotificationCategoryEnum.BOOKINGS,
  [UserNotificationTypeEnum.BOOKING_CONFIRMED]:
    UserNotificationCategoryEnum.BOOKINGS,
  [UserNotificationTypeEnum.BOOKING_CANCELLED]:
    UserNotificationCategoryEnum.BOOKINGS,
  [UserNotificationTypeEnum.PAYMENT_SUCCESSFUL]:
    UserNotificationCategoryEnum.PAYMENTS,
  [UserNotificationTypeEnum.REFUND_PROCESSED]:
    UserNotificationCategoryEnum.PAYMENTS,
  [UserNotificationTypeEnum.PAYMENT_REMINDER]:
    UserNotificationCategoryEnum.PAYMENTS,
  [UserNotificationTypeEnum.CAMPAIGN_UPDATE]:
    UserNotificationCategoryEnum.CAMPAIGNS,
  [UserNotificationTypeEnum.CAMPAIGN_LIVE]:
    UserNotificationCategoryEnum.CAMPAIGNS,
  [UserNotificationTypeEnum.CAMPAIGN_ENDED]:
    UserNotificationCategoryEnum.CAMPAIGNS,
  [UserNotificationTypeEnum.CAMPAIGN_EXPIRING]:
    UserNotificationCategoryEnum.CAMPAIGNS,
  [UserNotificationTypeEnum.REFERRAL_REWARD]:
    UserNotificationCategoryEnum.REFERRALS,
};

export const REMINDER_TYPES = [
  UserNotificationTypeEnum.PAYMENT_REMINDER,
  UserNotificationTypeEnum.CAMPAIGN_EXPIRING,
];
