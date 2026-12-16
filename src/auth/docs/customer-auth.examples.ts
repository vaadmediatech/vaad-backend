/**
 * Example response bodies for the customer auth routes. They mirror what
 * the controller returns. Ids, names and tokens are made up.
 */
export const customerProfileExample = {
  _id: '6b0d5cf101f96dedc4985bdd',
  fullName: 'Ada Obi',
  email: 'ada@example.com',
  phoneNumber: '+2348012345678',
  termsAndCondition: true,
  status: 'AWAITING_EMAIL_VERIFICATION',
  deletedAt: null,
  createdAt: '2026-12-16T09:00:00.000Z',
  updatedAt: '2026-12-16T09:00:00.000Z',
};

const tokens = {
  accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example.access',
  refreshToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.example.refresh',
};

/** login, generate-tokens and refresh-tokens all answer like this. */
export const customerSessionExample = {
  status: 'SUCCESS',
  data: {
    profile: { ...customerProfileExample, status: 'ACTIVE' },
    tokens,
  },
};

const verifyLink =
  'https://vaad.example/auth/verify-email?data=eyJ0b2tlbiI6IjdLMk00UTFaWEIiLCJlbWFpbCI6ImFkYUBleGFtcGxlLmNvbSJ9';
const resetLink =
  'https://vaad.example/auth/reset-password?data=eyJ0b2tlbiI6IjdLMk00UTFaWEIiLCJlbWFpbCI6ImFkYUBleGFtcGxlLmNvbSJ9';

export const customerSignUpExamples = {
  production: {
    summary: 'In production (the link only comes by email)',
    value: { profile: customerProfileExample },
  },
  testing: {
    summary: 'Outside production (for testing)',
    value: {
      profile: customerProfileExample,
      token: '7K2M4Q1ZXB',
      link: verifyLink,
    },
  },
};

const emailSent = (link: string) => ({
  production: {
    summary: 'In production (always the same)',
    value: { success: true },
  },
  testing: {
    summary: 'Outside production, when an email was sent',
    value: { success: true, token: '7K2M4Q1ZXB', link },
  },
});

export const customerVerifySentExamples = emailSent(verifyLink);
export const customerResetSentExamples = emailSent(resetLink);
