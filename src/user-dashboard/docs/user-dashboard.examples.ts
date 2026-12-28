/** Swagger examples for the customer dashboard. */

export const userStatsExample = {
  totalBookings: 12,
  activeCampaigns: 3,
  pendingConfirmation: 3,
  completed: 4,
};

export const userStatsEmptyExample = {
  totalBookings: 0,
  activeCampaigns: 0,
  pendingConfirmation: 0,
  completed: 0,
};

export const outstandingPaymentExample = {
  outstandingPayment: {
    orderId: '6b3f2a1c9e1d4a3b2c1d0f20',
    bookingRef: 'VAAD-BK-0082',
    invoiceNumber: 'INV-20261104090912',
    amount: 450000,
    bookingCount: 2,
    dueAt: '2026-11-04T23:00:00.000Z',
    expiresInHours: 3,
    otherOutstanding: 0,
  },
};

export const upcomingExpirationExample = {
  upcomingExpiration: {
    bookingId: '6b3f2a1c9e1d4a3b2c1d0f30',
    reference: 'ORD-48213907561234',
    billboardId: '6b17e224c627eefe2f48d638',
    name: 'Lekki Phase 1 Billboard',
    mediaType: 'LED Billboard',
    location: 'Lekki, Lagos',
    endDate: '2026-11-29T23:00:00.000Z',
    expiresInDays: 3,
    renewal: {
      billboardId: '6b17e224c627eefe2f48d638',
      startDate: '2026-11-30',
      durationInMonths: 3,
    },
    otherExpiring: 0,
  },
};

const stage = (
  status: string,
  label: string,
  state: string,
  date: string | null,
) => ({ status, label, state, date });

export const activeCampaignsExample = {
  count: 2,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    {
      bookingId: '6b3f2a1c9e1d4a3b2c1d0f30',
      reference: 'ORD-48213907561234',
      orderId: '6b3f2a1c9e1d4a3b2c1d0f20',
      billboardId: '6b17e224c627eefe2f48d638',
      name: 'Lekki Phase 1 Billboard',
      mediaType: 'LED Billboard',
      location: 'Lekki, Lagos',
      startDate: '2026-09-01T00:00:00.000Z',
      endDate: '2026-11-29T23:00:00.000Z',
      deploymentStatus: 'LIVE',
      deploymentLabel: 'Live',
      progress: { step: 4, total: 6 },
      stages: [
        stage(
          'AWAITING_DEPLOYMENT',
          'Production Ongoing',
          'COMPLETED',
          '2026-08-25T09:00:00.000Z',
        ),
        stage(
          'DISPATCH_TO_SITE',
          'Dispatch to site',
          'COMPLETED',
          '2026-08-28T09:00:00.000Z',
        ),
        stage(
          'INSTALLATION_ONGOING',
          'Installation Ongoing',
          'COMPLETED',
          '2026-08-30T09:00:00.000Z',
        ),
        stage('LIVE', 'Live', 'CURRENT', '2026-09-01T09:00:00.000Z'),
        stage('MONITORING', 'Monitoring / Compliance', 'UPCOMING', null),
        stage('COMPLETED', 'Expired', 'UPCOMING', null),
      ],
    },
  ],
};

export const invoiceExample = {
  orderId: '6b3f2a1c9e1d4a3b2c1d0f20',
  invoiceNumber: 'INV-20261104090912',
  bookingReference: 'VAAD-BK-0082',
  brandName: 'Glow beauty',
  issuedAt: '2026-11-04T08:09:00.000Z',
  dueAt: '2026-11-04T23:00:00.000Z',
  paymentStatus: 'AWAITING_PAYMENT',
  canPay: true,
  billTo: { name: 'John Doe', email: 'johndoe@company.com' },
  items: [
    {
      bookingId: '6b3f2a1c9e1d4a3b2c1d0f30',
      reference: 'ORD-48213907561234',
      billboardId: '6b17e224c627eefe2f48d638',
      name: 'LED Billboard',
      mediaType: 'LED Billboard',
      location: 'Lekki, Lagos',
      durationInMonths: 3,
      startDate: '2026-11-05T00:00:00.000Z',
      endDate: '2027-02-04T23:00:00.000Z',
      pricePerMonth: 1833.33,
      amount: 5500,
      status: 'PENDING',
    },
  ],
  subtotal: 25100,
  serviceFee: 0,
  vatRate: 7.5,
  vat: 2570.3,
  total: 27670,
  refundedAmount: 0,
  bankTransfer: null,
};
