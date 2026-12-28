export const userBookingStatsExample = {
  totalBookings: 12,
  pendingConfirmation: 3,
  confirmed: 7,
  cancelled: 2,
};

export const userBookingStatsEmptyExample = {
  totalBookings: 0,
  pendingConfirmation: 0,
  confirmed: 0,
  cancelled: 0,
};

export const userBookingListExample = {
  count: 12,
  limit: 10,
  totalPages: 2,
  currentPage: 1,
  nextPage: 2,
  foundItems: [
    {
      bookingId: '6b3f2a1c9e1d4a3b2c1d0f30',
      reference: 'ORD-48213907561234',
      productName: 'Unipole',
      mediaType: 'Static Billboard',
      size: '48x12 ft',
      location: 'Lekki, Lagos',
      brandName: 'VAAD Limited',
      amount: 450000,
      startDate: '2026-11-05T00:00:00.000Z',
      endDate: '2026-12-04T23:00:00.000Z',
      expiresInDays: 3,
      paymentStatus: 'PAID',
      bookingStatus: 'PENDING',
      campaignStatus: 'NOT_LIVE',
      createdAt: '2026-10-31T09:12:00.000Z',
    },
  ],
};

export const userBookingEmptyListExample = {
  count: 0,
  limit: 10,
  totalPages: 0,
  currentPage: 1,
  nextPage: null,
  foundItems: [],
};

export const userBookingDetailsExample = {
  bookingId: '6b3f2a1c9e1d4a3b2c1d0f30',
  reference: 'ORD-00124',
  bookingStatus: 'PENDING',
  paymentStatus: 'PAID',
  requestedAt: '2026-10-31T09:12:00.000Z',
  renewal: false,
  campaign: {
    status: 'NOT_LIVE',
    label: 'Not Live',
    deploymentStatus: null,
    deploymentLabel: null,
    startDate: '2026-11-05T00:00:00.000Z',
    endDate: '2027-02-04T23:00:00.000Z',
    durationInMonths: 3,
    expiresInDays: 98,
    liveAt: null,
    endedAt: null,
  },
  cancellation: null,
  brand: {
    brandName: 'VAAD Limited',
    industry: 'Food & Beverage',
    campaignObjective: 'Brand Awareness',
    additionalInfo: null,
    artworks: [
      {
        url: 'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/document/doc/brief.doc?X-Amz-Signature=...',
        name: 'Document example.doc',
        size: 5976883,
        contentType: 'application/msword',
      },
    ],
  },
  billboard: {
    billboardId: '6b17e224c627eefe2f48d638',
    productName: 'Unipole',
    mediaType: 'Digital Billboard',
    size: '48x12 ft',
    location: 'Lekki, Lagos',
    address: 'Admiralty Way',
    photos: [
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/board.png?X-Amz-Signature=...',
    ],
  },
  payment: {
    orderId: '6b3f2a1c9e1d4a3b2c1d0f20',
    invoiceNumber: 'INV-20261031091200',
    bookingAmount: 500000,
    subtotal: 500000,
    discount: 100000,
    serviceFee: 0,
    vatRate: 7.5,
    vat: 50000,
    totalAmount: 450000,
    refundedAmount: 0,
    status: 'PAID',
    method: 'card',
    transactionId: 'TXN-123456',
    paidAt: '2026-10-31T09:15:00.000Z',
  },
  actions: {
    canTrack: false,
    canViewReport: false,
    canRenew: false,
    canViewBoard: true,
    canCancel: true,
    canPay: false,
  },
  renewWith: null,
};

export const userBookingCancelledExample = {
  ...userBookingDetailsExample,
  bookingStatus: 'CANCELLED',
  campaign: {
    ...userBookingDetailsExample.campaign,
    status: 'CANCELLED',
    label: 'Cancelled',
  },
  cancellation: {
    cancelledAt: '2026-11-01T10:00:00.000Z',
    cancelledBy: 'ADMIN',
    reason: 'BOARD_UNAVAILABLE',
    reasonLabel: 'Board unavailable',
    note: null,
  },
  actions: {
    canTrack: false,
    canViewReport: false,
    canRenew: false,
    canViewBoard: true,
    canCancel: false,
    canPay: false,
  },
};

