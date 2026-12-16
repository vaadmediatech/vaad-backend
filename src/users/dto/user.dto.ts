export enum UserStatusEnum {
  ACTIVE = 'ACTIVE',
  DEACTIVATED = 'DEACTIVATED',
  AWAITING_EMAIL_VERIFICATION = 'AWAITING_EMAIL_VERIFICATION',
  /** Media partners: blocked by an admin (can be reactivated). */
  SUSPENDED = 'SUSPENDED',
}

/** Customer statuses the admin pages filter by. */
export enum CustomerStatusEnum {
  ACTIVE = 'ACTIVE',
  DEACTIVATED = 'DEACTIVATED',
  AWAITING_EMAIL_VERIFICATION = 'AWAITING_EMAIL_VERIFICATION',
}

/** Deactivate Account > Reason for deactivation. */
export enum DeactivationReasonEnum {
  CUSTOMER_REQUESTED = 'CUSTOMER_REQUESTED',
  POLICY_VIOLATION = 'POLICY_VIOLATION',
  INACTIVE_ACCOUNT = 'INACTIVE_ACCOUNT',
  CUSTOM = 'CUSTOM',
}

/** Manage > Nudge Customer: what the email asks the customer to do. */
export enum NudgeReasonEnum {
  VERIFY_EMAIL = 'VERIFY_EMAIL',
  COMPLETE_PAYMENT = 'COMPLETE_PAYMENT',
  BOOK_BILLBOARD = 'BOOK_BILLBOARD',
  CUSTOM = 'CUSTOM',
}

export const NUDGE_REASON_LABELS: Record<NudgeReasonEnum, string> = {
  [NudgeReasonEnum.VERIFY_EMAIL]: 'Verify their email',
  [NudgeReasonEnum.COMPLETE_PAYMENT]: 'Finish paying for a booking',
  [NudgeReasonEnum.BOOK_BILLBOARD]: 'Book a billboard',
  [NudgeReasonEnum.CUSTOM]: 'Custom message',
};

export const DEACTIVATION_REASON_LABELS: Record<
  DeactivationReasonEnum,
  string
> = {
  [DeactivationReasonEnum.CUSTOMER_REQUESTED]:
    'Customer requested deactivation',
  [DeactivationReasonEnum.POLICY_VIOLATION]: 'Violation of platform policy',
  [DeactivationReasonEnum.INACTIVE_ACCOUNT]: 'Inactive account',
  [DeactivationReasonEnum.CUSTOM]: 'Custom',
};
