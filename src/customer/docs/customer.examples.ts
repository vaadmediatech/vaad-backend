/**
 * Example response bodies for Swagger. They mirror what the service
 * returns; update them when a response changes. Ids and names are made up.
 */
export const customerProfileExample = {
  customerId: '6b0d5cf101f96dedc4985bdd',
  name: 'John Shawn',
  email: 'johnshawn@example.com',
  phoneNumber: '+2348084743645',
  status: 'ACTIVE',
  dateJoined: '2026-10-31T09:12:00.000Z',
  totalBookings: 120,
  totalSpend: 4800000,
  activeCampaigns: 6,
  deactivation: null,
  deletedAt: null,
  lastNudgedAt: '2026-12-10T14:30:00.000Z',
};

const pageOf = <T>(rows: T[]) => ({
  count: 256,
  limit: 5,
  totalPages: 52,
  currentPage: 1,
  nextPage: 2,
  foundItems: rows,
});

export const customerBookingsExample = pageOf([
  {
    bookingId: '6b1ff929c31d9f73b950d7d2',
    reference: 'ORD-DW16KXX7D7ABGO',
    orderId: '6b1ff929c31d9f73b950d7d1',
    billboard: {
      id: '6b17e224c627eefe2f48d638',
      name: 'Unipole',
      location: 'Allen Avenue, Ikeja, Lagos',
    },
    startDate: '2026-09-30T23:00:00.000Z',
    endDate: '2026-10-30T23:00:00.000Z',
    amount: 300000,
    bookingStatus: 'CONFIRMED',
    deploymentStatus: 'COMPLETED',
  },
  {
    bookingId: '6b1ff929c31d9f73b950d7d3',
    reference: 'ORD-K2M4Q1Z8X7ABCD',
    orderId: '6b1ff929c31d9f73b950d7e0',
    billboard: {
      id: '6b17e224c627eefe2f48d639',
      name: 'Unipole',
      location: 'Lekki Phase 1, Lagos',
    },
    startDate: '2026-09-30T23:00:00.000Z',
    endDate: '2026-10-30T23:00:00.000Z',
    amount: 200000,
    bookingStatus: 'PENDING',
    deploymentStatus: null,
  },
]);

export const customerPaymentsExample = pageOf([
  {
    transactionId: '6b22a1b2c3d4e5f607182931',
    reference: 'TXN-8K2M4Q1Z',
    paymentReference: 'INV-37I55TK54MD2BZ',
    orderId: '6b1ff929c31d9f73b950d7d1',
    amount: 200000,
    method: 'CARD',
    status: 'PAID',
    refundStatus: null,
    refundedAmount: 0,
    date: '2026-10-01T09:42:10.000Z',
  },
  {
    transactionId: '6b22a1b2c3d4e5f607182932',
    reference: 'TXN-3N5P7R9T',
    paymentReference: 'INV-48J66UL65NE3CA',
    orderId: '6b1ff929c31d9f73b950d7e0',
    amount: 200000,
    method: null,
    status: 'PENDING',
    refundStatus: null,
    refundedAmount: 0,
    date: '2026-10-01T08:10:00.000Z',
  },
]);

const metricOf = (value: number, lastWeekValue: number) => ({
  value,
  lastWeekValue,
  changePercent: Number(
    (((value - lastWeekValue) / lastWeekValue) * 100).toFixed(1),
  ),
});

export const customerStatsExample = {
  totalCustomers: metricOf(34000, 33074),
  activeCustomers: metricOf(30200, 29380),
  inactiveCustomers: metricOf(3800, 3694),
  newThisMonth: metricOf(1200, 820),
};

export const customerSignupsExample = {
  period: 'month',
  timezone: 'Africa/Lagos',
  from: '2026-09-01',
  to: '2026-09-30',
  total: 460,
  points: [
    { date: '2026-09-01', count: 12 },
    { date: '2026-09-02', count: 18 },
    { date: '2026-09-03', count: 0 },
  ],
};