export const userBookingConfirmedExample = {
  ...userBookingDetailsExample,
  bookingStatus: 'CONFIRMED',
  campaign: {
    ...userBookingDetailsExample.campaign,
    status: 'LIVE',
    label: 'Live',
    deploymentStatus: 'LIVE',
    deploymentLabel: 'Live',
    liveAt: '2026-11-05T08:00:00.000Z',
  },
  actions: {
    canTrack: true,
    canViewReport: true,
    canRenew: true,
    canViewBoard: true,
    canCancel: false,
    canPay: false,
  },
  renewWith: {
    billboardId: '6b17e224c627eefe2f48d638',
    startDate: '2027-02-05',
    durationInMonths: 3,
  },
};

export const userBookingTrackExample = {
  bookingId: '6b3f2a1c9e1d4a3b2c1d0f30',
  reference: 'ORD-00124',
  available: true,
  campaignStatus: 'LIVE',
  campaignLabel: 'Live',
  canViewReport: true,
  canRenew: true,
  renewWith: {
    billboardId: '6b17e224c627eefe2f48d638',
    startDate: '2027-02-05',
    durationInMonths: 3,
  },
  deploymentStatus: 'LIVE',
  deploymentLabel: 'Live',
  progress: { step: 4, total: 6 },
  stages: [
    {
      status: 'AWAITING_DEPLOYMENT',
      label: 'Production Ongoing',
      state: 'COMPLETED',
      date: '2026-11-01T09:00:00.000Z',
      expectedDate: '2026-11-05T00:00:00.000Z',
    },
    {
      status: 'DISPATCH_TO_SITE',
      label: 'Dispatch to site',
      state: 'COMPLETED',
      date: '2026-11-03T09:00:00.000Z',
      expectedDate: '2026-11-05T00:00:00.000Z',
    },
    {
      status: 'INSTALLATION_ONGOING',
      label: 'Installation Ongoing',
      state: 'COMPLETED',
      date: '2026-11-04T09:00:00.000Z',
      expectedDate: '2026-11-05T00:00:00.000Z',
    },
    {
      status: 'LIVE',
      label: 'Live',
      state: 'CURRENT',
      date: '2026-11-05T08:00:00.000Z',
      expectedDate: '2026-11-05T00:00:00.000Z',
    },
    {
      status: 'MONITORING',
      label: 'Monitoring / Compliance',
      state: 'UPCOMING',
      date: null,
      expectedDate: '2026-11-05T00:00:00.000Z',
    },
    {
      status: 'COMPLETED',
      label: 'Expired',
      state: 'UPCOMING',
      date: null,
      expectedDate: '2027-02-04T23:00:00.000Z',
    },
  ],
};

export const userBookingReportExample = {
  bookingId: '6b3f2a1c9e1d4a3b2c1d0f30',
  reference: 'ORD-00124',
  bookingStatus: 'CONFIRMED',
  campaignStatus: 'LIVE',
  campaignLabel: 'Live',
  available: true,
  campaign: {
    bookingPeriod: {
      startDate: '2026-11-05T00:00:00.000Z',
      endDate: '2027-02-04T23:00:00.000Z',
    },
    bookingDate: '2026-10-31T09:12:00.000Z',
    deploymentStatus: 'LIVE',
    deploymentLabel: 'Live',
    billboardId: '6b17e224c627eefe2f48d638',
    boardType: 'Static Billboard - Unipole',
    boardLocation: 'Admiralty Way, Lagos',
  },
  images: [
    {
      id: '6b40a1c9e1d4a3b2c1d0f0aa',
      url: 'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/live.jpg?X-Amz-Signature=...',
      downloadUrl:
        'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/live.jpg?response-content-disposition=attachment...&X-Amz-Signature=...',
      label: 'Digital Billboard - Static',
      caption:
        'Your campaign is now live. Here are the latest images from the billboard locations.',
      note: null,
      createdAt: '2026-11-05T08:30:00.000Z',
    },
  ],
};

export const userBookingTrackEmptyExample = {
  bookingId: '6b3f2a1c9e1d4a3b2c1d0f30',
  reference: 'ORD-00124',
  available: false,
  campaignStatus: 'NOT_LIVE',
  campaignLabel: 'Not Live',
  canViewReport: false,
  canRenew: false,
  renewWith: null,
  deploymentStatus: null,
  deploymentLabel: null,
  progress: null,
  stages: [],
};

export const userPendingRenewalExample = {
  bookingId: '6b4a2a1c9e1d4a3b2c1d0f41',
  reference: 'ORD-60213907561234',
  bookingStatus: 'PENDING',
  startDate: '2026-12-15T00:00:00.000Z',
  durationInMonths: 1,
  orderId: '6b4a2a1c9e1d4a3b2c1d0f40',
};

