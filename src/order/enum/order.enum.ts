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

/** Cancel Booking > Reason for cancellation. CUSTOM needs a note. */
export enum BookingCancellationReasonEnum {
  CUSTOMER_REQUESTED = 'CUSTOMER_REQUESTED',
  BOARD_UNAVAILABLE = 'BOARD_UNAVAILABLE',
  PAYMENT_ISSUE = 'PAYMENT_ISSUE',
  BOOKING_ERROR = 'BOOKING_ERROR',
  CUSTOM = 'CUSTOM',
}

export const BOOKING_CANCELLATION_REASON_LABELS: Record<
  BookingCancellationReasonEnum,
  string
> = {
  [BookingCancellationReasonEnum.CUSTOMER_REQUESTED]:
    'Customer requested cancellation',
  [BookingCancellationReasonEnum.BOARD_UNAVAILABLE]: 'Board unavailable',
  [BookingCancellationReasonEnum.PAYMENT_ISSUE]: 'Payment issue',
  [BookingCancellationReasonEnum.BOOKING_ERROR]: 'Booking error',
  [BookingCancellationReasonEnum.CUSTOM]: 'Custom',
};

/** The dropdown, in the design's order. */
export const BOOKING_CANCELLATION_REASONS = Object.values(
  BookingCancellationReasonEnum,
).map((value) => ({
  value,
  label: BOOKING_CANCELLATION_REASON_LABELS[value],
  needsNote: value === BookingCancellationReasonEnum.CUSTOM,
}));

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
  /** The ad is still up; the team checks it stays compliant. */
  MONITORING = 'MONITORING',
  COMPLETED = 'COMPLETED',
}

/** The Campaign deployment tracker's stages, in order. */
export const DEPLOYMENT_STAGES: DeploymentStatusEnum[] = [
  DeploymentStatusEnum.AWAITING_DEPLOYMENT,
  DeploymentStatusEnum.DISPATCH_TO_SITE,
  DeploymentStatusEnum.INSTALLATION_ONGOING,
  DeploymentStatusEnum.LIVE,
  DeploymentStatusEnum.MONITORING,
  DeploymentStatusEnum.COMPLETED,
];

/** The tracker's names for each stage. */
export const DEPLOYMENT_STATUS_LABELS: Record<DeploymentStatusEnum, string> = {
  [DeploymentStatusEnum.AWAITING_DEPLOYMENT]: 'Production Ongoing',
  [DeploymentStatusEnum.DISPATCH_TO_SITE]: 'Dispatch to site',
  [DeploymentStatusEnum.INSTALLATION_ONGOING]: 'Installation Ongoing',
  [DeploymentStatusEnum.LIVE]: 'Live',
  [DeploymentStatusEnum.MONITORING]: 'Monitoring / Compliance',
  [DeploymentStatusEnum.COMPLETED]: 'Expired',
};

/** Stages where the ad is up on the board (active campaigns). */
export const AD_UP_DEPLOYMENT_STATUSES = [
  DeploymentStatusEnum.LIVE,
  DeploymentStatusEnum.MONITORING,
];
