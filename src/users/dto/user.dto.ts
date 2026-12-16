export enum UserStatusEnum {
  ACTIVE = 'ACTIVE',
  DEACTIVATED = 'DEACTIVATED',
  AWAITING_EMAIL_VERIFICATION = 'AWAITING_EMAIL_VERIFICATION',
  /** Media partners: blocked by an admin (can be reactivated). */
  SUSPENDED = 'SUSPENDED',
}