export const customerListExample = {
  count: 256,
  limit: 10,
  totalPages: 26,
  currentPage: 1,
  nextPage: 2,
  foundItems: [
    {
      customerId: '6b0d5cf101f96dedc4985bdd',
      name: 'John Shawn',
      email: 'johnshawn@example.com',
      phoneNumber: '+2348084743645',
      totalBookings: 13,
      dateJoined: '2026-02-28T10:00:00.000Z',
      status: 'ACTIVE',
    },
    {
      customerId: '6b0d5cf101f96dedc4985bde',
      name: 'Ada Obi',
      email: 'ada@example.com',
      phoneNumber: '+2348031234567',
      totalBookings: 2,
      dateJoined: '2026-02-27T08:30:00.000Z',
      status: 'DEACTIVATED',
    },
    {
      customerId: '6b0d5cf101f96dedc4985bdf',
      name: 'Tola Ade',
      email: 'tola@example.com',
      phoneNumber: '+2348051112222',
      totalBookings: 0,
      dateJoined: '2026-02-26T12:00:00.000Z',
      status: 'AWAITING_EMAIL_VERIFICATION',
    },
  ],
};

export const customerCsvExample =
  'Customer ID,First Name,Last Name,Email Address,Phone Number,Total Bookings,Total Spend,Account Status,Date Joined\r\n' +
  '6b0d5cf101f96dedc4985bdd,John,Shawn,johnshawn@example.com,+2348084743645,13,4800000,Active,2026-02-28\r\n';

export const customerViewExample = {
  customerId: '6b0d5cf101f96dedc4985bdd',
  name: 'John Shawn',
  email: 'johnshawn@example.com',
  phoneNumber: '+2348084743645',
  status: 'ACTIVE',
  dateJoined: '2026-10-31T09:12:00.000Z',
  deactivation: null,
};

export const customerDeactivatedExample = {
  ...customerViewExample,
  status: 'DEACTIVATED',
  deactivation: {
    reason: 'POLICY_VIOLATION',
    reasonLabel: 'Violation of platform policy',
    note: null,
    at: '2026-12-16T10:00:00.000Z',
  },
};

export const customerDeletedExample = {
  customerId: '6b0d5cf101f96dedc4985bdd',
  deleted: true,
};

export const customerUnverifiedRow = {
  customerId: '6b0d5cf101f96dedc4985bdf',
  name: 'Tola Ade',
  email: 'tola@example.com',
  phoneNumber: '+2348051112222',
  totalBookings: 0,
  dateJoined: '2026-02-26T12:00:00.000Z',
  status: 'AWAITING_EMAIL_VERIFICATION',
};

export const customerProfileDeactivatedExample = {
  ...customerProfileExample,
  status: 'DEACTIVATED',
  deactivation: customerDeactivatedExample.deactivation,
};

export const customerProfileDeletedExample = {
  ...customerProfileExample,
  deletedAt: '2026-12-16T11:00:00.000Z',
};

export const customerReactivatedUnverifiedExample = {
  ...customerViewExample,
  status: 'AWAITING_EMAIL_VERIFICATION',
};

export const customerCustomDeactivatedExample = {
  ...customerViewExample,
  status: 'DEACTIVATED',
  deactivation: {
    reason: 'CUSTOM',
    reasonLabel: 'Custom',
    note: 'Duplicate account',
    at: '2026-12-16T10:00:00.000Z',
  },
};

const nudgeReasons = (unavailable: Partial<Record<string, string>>) =>
  [
    ['VERIFY_EMAIL', 'Verify their email'],
    ['COMPLETE_PAYMENT', 'Finish paying for a booking'],
    ['BOOK_BILLBOARD', 'Book a billboard'],
    ['CUSTOM', 'Custom message'],
  ].map(([value, label]) => ({
    value,
    label,
    needsMessage: value === 'CUSTOM',
    available: !unavailable[value],
    unavailableReason: unavailable[value] ?? null,
  }));

