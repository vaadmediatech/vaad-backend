const metricOf = (value: number, lastWeekValue: number) => ({
  value,
  lastWeekValue,
  changePercent: Number(
    (((value - lastWeekValue) / lastWeekValue) * 100).toFixed(1),
  ),
});

export const subscriberExample = {
  _id: '6b2a31c09e1d4a3b2c1d0f20',
  email: 'ada@example.com',
  active: true,
  subscribedAt: '2026-12-18T10:00:00.000Z',
  createdAt: '2026-12-18T10:00:00.000Z',
  updatedAt: '2026-12-18T10:00:00.000Z',
  __v: 0,
};

export const unsubscribedExample = {
  ...subscriberExample,
  active: false,
  unsubscribedAt: '2026-12-20T08:30:00.000Z',
  updatedAt: '2026-12-20T08:30:00.000Z',
};

export const subscriberStatsExample = {
  totalSubscribers: metricOf(34000, 33074),
  activeSubscribers: metricOf(30200, 29380),
  expiredSubscribers: metricOf(3800, 3694),
};

export const emptySubscriberStatsExample = {
  totalSubscribers: { value: 0, lastWeekValue: 0, changePercent: null },
  activeSubscribers: { value: 0, lastWeekValue: 0, changePercent: null },
  expiredSubscribers: { value: 0, lastWeekValue: 0, changePercent: null },
};

export const subscriberListExample = {
  count: 256,
  limit: 10,
  totalPages: 26,
  currentPage: 1,
  nextPage: 2,
  foundItems: [
    {
      subscriberId: '6b2a31c09e1d4a3b2c1d0f20',
      email: 'ada@example.com',
      dateSubscribed: '2026-10-25T09:12:00.000Z',
      status: 'ACTIVE',
      unsubscribedAt: null,
    },
    {
      subscriberId: '6b2a31c09e1d4a3b2c1d0f21',
      email: 'mariam@example.com',
      dateSubscribed: '2026-10-22T14:40:00.000Z',
      status: 'EXPIRED',
      unsubscribedAt: '2026-11-30T08:05:00.000Z',
    },
  ],
};

export const emptySubscriberListExample = {
  count: 0,
  limit: 10,
  totalPages: 0,
  currentPage: 1,
  nextPage: null,
  foundItems: [],
};

export const subscriberCsvExample =
  'Email Address,Account Status,Date Subscribed\r\n' +
  'ada@example.com,Active,2026-10-25\r\n' +
  'mariam@example.com,Expired,2026-10-22\r\n';

export const subscriberDeletedExample = {
  subscriberId: '6b2a31c09e1d4a3b2c1d0f20',
  email: 'ada@example.com',
  deleted: true,
};
