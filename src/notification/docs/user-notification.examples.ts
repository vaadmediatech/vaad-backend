/** Swagger examples for the customer's notifications and Recent Activity. */

const item = (overrides: Record<string, unknown>) => ({
  notificationId: '6b41a0c19e1d4a3b2c1d0f40',
  type: 'PAYMENT_SUCCESSFUL',
  category: 'PAYMENTS',
  title: 'Payment successful',
  message: 'Your payment of ₦450,000 for VAAD-BK-0082 was successful.',
  action: 'VIEW_ORDER',
  entityType: 'Order',
  entityId: '6b3f2a1c9e1d4a3b2c1d0f20',
  read: true,
  createdAt: '2026-12-28T10:30:00.000Z',
  ...overrides,
});

export const userNotificationPageExample = {
  count: 3,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  unreadCount: 2,
  foundItems: [
    item({
      notificationId: '6b41a0c19e1d4a3b2c1d0f41',
      type: 'PAYMENT_REMINDER',
      title: 'Payment Reminder',
      message:
        'You have an outstanding payment of ₦450,000 for booking VAAD-BK-0082.',
      action: 'PAY',
      read: false,
    }),
    item({
      notificationId: '6b41a0c19e1d4a3b2c1d0f42',
      type: 'CAMPAIGN_LIVE',
      category: 'CAMPAIGNS',
      title: 'Campaign is live',
      message: 'Your campaign Glow beauty - ORD-48213907561234 is now live!',
      action: 'VIEW_CAMPAIGN',
      entityType: 'Booking',
      entityId: '6b3f2a1c9e1d4a3b2c1d0f30',
      read: false,
    }),
    item({}),
  ],
};

export const userActivityPageExample = {
  count: 2,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    item({}),
    item({
      notificationId: '6b41a0c19e1d4a3b2c1d0f43',
      type: 'BOOKING_SUBMITTED',
      category: 'BOOKINGS',
      title: 'Booking request submitted',
      message: 'You requested booking Glow beauty - VAAD-BK-0082.',
    }),
  ],
};
