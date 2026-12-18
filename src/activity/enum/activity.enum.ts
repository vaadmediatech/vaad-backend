/** The Activity History tabs. */
export enum ActivityCategoryEnum {
  BOOKINGS_ORDERS = 'BOOKINGS_ORDERS',
  PAYMENT = 'PAYMENT',
  BOARDS = 'BOARDS',
  OTHER = 'OTHER',
}

export enum ActivityTypeEnum {
  NEW_BOOKING_ORDER = 'NEW_BOOKING_ORDER',
  BOOKING_CONFIRMED = 'BOOKING_CONFIRMED',
  BOOKING_CANCELLED = 'BOOKING_CANCELLED',
  DEPLOYMENT_STATUS_CHANGED = 'DEPLOYMENT_STATUS_CHANGED',
  PAYMENT_RECEIVED = 'PAYMENT_RECEIVED',
  PAYMENT_REFUNDED = 'PAYMENT_REFUNDED',
  BILLBOARD_ADDED = 'BILLBOARD_ADDED',
  BILLBOARD_APPROVAL_CHANGED = 'BILLBOARD_APPROVAL_CHANGED',
  BILLBOARD_DELETED = 'BILLBOARD_DELETED',
  BILLBOARD_STATUS_CHANGED = 'BILLBOARD_STATUS_CHANGED',
  PARTNER_REGISTRATION_SUBMITTED = 'PARTNER_REGISTRATION_SUBMITTED',
  PARTNER_VERIFICATION_CHANGED = 'PARTNER_VERIFICATION_CHANGED',
  PARTNER_DETAILS_UPDATED = 'PARTNER_DETAILS_UPDATED',
  PARTNER_SUSPENDED = 'PARTNER_SUSPENDED',
  PARTNER_REACTIVATED = 'PARTNER_REACTIVATED',
  PARTNER_DELETED = 'PARTNER_DELETED',
  CUSTOMER_DETAILS_UPDATED = 'CUSTOMER_DETAILS_UPDATED',
  CUSTOMER_DEACTIVATED = 'CUSTOMER_DEACTIVATED',
  CUSTOMER_REACTIVATED = 'CUSTOMER_REACTIVATED',
  CUSTOMER_DELETED = 'CUSTOMER_DELETED',
  CUSTOMER_NUDGED = 'CUSTOMER_NUDGED',
}

export enum ActivityEntityEnum {
  ORDER = 'Order',
  BOOKING = 'Booking',
  BILLBOARD = 'Billboard',
  MEDIA_PARTNER = 'MediaPartner',
  CUSTOMER = 'User',
}

/** Each type's tab and the label shown in the Activity column. */
export const ACTIVITY_TYPES: Record<
  ActivityTypeEnum,
  { category: ActivityCategoryEnum; title: string }
> = {
  [ActivityTypeEnum.NEW_BOOKING_ORDER]: {
    category: ActivityCategoryEnum.BOOKINGS_ORDERS,
    title: 'New booking order',
  },
  [ActivityTypeEnum.BOOKING_CONFIRMED]: {
    category: ActivityCategoryEnum.BOOKINGS_ORDERS,
    title: 'Booking confirmed',
  },
  [ActivityTypeEnum.BOOKING_CANCELLED]: {
    category: ActivityCategoryEnum.BOOKINGS_ORDERS,
    title: 'Booking cancelled',
  },
  [ActivityTypeEnum.DEPLOYMENT_STATUS_CHANGED]: {
    category: ActivityCategoryEnum.BOOKINGS_ORDERS,
    title: 'Campaign deployment status changed',
  },
  [ActivityTypeEnum.PAYMENT_RECEIVED]: {
    category: ActivityCategoryEnum.PAYMENT,
    title: 'Payment received',
  },
  [ActivityTypeEnum.PAYMENT_REFUNDED]: {
    category: ActivityCategoryEnum.PAYMENT,
    title: 'Payment refunded',
  },
  [ActivityTypeEnum.BILLBOARD_ADDED]: {
    category: ActivityCategoryEnum.BOARDS,
    title: 'New billboard added',
  },
  [ActivityTypeEnum.BILLBOARD_APPROVAL_CHANGED]: {
    category: ActivityCategoryEnum.BOARDS,
    title: 'Billboard approval changed',
  },
  [ActivityTypeEnum.BILLBOARD_DELETED]: {
    category: ActivityCategoryEnum.BOARDS,
    title: 'Billboard deleted',
  },
  [ActivityTypeEnum.BILLBOARD_STATUS_CHANGED]: {
    category: ActivityCategoryEnum.BOARDS,
    title: 'Billboard status changed',
  },
  [ActivityTypeEnum.PARTNER_REGISTRATION_SUBMITTED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner registration submitted',
  },
  [ActivityTypeEnum.PARTNER_VERIFICATION_CHANGED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner registration reviewed',
  },
  [ActivityTypeEnum.PARTNER_DETAILS_UPDATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner details updated',
  },
  [ActivityTypeEnum.PARTNER_SUSPENDED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner suspended',
  },
  [ActivityTypeEnum.PARTNER_REACTIVATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner reactivated',
  },
  [ActivityTypeEnum.PARTNER_DELETED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner deleted',
  },
  [ActivityTypeEnum.CUSTOMER_DETAILS_UPDATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Customer details updated',
  },
  [ActivityTypeEnum.CUSTOMER_DEACTIVATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Customer deactivated',
  },
  [ActivityTypeEnum.CUSTOMER_REACTIVATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Customer activated',
  },
  [ActivityTypeEnum.CUSTOMER_DELETED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Customer deleted',
  },
  [ActivityTypeEnum.CUSTOMER_NUDGED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Customer nudged',
  },
};
