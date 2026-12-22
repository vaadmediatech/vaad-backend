/**
 * Example response bodies for Swagger. They mirror what the services return;
 * update them when a response changes. Ids, names and links are made up.
 */
import { presentedBoardExample } from 'src/billboard/docs/billboard.examples';

const PHOTO =
  'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/board.png?X-Amz-Expires=3600&X-Amz-Signature=...';
const ARTWORK =
  'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/application/pdf/artwork.pdf?X-Amz-Expires=3600&X-Amz-Signature=...';

/** The tracker at Installation Ongoing, as in the design. */
export const deploymentTrackerExample = {
  available: true,
  currentStatus: 'INSTALLATION_ONGOING',
  stages: [
    {
      status: 'AWAITING_DEPLOYMENT',
      label: 'Production Ongoing',
      state: 'COMPLETED',
      date: '2026-05-28T09:00:00.000Z',
      action: null,
      nextStatus: null,
      blockedReason: null,
    },
    {
      status: 'DISPATCH_TO_SITE',
      label: 'Dispatch to site',
      state: 'COMPLETED',
      date: '2026-05-28T13:00:00.000Z',
      action: null,
      nextStatus: null,
      blockedReason: null,
    },
    {
      status: 'INSTALLATION_ONGOING',
      label: 'Installation Ongoing',
      state: 'CURRENT',
      date: '2026-05-28T16:30:00.000Z',
      action: 'COMPLETE',
      nextStatus: 'LIVE',
      blockedReason: null,
    },
  ],
};

export const deploymentCompleteExample = {
  bookingId: '6b1ff929c31d9f73b950d7d2',
  deploymentStatus: 'INSTALLATION_ONGOING',
  deploymentTracker: deploymentTrackerExample,
};

export const cartItemExample = {
  _id: '6b1fe957c9fe49fd92db7f55',
  userId: '6b0d5cf101f96dedc4985bdd',
  billboard: presentedBoardExample,
  startDate: '2027-06-01T00:00:00.000Z',
  durationInMonths: 2,
  __v: 0,
  bookable: true,
  amount: 300000,
};

export const cartExample = {
  carts: [cartItemExample],
  count: 1,
  subtotal: 300000,
};

export const bookingSummaryExample = {
  count: 1,
  items: [
    {
      billboardId: '6b17e224c627eefe2f48d638',
      name: '98 Sheet',
      mediaType: 'Static Billboard',
      location: 'Allen Avenue, Ikeja, Lagos',
      photo: PHOTO,
      startDate: '2027-06-01T00:00:00.000Z',
      endDate: '2027-08-01T00:00:00.000Z',
      durationInMonths: 2,
      pricePerMonth: 150000,
      amount: 300000,
    },
  ],
  subtotal: 300000,
  serviceFee: 30000,
  serviceFeePaidBy: 'CUSTOMER',
  absorbedServiceFee: 0,
  vat: 22500,
  total: 352500,
};

const orderBoard = {
  _id: '6b17e224c627eefe2f48d638',
  mediaType: 'Static Billboard',
  productType: '98 Sheet',
  locationAddress: 'Allen Avenue, Ikeja',
  city: 'Ikeja',
  state: 'Lagos',
};

/** An order as booking, GET /orders/{id} and Pay Later return it. */
export const orderExample = {
  _id: '6b1ff929c31d9f73b950d7d1',
  userId: '6b0d5cf101f96dedc4985bdd',
  bookings: [
    {
      _id: '6b1ff929c31d9f73b950d7d2',
      status: 'PENDING',
      billboard: orderBoard,
      reference: 'ORD-DW16KXX7D7ABGO',
      order: '6b1ff929c31d9f73b950d7d1',
      user: '6b0d5cf101f96dedc4985bdd',
      startDate: '2027-06-01T00:00:00.000Z',
      durationInMonths: 2,
      endDate: '2027-08-01T00:00:00.000Z',
      pricePerMonth: 150000,
      amount: 300000,
      renewal: false,
      createdAt: '2026-12-14T14:11:53.464Z',
      updatedAt: '2026-12-14T14:11:53.611Z',
    },
  ],
  totalAmount: 352500,
  subtotal: 300000,
  serviceFee: 30000,
  serviceFeePaidBy: 'CUSTOMER',
  vat: 22500,
  paymentType: 'PAY_LATER',
  status: 'PENDING',
  brandName: 'VAAD Limited',
  industry: 'Media',
  campaignObjective: 'Brand awareness',
  additionalInfo: 'Please use the night-time artwork',
  documents: [],
  acceptTermsAndConditions: true,
  reference: 'INV-37I55TK54MD2BZ',
  bookingRef: 'VAAD-BK-3NA4',
  createdAt: '2026-12-14T14:11:53.612Z',
  updatedAt: '2026-12-14T14:11:53.612Z',
  __v: 0,
};