export const customerNudgeOptionsExample = {
  customerId: '6b0d5cf101f96dedc4985bdd',
  name: 'John Shawn',
  email: 'johnshawn@example.com',
  status: 'ACTIVE',
  canNudge: true,
  cannotNudgeReason: null,
  nextNudgeAt: null,
  unpaidBookings: 2,
  suggested: 'COMPLETE_PAYMENT',
  lastNudge: {
    reason: 'BOOK_BILLBOARD',
    reasonLabel: 'Book a billboard',
    message: null,
    at: '2026-12-10T14:30:00.000Z',
  },
  nudgeCount: 1,
  reasons: nudgeReasons({
    VERIFY_EMAIL: 'This customer has already verified their email',
  }),
};

export const customerNudgeOptionsUnverifiedExample = {
  customerId: '6b0d5cf101f96dedc4985bdf',
  name: 'Tola Ade',
  email: 'tola@example.com',
  status: 'AWAITING_EMAIL_VERIFICATION',
  canNudge: true,
  cannotNudgeReason: null,
  nextNudgeAt: null,
  unpaidBookings: 0,
  suggested: 'VERIFY_EMAIL',
  lastNudge: null,
  nudgeCount: 0,
  reasons: nudgeReasons({
    COMPLETE_PAYMENT: 'This customer has not verified their email yet',
    BOOK_BILLBOARD: 'This customer has not verified their email yet',
  }),
};

export const customerNudgeOptionsWaitExample = {
  ...customerNudgeOptionsExample,
  canNudge: false,
  cannotNudgeReason: 'This customer was nudged in the last 24 hours',
  nextNudgeAt: '2026-12-17T09:00:00.000Z',
  lastNudge: {
    reason: 'COMPLETE_PAYMENT',
    reasonLabel: 'Finish paying for a booking',
    message: 'Your Lekki board is still held for you until Friday.',
    at: '2026-12-16T09:00:00.000Z',
  },
  nudgeCount: 2,
};

export const customerNudgeOptionsDeactivatedExample = {
  ...customerNudgeOptionsExample,
  status: 'DEACTIVATED',
  canNudge: false,
  cannotNudgeReason: 'Activate this account before nudging the customer',
  nextNudgeAt: null,
  suggested: null,
};

export const customerNudgedExample = {
  customerId: '6b0d5cf101f96dedc4985bdd',
  nudged: true,
  reason: 'COMPLETE_PAYMENT',
  reasonLabel: 'Finish paying for a booking',
  message: 'Your Lekki board is still held for you until Friday.',
  subject: 'Your billboard booking is waiting for payment',
  sentTo: 'johnshawn@example.com',
  nudgedAt: '2026-12-16T09:00:00.000Z',
  nextNudgeAt: '2026-12-17T09:00:00.000Z',
  nudgeCount: 2,
};

export const customerNudgedVerifyExample = {
  customerId: '6b0d5cf101f96dedc4985bdf',
  nudged: true,
  reason: 'VERIFY_EMAIL',
  reasonLabel: 'Verify their email',
  message: null,
  subject: 'Verify your VAAD email to start booking',
  sentTo: 'tola@example.com',
  nudgedAt: '2026-12-16T09:00:00.000Z',
  nextNudgeAt: '2026-12-17T09:00:00.000Z',
  nudgeCount: 1,
};

export const customerNudgedCustomExample = {
  ...customerNudgedExample,
  reason: 'CUSTOM',
  reasonLabel: 'Custom message',
  message:
    'We have new LED boards on Admiralty Way. Reply if you want a quote.',
  subject: 'A message from the VAAD team',
};

export const emptyCustomerStatsExample = {
  totalCustomers: { value: 0, lastWeekValue: 0, changePercent: null },
  activeCustomers: { value: 0, lastWeekValue: 0, changePercent: null },
  inactiveCustomers: { value: 0, lastWeekValue: 0, changePercent: null },
  newThisMonth: { value: 0, lastWeekValue: 0, changePercent: null },
};

export const emptyCustomerListExample = {
  count: 0,
  limit: 10,
  totalPages: 0,
  currentPage: 1,
  nextPage: null,
  foundItems: [],
};