export const userRenewalEstimateExample = {
  bookingId: '6b3f2a1c9e1d4a3b2c1d0f30',
  reference: 'ORD-00124',
  board: {
    billboardId: '6b17e224c627eefe2f48d638',
    name: 'Lekki Phase 1 Billboard',
    mediaType: 'Digital Billboard',
    size: '94x6 ft',
    location: 'Admiralty Way, Lagos',
    photo:
      'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/board.png?X-Amz-Signature=...',
    pricePerMonth: 450000,
  },
  currentEndDate: '2026-12-14T23:00:00.000Z',
  expiresInDays: 14,
  renewal: {
    startDate: '2026-12-15',
    endDate: '2027-01-14T23:00:00.000Z',
    durationInMonths: 1,
  },
  estimate: {
    pricePerMonth: 450000,
    durationInMonths: 1,
    subtotal: 450000,
    serviceFee: 45000,
    serviceFeePaidBy: 'CUSTOMER',
    absorbedServiceFee: 0,
    vat: 33750,
    total: 528750,
  },
  pendingRenewal: null,
  periodOptions: [
    { value: 1, label: '1 Month' },
    { value: 2, label: '2 Months' },
    { value: 3, label: '3 Months' },
    { value: 6, label: '6 Months' },
  ],
  maxDurationInMonths: 24,
  canSubmit: true,
};

export const userRenewalRequestExample = {
  orderId: '6b4a2a1c9e1d4a3b2c1d0f40',
  bookingRef: 'VAAD-BK-0091',
  bookingId: '6b4a2a1c9e1d4a3b2c1d0f41',
  reference: 'ORD-60213907561234',
  bookingStatus: 'PENDING',
  renewedFrom: '6b3f2a1c9e1d4a3b2c1d0f30',
  currentEndDate: '2026-12-14T23:00:00.000Z',
  startDate: '2026-12-15T00:00:00.000Z',
  endDate: '2027-01-14T23:00:00.000Z',
  durationInMonths: 1,
  totalAmount: 528750,
};

export const myProfileExample = {
  userId: '6b0f1c2a9d3e4f5a6b7c8d9e',
  firstName: 'John',
  lastName: 'Doe',
  fullName: 'John Doe',
  email: 'johndoe@company.com',
  phoneNumber: '+2349085678333',
  avatarUrl:
    'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/avatar.jpg',
  avatar:
    'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/avatar.jpg?X-Amz-Signature=...',
  status: 'ACTIVE',
  referralCode: 'JOHN7K2Q',
  createdAt: '2026-10-01T09:00:00.000Z',
};

export const myTransactionStatsExample = {
  totalPaid: 1250000,
  paidTransactions: 3,
  totalRefunded: 0,
  outstanding: 528750,
  outstandingOrders: 1,
};

export const myTransactionStatsEmptyExample = {
  totalPaid: 0,
  paidTransactions: 0,
  totalRefunded: 0,
  outstanding: 0,
  outstandingOrders: 0,
};

export const myTransactionsExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    {
      transactionId: '6b4b2a1c9e1d4a3b2c1d0f50',
      reference: 'TXN-0024',
      paymentReference: 'INV-20260220091200',
      orderId: '6b4a2a1c9e1d4a3b2c1d0f40',
      bookingRef: 'VAAD-BK-0091',
      brandName: 'VAAD Limited',
      board: {
        billboardId: '6b17e224c627eefe2f48d638',
        name: 'Lekki Phase 1 Billboard',
        kind: 'Static board',
      },
      otherBoards: 0,
      date: '2026-02-20T09:15:00.000Z',
      amount: 450000,
      method: 'CARD',
      status: 'PAID',
      refundedAmount: 0,
    },
  ],
};

export const supportContactsExample = {
  callUs: { phone: '+234 908 567 8333', link: 'tel:+2349085678333' },
  whatsapp: {
    number: '+234 908 567 8333',
    link: 'https://wa.me/2349085678333',
  },
  email: { address: 'support@vaad.ng', link: 'mailto:support@vaad.ng' },
  socials: [
    { platform: 'INSTAGRAM', url: 'https://instagram.com/vaad' },
    { platform: 'FACEBOOK', url: 'https://facebook.com/vaad' },
    { platform: 'LINKEDIN', url: 'https://linkedin.com/company/vaad' },
  ],
};