/** GET /orders/pay-later: boards are not filled in here, only their ids. */
export const payLaterOrdersExample = {
  orders: [
    {
      ...orderExample,
      bookings: orderExample.bookings.map((booking) => ({
        ...booking,
        billboard: booking.billboard._id,
      })),
    },
  ],
};

/** Pay Now: the same order, plus Paystack's link and reference. */
export const payNowOrderExample = {
  ...orderExample,
  paymentType: 'CONFIRMED',
  paymentReference: 'INV-37I55TK54MD2BZ',
  paymentLink: 'https://checkout.paystack.com/abc123xyz',
};

export const resumePaymentExample = {
  paymentLink: 'https://checkout.paystack.com/abc123xyz',
  paymentReference: 'INV-37I55TK54MD2BZ-mj4k2x9a',
};

/** A booking document, as the status routes return it. */
export const bookingDocumentExample = {
  _id: '6b1ff929c31d9f73b950d7d2',
  status: 'CONFIRMED',
  deploymentStatus: 'AWAITING_DEPLOYMENT',
  billboard: {
    _id: '6b17e224c627eefe2f48d638',
    mediaType: 'Static Billboard',
    productType: '98 Sheet',
  },
  reference: 'ORD-DW16KXX7D7ABGO',
  order: '6b1ff929c31d9f73b950d7d1',
  user: '6b0d5cf101f96dedc4985bdd',
  startDate: '2027-06-01T00:00:00.000Z',
  durationInMonths: 2,
  endDate: '2027-08-01T00:00:00.000Z',
  pricePerMonth: 150000,
  amount: 300000,
  renewal: false,
  createdAt: '2026-12-14T14:11:53.464Z',
  updatedAt: '2026-12-15T09:02:11.204Z',
};

export const bookingTableExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    {
      bookingId: '6b1ff929c31d9f73b950d7d2',
      reference: 'ORD-DW16KXX7D7ABGO',
      customer: {
        id: '6b0d5cf101f96dedc4985bdd',
        name: 'Ada Obi',
        email: 'ada@example.com',
      },
      mediaType: 'Static Billboard',
      productType: '98 Sheet',
      size: '40x10 ft',
      startDate: '2027-06-01T00:00:00.000Z',
      endDate: '2027-08-01T00:00:00.000Z',
      expiresInDays: 229,
      amount: 300000,
      paymentStatus: 'AWAITING_PAYMENT',
      bookingStatus: 'PENDING',
      deploymentStatus: null,
      renewal: false,
      createdAt: '2026-12-14T14:11:53.464Z',
    },
  ],
};

export const bookingChartExample = {
  period: 'week',
  timezone: 'Africa/Lagos',
  from: '2026-12-14',
  to: '2026-12-20',
  total: 4,
  points: [
    { date: '2026-12-14', count: 4 },
    { date: '2026-12-15', count: 0 },
    { date: '2026-12-16', count: 0 },
    { date: '2026-12-17', count: 0 },
    { date: '2026-12-18', count: 0 },
    { date: '2026-12-19', count: 0 },
    { date: '2026-12-20', count: 0 },
  ],
};

export const bookingDetailsExample = {
  bookingId: '6b1ff929c31d9f73b950d7d2',
  reference: 'ORD-DW16KXX7D7ABGO',
  bookingStatus: 'PENDING',
  deploymentStatus: null,
  renewal: false,
  startDate: '2027-06-01T00:00:00.000Z',
  endDate: '2027-08-01T00:00:00.000Z',
  durationInMonths: 2,
  expiresInDays: 229,
  pricePerMonth: 150000,
  amount: 300000,
  commission: {
    base: 300000,
    amount: 30000,
    partnerEarning: 270000,
    commissionType: 'PERCENTAGE',
    rate: 10,
    calculatedOn: 'BOARD_BOOKING_AMOUNT',
    applied: true,
  },
  createdAt: '2026-12-14T14:11:53.464Z',
  customer: {
    id: '6b0d5cf101f96dedc4985bdd',
    name: 'Ada Obi',
    email: 'ada@example.com',
    phoneNumber: '+2348012345678',
  },
  board: {
    id: '6b17e224c627eefe2f48d638',
    mediaType: 'Static Billboard',
    productType: '98 Sheet',
    size: '40x10 ft',
    location: 'Allen Avenue, Ikeja, Lagos',
    city: 'Ikeja',
    partnerId: 'VAAD-MP-0049',
    mediaPartnerId: '6b0d5cf101f96dedc4985bde',
    price: 250000,
    photos: [PHOTO],
  },
  order: {
    id: '6b1ff929c31d9f73b950d7d1',
    reference: 'INV-37I55TK54MD2BZ',
    bookingRef: 'VAAD-BK-3NA4',
    brandName: 'VAAD Limited',
    industry: 'Media',
    campaignObjective: 'Brand awareness',
    additionalInfo: 'Please use the night-time artwork',
    documents: [ARTWORK],
    couponCode: null,
    paymentType: 'PAY_LATER',
    paymentStatus: 'AWAITING_PAYMENT',
    subtotal: 300000,
    serviceFee: 30000,
    serviceFeePaidBy: 'CUSTOMER',
    absorbedServiceFee: 0,
    vat: 22500,
    totalAmount: 352500,
    otherBookings: [
      {
        bookingId: '6b1ff929c31d9f73b950d7d3',
        reference: 'ORD-K2M8XQ1P4ZL7RT',
        bookingStatus: 'PENDING',
      },
    ],
  },
  cancellation: null,
  deploymentTracker: { available: false, currentStatus: null, stages: [] },
  payment: {
    status: 'PAID',
    method: 'CARD',
    transactionId: 'TXN-12345678',
    paidAt: '2026-12-14T14:20:05.000Z',
  },
};

