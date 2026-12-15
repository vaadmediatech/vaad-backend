/**
 * Example response bodies for Swagger. They mirror what the services return;
 * update them when a response changes. Ids and names are made up.
 */
const metric = (value: number, lastWeekValue: number | null) => ({
  value,
  lastWeekValue,
  changePercent:
    lastWeekValue && lastWeekValue > 0
      ? Number((((value - lastWeekValue) / lastWeekValue) * 100).toFixed(1))
      : null,
});

export const summaryExample = {
  totalBillboards: metric(42, 40),
  activeCampaigns: metric(4, 3),
  pendingBookings: metric(6, 2),
  revenue: metric(0, 0),
};

export const bookingStatsExample = {
  totalBookings: metric(14, 10),
  pendingBookings: metric(6, 2),
  liveCampaigns: metric(4, 3),
  totalRevenue: metric(0, 0),
};

export const bookingOverviewExample = {
  total: 14,
  confirmed: 5,
  pending: 6,
  other: 3,
};

export const attentionExample = {
  totalItems: 2,
  items: [
    { type: 'PENDING_BOOKINGS', count: 6 },
    { type: 'BOARD_APPROVALS', count: 2 },
  ],
};

export const deploymentsExample = {
  count: 1,
  limit: 6,
  totalPages: 1,
  nextPage: null,
  currentPage: 1,
  foundItems: [
    {
      bookingId: '6b1ff929c31d9f73b950d7d2',
      reference: 'ORD-DW16KXX7D7ABGO',
      campaignName: 'VAAD Limited',
      location: 'Ikeja',
      state: 'Lagos',
      deploymentStatus: 'INSTALLATION_ONGOING',
      progress: 66,
      updatedAt: '2026-12-15T09:02:11.204Z',
    },
  ],
};

export const activitiesExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  nextPage: null,
  currentPage: 1,
  foundItems: [
    {
      id: '6b20a1b2c3d4e5f607182930',
      type: 'BOOKING_CONFIRMED',
      category: 'BOOKINGS_ORDERS',
      title: 'Booking confirmed',
      description: 'VAAD Limited - ORD-DW16KXX7D7ABGO',
      subDescription: null,
      status: 'CONFIRMED',
      entityType: 'Booking',
      entityId: '6b1ff929c31d9f73b950d7d2',
      createdAt: '2026-12-15T09:02:11.204Z',
    },
  ],
};
