export enum BookingPeriodEnum {
  WEEK = 'week',
  MONTH = 'month',
  YEAR = 'year',
}

/**
 * A booking's status, as on the admin Bookings & Orders page:
 * - PENDING: new, not reviewed yet (every booking starts here)
 * - CHECKING: an admin is checking the board is free
 * - RESERVED: approved by an admin, waiting for payment
 * - CONFIRMED: the booking is on; its deployment starts
 * - CANCELLED: the booking is off (final)
 */
export enum OrderStatusEnum {
  PENDING = 'PENDING',
  CHECKING = 'CHECKING',
  RESERVED = 'RESERVED',
  CONFIRMED = 'CONFIRMED',
  CANCELLED = 'CANCELLED',
}

/** Not paid or confirmed yet: the customer can still pay (Resume & Pay). */
export const UNPAID_BOOKING_STATUSES = [
  OrderStatusEnum.PENDING,
  OrderStatusEnum.CHECKING,
  OrderStatusEnum.RESERVED,
];

/** Every booking that is not cancelled. */
export const OPEN_BOOKING_STATUSES = [
  ...UNPAID_BOOKING_STATUSES,
  OrderStatusEnum.CONFIRMED,
];

/** How far a confirmed booking's ad is from being up on its board. */
export enum DeploymentStatusEnum {
  AWAITING_DEPLOYMENT = 'AWAITING_DEPLOYMENT',
  DISPATCH_TO_SITE = 'DISPATCH_TO_SITE',
  INSTALLATION_ONGOING = 'INSTALLATION_ONGOING',
  LIVE = 'LIVE',
  COMPLETED = 'COMPLETED',
}
