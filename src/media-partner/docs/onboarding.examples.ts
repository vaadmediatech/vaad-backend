/**
 * Example response bodies for Swagger. They mirror what the service
 * returns; update them when a response changes. Ids and names are made up.
 */
const file = (name: string, type: string, size: number) => ({
  fileUrl: `https://vaad-bucket.s3.eu-west-1.amazonaws.com/${type}/2f1c9a4e-${encodeURIComponent(name)}`,
  url: `https://vaad-bucket.s3.eu-west-1.amazonaws.com/${type}/2f1c9a4e-${encodeURIComponent(name)}?X-Amz-Signature=example`,
  name,
  size,
  contentType: type,
  uploadedAt: '2026-10-12T09:24:00.000Z',
});

const pendingReview = {
  status: 'PENDING',
  reason: null,
  reasonLabel: null,
  message: null,
  reviewedAt: null,
};
const approvedReview = {
  ...pendingReview,
  status: 'APPROVED',
  reviewedAt: '2026-10-13T09:50:00.000Z',
};
const rejectedReview = {
  status: 'REJECTED',
  reason: 'UNREADABLE',
  reasonLabel: 'Document is blurry or unreadable',
  message:
    'The uploaded document is unclear or unreadable. Please upload a clearer copy.',
  reviewedAt: '2026-10-13T09:52:00.000Z',
};

type Review = {
  status: string;
  reason: string | null;
  reasonLabel: string | null;
  message: string | null;
  reviewedAt: string | null;
};
const documents = (cac: Review, vat: Review, ssaa: Review) => ({
  cacCertificate: {
    ...file('CAC_Certificate_OOH_Agency.pdf', 'application/pdf', 1258291),
    label: 'CAC Certificate',
    review: cac,
  },
  vatCertificate: {
    ...file('VAT_Registration_OOH_Agency.pdf', 'application/pdf', 1258291),
    label: 'VAT Registration Certificate',
    review: vat,
  },
  ssaaLicense: {
    ...file('SSAAs_License.pdf', 'application/pdf', 1258291),
    label: 'State Signage and Advertisement Agencies (SSAAs) License',
    review: ssaa,
  },
});

const contact = {
  fullName: 'John Doe',
  designation: 'Manager',
  phoneNumber: '+2349086377356',
  email: 'johndoe@company.com',
};

const complete = {
  partnerId: '6b0d5cf101f96dedc4985bdd',
  verificationStatus: 'NOT_SUBMITTED',
  verificationNote: null,
  submittedAt: null,
  verifiedAt: null,
  business: {
    businessName: 'Skyline Media Ltd',
    businessType: 'Outdoor Media Agency',
    address: 'Palmview, Lagos',
    logo: file('company_logo.png', 'image/png', 430080),
    documents: documents(pendingReview, pendingReview, pendingReview),
    complete: true,
  },
  contacts: {
    primaryContact: contact,
    secondaryContact: contact,
    complete: true,
  },
  locations: {
    locations: ['LAGOS', 'OTHER'],
    otherLocation: 'Ibadan',
    complete: true,
  },
  sections: {
    businessInformation: 'COMPLETE',
    contactDetails: 'COMPLETE',
    documentVerification: 'NOT_SUBMITTED',
  },
  canEdit: true,
  canSubmit: true,
  missing: [],
};

const submitted = {
  ...complete,
  verificationStatus: 'PENDING',
  submittedAt: '2026-10-12T09:30:00.000Z',
  sections: {
    businessInformation: 'SUBMITTED',
    contactDetails: 'SUBMITTED',
    documentVerification: 'PENDING',
  },
  canEdit: false,
  canSubmit: false,
};

const admin = {
  fullName: 'John Doe',
  email: 'john@skylinemedia.com',
  partnerCode: null,
  partnerCodes: [],
  nextPartnerCode: 'MP-VAAD-001',
  accountStatus: 'ACTIVE',
  status: 'PENDING',
  suspension: null,
  boardCount: 0,
  createdAt: '2026-10-12T09:00:00.000Z',
  canApprove: false,
  canDecline: true,
  canReviewDocuments: true,
  canSuspend: true,
  canReactivate: false,
};

