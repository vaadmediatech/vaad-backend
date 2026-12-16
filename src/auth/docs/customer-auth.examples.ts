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
/** Reset tokens are 32 random bytes (base64url); the link carries only the token. */
export const RESET_TOKEN_EXAMPLE =
  'q3Xr9mJb2kVd7sQwYt1LzN8cH5pE0aUfGiRoKy4xBvM';
const resetLink =
  'https://vaad.example/auth/reset-password?data=eyJ0b2tlbiI6InEzWHI5bUpiMmtWZDdzUXdZdDFMek44Y0g1cEUwYVVmR2lSb0t5NHhCdk0ifQ==';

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

const emailSent = (link: string, token = '7K2M4Q1ZXB') => ({
  production: {
    summary: 'In production (always the same)',
    value: { success: true },
  },
  testing: {
    summary: 'Outside production, when an email was sent',
    value: { success: true, token, link },
  },
});

export const customerVerifySentExamples = emailSent(verifyLink);
export const customerResetSentExamples = emailSent(
  resetLink,
  RESET_TOKEN_EXAMPLE,
);
