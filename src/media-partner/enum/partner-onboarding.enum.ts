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

/** The 3 registration documents an admin reviews one by one. */
export const PARTNER_DOCUMENT_KINDS = [
  PartnerFileKindEnum.CAC_CERTIFICATE,
  PartnerFileKindEnum.VAT_CERTIFICATE,
  PartnerFileKindEnum.SSAA_LICENSE,
] as const;
export type PartnerDocumentKind = (typeof PARTNER_DOCUMENT_KINDS)[number];

/** Where each document is stored on the partner (documents.<key>). */
export const DOCUMENT_KEYS = {
  [PartnerFileKindEnum.CAC_CERTIFICATE]: 'cacCertificate',
  [PartnerFileKindEnum.VAT_CERTIFICATE]: 'vatCertificate',
  [PartnerFileKindEnum.SSAA_LICENSE]: 'ssaaLicense',
} as const;
export type PartnerDocumentKey = (typeof DOCUMENT_KEYS)[PartnerDocumentKind];

/** The names the Review Application page uses. */
export const DOCUMENT_LABELS: Record<PartnerDocumentKind, string> = {
  [PartnerFileKindEnum.CAC_CERTIFICATE]: 'CAC Certificate',
  [PartnerFileKindEnum.VAT_CERTIFICATE]: 'VAT Registration Certificate',
  [PartnerFileKindEnum.SSAA_LICENSE]:
    'State Signage and Advertisement Agencies (SSAAs) License',
};

/** One document's review. Unset means PENDING (not reviewed yet). */
export enum DocumentReviewStatusEnum {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
}

/** The Reason for rejection dropdown. OTHER needs a typed note. */
export enum DocumentRejectionReasonEnum {
  UNREADABLE = 'UNREADABLE',
  INCORRECT_DOCUMENT = 'INCORRECT_DOCUMENT',
  EXPIRED = 'EXPIRED',
  INCOMPLETE = 'INCOMPLETE',
  DETAILS_MISMATCH = 'DETAILS_MISMATCH',
  INVALID = 'INVALID',
  UNSUPPORTED_FORMAT = 'UNSUPPORTED_FORMAT',
  OTHER = 'OTHER',
}

/** label: the dropdown text. message: what the partner and admin read. */
export const DOCUMENT_REJECTION_REASONS: Record<
  DocumentRejectionReasonEnum,
  { label: string; message: string }
> = {
  [DocumentRejectionReasonEnum.UNREADABLE]: {
    label: 'Document is blurry or unreadable',
    message:
      'The uploaded document is unclear or unreadable. Please upload a clearer copy.',
  },
  [DocumentRejectionReasonEnum.INCORRECT_DOCUMENT]: {
    label: 'Incorrect document uploaded',
    message:
      'The uploaded file is not the requested document. Please upload the correct one.',
  },
  [DocumentRejectionReasonEnum.EXPIRED]: {
    label: 'Document has expired',
    message: 'This document has expired. Please upload a current copy.',
  },
  [DocumentRejectionReasonEnum.INCOMPLETE]: {
    label: 'Document is incomplete or missing information',
    message:
      'The document is incomplete or missing information. Please upload the full document.',
  },
  [DocumentRejectionReasonEnum.DETAILS_MISMATCH]: {
    label: 'Business details do not match the submitted information',
    message:
      'The details on this document do not match the business information you submitted.',
  },
  [DocumentRejectionReasonEnum.INVALID]: {
    label: 'Document appears invalid or unverifiable',
    message:
      'We could not verify this document. Please upload a valid, verifiable copy.',
  },
  [DocumentRejectionReasonEnum.UNSUPPORTED_FORMAT]: {
    label: 'Document format is not supported',
    message:
      'This file format is not supported. Please upload a PDF, DOC, DOCX, JPG or PNG file.',
  },
  [DocumentRejectionReasonEnum.OTHER]: {
    label: 'Other (Specify reason)',
    message: '',
  },
};

/** The status column, filter and CSV "Account Status". */
export enum PartnerAccountStatusEnum {
  /** Registration approved and not suspended. */
  ACTIVE = 'ACTIVE',
  /** Submitted; waiting for review (a Pending Request). */
  PENDING = 'PENDING',
  /** Signed up; registration not submitted yet. */
  INCOMPLETE = 'INCOMPLETE',
  /** Registration declined; the partner can fix and submit again. */
  DECLINED = 'DECLINED',
  SUSPENDED = 'SUSPENDED',
}

/** The Reason for suspension dropdown. CUSTOM needs a typed note. */
export enum SuspensionReasonEnum {
  PARTNER_REQUEST = 'PARTNER_REQUEST',
  FRAUD = 'FRAUD',
  TERMS_VIOLATION = 'TERMS_VIOLATION',
  INACCURATE_INFORMATION = 'INACCURATE_INFORMATION',
  CUSTOM = 'CUSTOM',
}

export const SUSPENSION_REASON_LABELS: Record<SuspensionReasonEnum, string> = {
  [SuspensionReasonEnum.PARTNER_REQUEST]: 'Request from the Media Partner',
  [SuspensionReasonEnum.FRAUD]: 'Fraudulent or suspicious activity',
  [SuspensionReasonEnum.TERMS_VIOLATION]:
    "Violation of VAAD's Terms and Conditions",
  [SuspensionReasonEnum.INACCURATE_INFORMATION]:
    'Submission of inaccurate business information',
  [SuspensionReasonEnum.CUSTOM]: 'Custom',
};

/** The Reason for Deletion dropdown. CUSTOM needs a typed note. */
export enum DeletionReasonEnum {
  BUSINESS_CLOSED = 'BUSINESS_CLOSED',
  DUPLICATE_ACCOUNT = 'DUPLICATE_ACCOUNT',
  FRAUD = 'FRAUD',
  NO_LONGER_OPERATING = 'NO_LONGER_OPERATING',
  CUSTOM = 'CUSTOM',
}

export const DELETION_REASON_LABELS: Record<DeletionReasonEnum, string> = {
  [DeletionReasonEnum.BUSINESS_CLOSED]: 'Business has permanently closed',
  [DeletionReasonEnum.DUPLICATE_ACCOUNT]: 'Duplicate Media Partner account',
  [DeletionReasonEnum.FRAUD]: 'Confirmed fraudulent or suspicious activities',
  [DeletionReasonEnum.NO_LONGER_OPERATING]:
    'Partner is no longer operating on the VAAD platform',
  [DeletionReasonEnum.CUSTOM]: 'Custom',
};
