/**
 * Example response bodies for Swagger. They mirror what the service returns;
 * update them when a response changes. Ids and names are made up.
 */
export const discountExample = {
  _id: '6b17f0943fcafabedd839cb5',
  name: 'October Billboard Campaign',
  type: 'PERCENTAGE',
  value: 20,
  startsAt: '2026-09-30T23:00:00.000Z',
  endsAt: '2026-10-31T22:59:59.000Z',
  durationDays: 31,
  status: 'ACTIVE',
  appliesToAllBoards: false,
  targets: [{ mediaType: 'Static Billboard', productType: '48 Sheet' }],
  createdAt: '2026-09-20T10:00:00.000Z',
  updatedAt: '2026-09-20T10:00:00.000Z',
};

export const discountPageExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  nextPage: null,
  currentPage: 1,
  foundItems: [discountExample],
};

export const discountStatsExample = {
  total: { count: 12, lastWeekCount: 10, changePercent: 20 },
  active: { count: 5, lastWeekCount: 5, changePercent: 0 },
  expired: { count: 4, lastWeekCount: 0, changePercent: null },
};

export const discountOptionsExample = [
  {
    _id: '6b17f0943fcafabedd839cb5',
    name: 'October Billboard Campaign',
    status: 'ACTIVE',
  },
];

export const discountBoardsExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  nextPage: null,
  currentPage: 1,
  foundItems: [
    {
      _id: '6b17e224c627eefe2f48d638',
      productType: '48 Sheet',
      mediaType: 'Static Billboard',
      locationAddress: 'Allen Avenue, Ikeja',
      city: 'Ikeja',
      state: 'Lagos',
      updatedAt: '2026-12-07T15:46:17.328Z',
    },
  ],
};

export const discountDeletedExample = {
  id: '6b17f0943fcafabedd839cb5',
  deleted: true,
};
