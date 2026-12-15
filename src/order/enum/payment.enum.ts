export enum PaymentType {
  PAY_LATER = 'PAY_LATER',
  INSTANT = 'CONFIRMED',
}

export enum PaymentStatusEnum {
  INITIATED = 'INITIATED',
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  /** Paid, then refunded in full. */
  REFUNDED = 'REFUNDED',
}