export const bookingTotalsExample = {
  period: 'week',
  timezone: 'Africa/Lagos',
  groups: [
    { start: '2026-12-06T23:00:00.000Z', total: 3 },
    { start: '2026-12-13T23:00:00.000Z', total: 4 },
  ],
};

export const weeklyComparisonExample = {
  timezone: 'Africa/Lagos',
  thisWeek: {
    start: '2026-12-13T23:00:00.000Z',
    end: '2026-12-15T09:00:00.000Z',
    total: 4,
  },
  lastWeek: {
    start: '2026-12-06T23:00:00.000Z',
    end: '2026-12-13T23:00:00.000Z',
    total: 3,
  },
  difference: 1,
  percentageChange: 33.33,
};

const campaignImage = {
  id: '6b21c0d1e2f3a4b5c6d7e8f9',
  url: PHOTO,
  note: 'Your campaign is now live. Here are the latest images from the billboard locations.',
  label: 'Static Billboard - 98 Sheet',
  source: 'ADMIN',
  createdAt: '2026-12-15T10:30:00.000Z',
};

/** GET /orders/admins/bookings/{id}/report (and after adding or removing). */
export const campaignReportExample = {
  bookingId: '6b1ff929c31d9f73b950d7d2',
  reference: 'ORD-DW16KXX7D7ABGO',
  bookingStatus: 'CONFIRMED',
  campaign: {
    bookingPeriod: {
      startDate: '2027-06-01T00:00:00.000Z',
      endDate: '2027-08-01T00:00:00.000Z',
    },
    bookingDate: '2026-12-14T14:11:53.464Z',
    campaignStatus: 'AWAITING_DEPLOYMENT',
    boardId: '6b17e224c627eefe2f48d638',
    boardType: 'Static Billboard - 98 Sheet',
    boardLocation: 'Allen Avenue, Ikeja, Lagos',
    partnerId: 'VAAD-MP-0049',
    mediaPartnerId: '6b0d5cf101f96dedc4985bde',
  },
  nextAction: 'GO_LIVE',
  canGoLive: true,
  images: [campaignImage],
  partnerImages: [],
};

/** The report in each state the top-right button can be in. */
export const campaignReportStates = {
  noImages: {
    summary: 'Confirmed, no images yet: Go Live shown but disabled',
    value: {
      ...campaignReportExample,
      nextAction: 'GO_LIVE',
      canGoLive: false,
      images: [],
    },
  },
  readyToGoLive: {
    summary: 'Images added: Go Live enabled',
    value: campaignReportExample,
  },
  live: {
    summary: 'Live: the button is Complete',
    value: {
      ...campaignReportExample,
      campaign: { ...campaignReportExample.campaign, campaignStatus: 'LIVE' },
      nextAction: 'COMPLETE',
      canGoLive: false,
    },
  },
  completed: {
    summary: 'Completed: no button',
    value: {
      ...campaignReportExample,
      campaign: {
        ...campaignReportExample.campaign,
        campaignStatus: 'COMPLETED',
      },
      nextAction: null,
      canGoLive: false,
    },
  },
  notConfirmed: {
    summary: 'Booking not confirmed: no button, images cannot be added',
    value: {
      ...campaignReportExample,
      bookingStatus: 'RESERVED',
      campaign: { ...campaignReportExample.campaign, campaignStatus: null },
      nextAction: null,
      canGoLive: false,
      images: [],
    },
  },
};