export const onboardingExamples = {
  justSignedUp: {
    summary: 'Just verified the email; nothing saved yet',
    value: {
      ...complete,
      business: {
        businessName: null,
        businessType: null,
        address: null,
        logo: null,
        documents: {
          cacCertificate: null,
          vatCertificate: null,
          ssaaLicense: null,
        },
        complete: false,
      },
      contacts: {
        primaryContact: null,
        secondaryContact: null,
        complete: false,
      },
      locations: { locations: [], otherLocation: null, complete: false },
      sections: {
        businessInformation: 'INCOMPLETE',
        contactDetails: 'INCOMPLETE',
        documentVerification: 'NOT_SUBMITTED',
      },
      canSubmit: false,
      missing: [
        'OOH Media Agency Name',
        'Business/Office Address',
        'CAC Certificate',
        'VAT Registration Certificate',
        'State Signage and Advertisement Agencies License',
        'Primary Contact Person',
        'Billboard locations',
      ],
    },
  },
  inProgress: {
    summary: 'Step 1 saved; steps 2-3 skipped',
    value: {
      ...complete,
      contacts: {
        primaryContact: null,
        secondaryContact: null,
        complete: false,
      },
      locations: { locations: [], otherLocation: null, complete: false },
      sections: {
        businessInformation: 'COMPLETE',
        contactDetails: 'INCOMPLETE',
        documentVerification: 'NOT_SUBMITTED',
      },
      canSubmit: false,
      missing: ['Primary Contact Person', 'Billboard locations'],
    },
  },
  readyToSubmit: { summary: 'All steps done', value: complete },
  submitted: { summary: 'Submitted: Pending Verification', value: submitted },
  rejected: {
    summary: 'Declined: replace the rejected document and submit again',
    value: {
      ...submitted,
      business: {
        ...submitted.business,
        documents: documents(approvedReview, rejectedReview, approvedReview),
      },
      verificationStatus: 'REJECTED',
      verificationNote:
        'VAT Registration Certificate: The uploaded document is unclear or unreadable. Please upload a clearer copy.',
      verifiedAt: '2026-10-13T10:00:00.000Z',
      sections: { ...submitted.sections, documentVerification: 'REJECTED' },
      canEdit: true,
      canSubmit: true,
    },
  },
  approvedForPartner: {
    summary: 'Approved',
    value: {
      ...submitted,
      business: {
        ...submitted.business,
        documents: documents(approvedReview, approvedReview, approvedReview),
      },
      verificationStatus: 'APPROVED',
      verifiedAt: '2026-10-13T10:00:00.000Z',
      sections: { ...submitted.sections, documentVerification: 'APPROVED' },
    },
  },
  approved: {
    summary: 'Approved: Partner ID made, partner Active',
    value: {
      ...admin,
      ...submitted,
      partnerCode: 'MP-VAAD-001',
      partnerCodes: ['MP-VAAD-001'],
      nextPartnerCode: null,
      status: 'ACTIVE',
      canApprove: false,
      canDecline: false,
      canReviewDocuments: false,
      business: {
        ...submitted.business,
        documents: documents(approvedReview, approvedReview, approvedReview),
      },
      verificationStatus: 'APPROVED',
      verifiedAt: '2026-10-13T10:00:00.000Z',
      sections: { ...submitted.sections, documentVerification: 'APPROVED' },
    },
  },
  adminView: {
    summary: 'Under review (admin view)',
    value: { ...admin, ...submitted },
  },
  documentsApproved: {
    summary: 'All 3 documents approved: Approve & Activate enabled',
    value: {
      ...admin,
      ...submitted,
      canApprove: true,
      business: {
        ...submitted.business,
        documents: documents(approvedReview, approvedReview, approvedReview),
      },
    },
  },
  documentRejected: {
    summary: 'One document rejected: Approve disabled, Decline available',
    value: {
      ...admin,
      ...submitted,
      business: {
        ...submitted.business,
        documents: documents(approvedReview, rejectedReview, approvedReview),
      },
    },
  },
  declined: {
    summary: 'Declined: the rejected documents were sent to the partner',
    value: {
      ...admin,
      ...submitted,
      status: 'DECLINED',
      verificationStatus: 'REJECTED',
      verificationNote:
        'VAT Registration Certificate: The uploaded document is unclear or unreadable. Please upload a clearer copy.',
      verifiedAt: '2026-10-13T10:00:00.000Z',
      sections: { ...submitted.sections, documentVerification: 'REJECTED' },
      canEdit: true,
      canSubmit: true,
      canApprove: false,
      canDecline: false,
      canReviewDocuments: false,
      business: {
        ...submitted.business,
        documents: documents(approvedReview, rejectedReview, approvedReview),
      },
    },
  },
  suspended: {
    summary: 'Suspended (details page)',
    value: {
      ...admin,
      ...submitted,
      partnerCode: 'MP-VAAD-001',
      partnerCodes: ['MP-VAAD-001'],
      nextPartnerCode: null,
      accountStatus: 'SUSPENDED',
      status: 'SUSPENDED',
      suspension: {
        reason: 'TERMS_VIOLATION',
        note: null,
        suspendedAt: '2026-11-02T08:00:00.000Z',
      },
      boardCount: 24,
      verificationStatus: 'APPROVED',
      verifiedAt: '2026-10-13T10:00:00.000Z',
      sections: { ...submitted.sections, documentVerification: 'APPROVED' },
      canApprove: false,
      canDecline: false,
      canReviewDocuments: false,
      canSuspend: false,
      canReactivate: true,
      business: {
        ...submitted.business,
        documents: documents(approvedReview, approvedReview, approvedReview),
      },
    },
  },
};

