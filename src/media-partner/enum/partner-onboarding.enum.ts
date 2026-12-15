/** Where a partner's registration review stands. */
export enum PartnerVerificationStatusEnum {
  /** Signed up; the 3 steps are not submitted yet. */
  NOT_SUBMITTED = 'NOT_SUBMITTED',
  /** Submitted; waiting for an admin to check the documents. */
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  /** Sent back with a reason; the partner can fix and submit again. */
  REJECTED = 'REJECTED',
}

/** Partners in these states are not verified: their boards stay unlisted. */
export const UNVERIFIED_PARTNER_STATUSES = [
  PartnerVerificationStatusEnum.NOT_SUBMITTED,
  PartnerVerificationStatusEnum.PENDING,
  PartnerVerificationStatusEnum.REJECTED,
];

/** Step 3: "Where are your billboards located?" */
export enum PartnerLocationEnum {
  LAGOS = 'LAGOS',
  ABUJA = 'ABUJA',
  KANO = 'KANO',
  PORT_HARCOURT = 'PORT_HARCOURT',
  ONITSHA = 'ONITSHA',
  ABA = 'ABA',
  /** Needs otherLocation. */
  OTHER = 'OTHER',
}

/** What an onboarding upload is for; each has its own file rules. */
export enum PartnerFileKindEnum {
  LOGO = 'LOGO',
  CAC_CERTIFICATE = 'CAC_CERTIFICATE',
  VAT_CERTIFICATE = 'VAT_CERTIFICATE',
  SSAA_LICENSE = 'SSAA_LICENSE',
}
