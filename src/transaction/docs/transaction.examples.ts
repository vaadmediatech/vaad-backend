/**
 * Example response bodies for Swagger. They mirror what the services return;
 * update them when a response changes. Ids and names are made up.
 */
const paidResult = {
  transactionId: '6b22a1b2c3d4e5f607182931',
  reference: 'TXN-8K2M4Q1Z',
  paymentReference: 'INV-37I55TK54MD2BZ',
  orderId: '6b1ff929c31d9f73b950d7d1',
  amount: 352500,
  status: 'PAID',
  method: 'CARD',
  paidAt: '2026-12-15T09:42:10.000Z',
  message: 'Successful',
};

export const verifyExamples = {
  paid: { summary: 'Paid', value: paidResult },
  pending: {
    summary: 'Still waiting on Paystack: check again shortly',
    value: {
      ...paidResult,
      status: 'PENDING',
      method: null,
      paidAt: null,
      message: null,
    },
  },
  failed: {
    summary: 'Declined or abandoned',
    value: {
      ...paidResult,
      status: 'FAILED',
      paidAt: null,
      message: 'Declined by authorization provider',
    },
  },
};

const metric = (value: number, lastWeekValue: number) => ({
  value,
  lastWeekValue,
  changePercent:
    lastWeekValue > 0
      ? Number((((value - lastWeekValue) / lastWeekValue) * 100).toFixed(1))
      : null,
});

export const transactionStatsExample = {
  totalRevenue: metric(3525000, 2820000),
  successfulPayments: metric(10, 8),
  pendingPayments: metric(3, 3),
  failedPayments: metric(2, 0),
};

export const transactionPageExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    {
      transactionId: '6b22a1b2c3d4e5f607182931',
      reference: 'TXN-8K2M4Q1Z',
      paymentReference: 'INV-37I55TK54MD2BZ',
      customer: {
        id: '6b0d5cf101f96dedc4985bdd',
        name: 'Ada Obi',
        email: 'ada@example.com',
      },
      amount: 352500,
      method: 'CARD',
      status: 'PAID',
      refundStatus: null,
      refundedAmount: 0,
      date: '2026-12-15T09:42:10.000Z',
      createdAt: '2026-12-15T09:40:02.000Z',
    },
  ],
};

export const transactionDetailsExample = {
  transactionId: '6b22a1b2c3d4e5f607182931',
  reference: 'TXN-8K2M4Q1Z',
  paymentReference: 'INV-37I55TK54MD2BZ',
  amount: 352500,
  currency: 'NGN',
  method: 'CARD',
  status: 'PAID',
  paidAt: '2026-12-15T09:42:10.000Z',
  createdAt: '2026-12-15T09:40:02.000Z',
  message: 'Successful',
  refundStatus: null,
  refundedAmount: 0,
  refundableAmount: 352500,
  canRefund: true,
  refunds: [],
  customer: {
    id: '6b0d5cf101f96dedc4985bdd',
    name: 'Ada Obi',
    email: 'ada@example.com',
    phoneNumber: '+2348012345678',
  },
  order: {
    id: '6b1ff929c31d9f73b950d7d1',
    reference: 'INV-37I55TK54MD2BZ',
    bookingRef: 'VAAD-BK-3NA4',
    brandName: 'VAAD Limited',
    paymentType: 'CONFIRMED',
  },
  bookings: [
    {
      bookingId: '6b1ff929c31d9f73b950d7d2',
      reference: 'ORD-DW16KXX7D7ABGO',
      board: '98 Sheet',
      location: 'Allen Avenue, Ikeja, Lagos',
      startDate: '2027-06-01T00:00:00.000Z',
      amount: 300000,
      bookingStatus: 'PENDING',
    },
  ],
};

const refundEntry = {
  refundId: '6b23c4d5e6f7081920a1b2c3',
  amount: 352500,
  reason: 'Board unavailable for the booked dates',
  status: 'PENDING',
  message: null,
  createdAt: '2026-12-16T10:00:00.000Z',
  processedAt: null,
};
const cancelled = transactionDetailsExample.bookings.map((booking) => ({
  ...booking,
  bookingStatus: 'CANCELLED',
}));

/** Initiate Refund / Check refund: the details in each refund state. */
export const refundExamples = {
  fullPending: {
    summary: 'Full refund sent; waiting on Paystack (bookings cancelled)',
    value: {
      ...transactionDetailsExample,
      refundStatus: 'REFUND_PENDING',
      refundableAmount: 352500,
      canRefund: false,
      refunds: [refundEntry],
      bookings: cancelled,
    },
  },
  refunded: {
    summary: 'Full refund processed',
    value: {
      ...transactionDetailsExample,
      refundStatus: 'REFUNDED',
      refundedAmount: 352500,
      refundableAmount: 0,
      canRefund: false,
      refunds: [
        {
          ...refundEntry,
          status: 'PROCESSED',
          processedAt: '2026-12-16T10:05:00.000Z',
        },
      ],
      bookings: cancelled,
    },
  },
  partial: {
    summary: 'Partial refund processed (bookings kept)',
    value: {
      ...transactionDetailsExample,
      refundStatus: 'PARTIALLY_REFUNDED',
      refundedAmount: 100000,
      refundableAmount: 252500,
      canRefund: true,
      refunds: [
        {
          ...refundEntry,
          amount: 100000,
          reason: 'One week of downtime',
          status: 'PROCESSED',
          processedAt: '2026-12-16T10:05:00.000Z',
        },
      ],
    },
  },
  failed: {
    summary: 'Refund failed at Paystack; can be tried again',
    value: {
      ...transactionDetailsExample,
      refundStatus: null,
      canRefund: true,
      refunds: [
        {
          ...refundEntry,
          status: 'FAILED',
          message: 'Refund could not be processed',
        },
      ],
      bookings: cancelled,
    },
  },
};