export const partnerFileExample = {
  kind: 'CAC_CERTIFICATE',
  fileUrl: complete.business.documents.cacCertificate.fileUrl,
  name: 'CAC_Certificate_OOH_Agency.pdf',
  size: 1258291,
  contentType: 'application/pdf',
  uploadedAt: '2026-10-12T09:24:00.000Z',
};

export const registrationListExample = [
  {
    partnerId: '6b0d5cf101f96dedc4985bdd',
    fullName: 'John Doe',
    email: 'john@skylinemedia.com',
    businessName: 'Skyline Media Ltd',
    verificationStatus: 'PENDING',
    submittedAt: '2026-10-12T09:30:00.000Z',
    createdAt: '2026-10-12T09:00:00.000Z',
  },
];

/* ---- Media Partner Auth ---- */

const partnerProfile = {
  _id: '6b0d5cf101f96dedc4985bdd',
  fullName: 'John Doe',
  email: 'john@skylinemedia.com',
  termsAndConditions: true,
  termsAcceptedAt: '2026-10-12T09:00:00.000Z',
  verificationStatus: 'NOT_SUBMITTED',
  status: 'AWAITING_EMAIL_VERIFICATION',
  deletedAt: null,
  documents: {},
  createdAt: '2026-10-12T09:00:00.000Z',
  updatedAt: '2026-10-12T09:00:00.000Z',
};
const tokens = {
  accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example.access',
  refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example.refresh',
};
const testLink =
  'https://partners.vaad.example/auth/verify-email?data=eyJ0b2tlbiI6IjQ4MjkxNzM2NTAiLCJlbWFpbCI6ImpvaG5Ac2t5bGluZW1lZGlhLmNvbSJ9';

export const partnerSignUpExamples = {
  production: { summary: 'Production', value: { profile: partnerProfile } },
  testing: {
    summary: 'Outside production (code and link included for testing)',
    value: { profile: partnerProfile, token: '4829173650', link: testLink },
  },
};

/** login, generate-tokens and refresh-tokens all answer like this. */
export const partnerSessionExample = {
  status: 'SUCCESS',
  data: {
    profile: { ...partnerProfile, status: 'ACTIVE' },
    tokens,
  },
};

export const partnerEmailSentExamples = {
  production: {
    summary: 'Production (always the same)',
    value: { success: true },
  },
  testing: {
    summary: 'Outside production, when an email was sent',
    value: { success: true, token: '4829173650', link: testLink },
  },
};

/** Forgot password: the link carries only the reset token. */
export const partnerResetSentExamples = {
  production: partnerEmailSentExamples.production,
  testing: {
    summary: 'Outside production, when an email was sent',
    value: {
      success: true,
      token: 'q3Xr9mJb2kVd7sQwYt1LzN8cH5pE0aUfGiRoKy4xBvM',
      link: 'https://partners.vaad.example/auth/reset-password?data=eyJ0b2tlbiI6InEzWHI5bUpiMmtWZDdzUXdZdDFMek44Y0g1cEUwYVVmR2lSb0t5NHhCdk0ifQ==',
    },
  },
};
