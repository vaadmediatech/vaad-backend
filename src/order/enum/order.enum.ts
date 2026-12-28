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
  // The customer's own reasons (My Bookings > Cancel Booking).
  CHANGED_PLANS = 'CHANGED_PLANS',
  TIMELINE_CHANGED = 'TIMELINE_CHANGED',
  LOCATION_NOT_NEEDED = 'LOCATION_NOT_NEEDED',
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
  [BookingCancellationReasonEnum.CHANGED_PLANS]:
    "I've changed my campaign plans",
  [BookingCancellationReasonEnum.TIMELINE_CHANGED]:
    'The campaign timeline has changed',
  [BookingCancellationReasonEnum.LOCATION_NOT_NEEDED]:
    'I no longer need this billboard location',
  [BookingCancellationReasonEnum.CUSTOM]: 'Custom',
};

/** Who cancelled a booking: the VAAD team or the customer. */
export enum CancelledByEnum {
  ADMIN = 'ADMIN',
  CUSTOMER = 'CUSTOMER',
}

const reasonOptions = (values: BookingCancellationReasonEnum[]) =>
  values.map((value) => ({
    value,
    label: BOOKING_CANCELLATION_REASON_LABELS[value],
    needsNote: value === BookingCancellationReasonEnum.CUSTOM,
  }));

/** The admin dropdown, in the design's order. */
export const BOOKING_CANCELLATION_REASONS = reasonOptions([
  BookingCancellationReasonEnum.CUSTOMER_REQUESTED,
  BookingCancellationReasonEnum.BOARD_UNAVAILABLE,
  BookingCancellationReasonEnum.PAYMENT_ISSUE,
  BookingCancellationReasonEnum.BOOKING_ERROR,
  BookingCancellationReasonEnum.CUSTOM,
]);

/** What a customer can pick when cancelling (CUSTOM opens a text box). */
export const CUSTOMER_CANCELLATION_REASON_VALUES = [
  BookingCancellationReasonEnum.CHANGED_PLANS,
  BookingCancellationReasonEnum.TIMELINE_CHANGED,
  BookingCancellationReasonEnum.LOCATION_NOT_NEEDED,
  BookingCancellationReasonEnum.CUSTOM,
];

export const CUSTOMER_CANCELLATION_REASONS = reasonOptions(
  CUSTOMER_CANCELLATION_REASON_VALUES,
);

/** Renew Campaign > Select Renewal Period (Custom: any whole number). */
export const RENEWAL_PERIOD_OPTIONS = [1, 2, 3, 6];
export const MAX_RENEWAL_MONTHS = 24;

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
