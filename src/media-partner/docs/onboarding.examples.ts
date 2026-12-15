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
    address: 'Palmview, Lagos',
    logo: file('company_logo.png', 'image/png', 430080),
    documents: {
      cacCertificate: file(
        'CAC_Certificate_OOH_Agency.pdf',
        'application/pdf',
        1258291,
      ),
      vatCertificate: file(
        'VAT_Registration_OOH_Agency.pdf',
        'application/pdf',
        1258291,
      ),
      ssaaLicense: file('SSAAs_License.pdf', 'application/pdf', 1258291),
    },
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
  accountStatus: 'ACTIVE',
  createdAt: '2026-10-12T09:00:00.000Z',
};

export const onboardingExamples = {
  justSignedUp: {
    summary: 'Just verified the email; nothing saved yet',
    value: {
      ...complete,
      business: {
        businessName: null,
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
    summary: 'Rejected: fix and submit again',
    value: {
      ...submitted,
      verificationStatus: 'REJECTED',
      verificationNote:
        'The CAC certificate is not readable. Please upload a clearer copy.',
      verifiedAt: '2026-10-13T10:00:00.000Z',
      sections: { ...submitted.sections, documentVerification: 'REJECTED' },
      canEdit: true,
      canSubmit: true,
    },
  },
  approved: {
    summary: 'Approved',
    value: {
      ...admin,
      ...submitted,
      verificationStatus: 'APPROVED',
      verifiedAt: '2026-10-13T10:00:00.000Z',
      sections: { ...submitted.sections, documentVerification: 'APPROVED' },
    },
  },
  adminView: {
    summary: 'Under review (admin view)',
    value: { ...admin, ...submitted },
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
