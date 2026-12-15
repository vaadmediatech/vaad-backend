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
