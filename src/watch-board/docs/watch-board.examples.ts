/**
 * Example response bodies for Swagger. They mirror what the service
 * returns; update them when a response changes. Ids and names are made up.
 */
const metricOf = (value: number, lastWeekValue: number) => ({
  value,
  lastWeekValue,
  changePercent: Number(
    (((value - lastWeekValue) / lastWeekValue) * 100).toFixed(1),
  ),
});

export const watchStateExample = {
  billboardId: '6b17e224c627eefe2f48d638',
  watching: true,
  watchedAt: '2026-12-16T10:00:00.000Z',
  available: false,
};

export const unwatchExample = {
  billboardId: '6b17e224c627eefe2f48d638',
  watching: false,
};

export const watchStatusExample = {
  billboardId: '6b17e224c627eefe2f48d638',
  watching: true,
  watchedAt: '2026-12-16T10:00:00.000Z',
};

export const myWatchesExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    {
      watchedAt: '2026-12-16T10:00:00.000Z',
      available: false,
      billboard: {
        _id: '6b17e224c627eefe2f48d638',
        mediaType: 'LED Billboard',
        productType: 'Gantry LED',
        locationAddress: 'Admiralty Way',
        city: 'Lekki',
        state: 'Lagos',
        price: 1900000,
        currentPrice: 1900000,
        status: 'unavailable',
        availableInDays: 12,
        bookable: false,
        unavailableReason: 'This board is not available yet',
        photos: [
          'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/board.png?X-Amz-Signature=...',
        ],
      },
    },
  ],
};

export const myWatchStatsExample = {
  totalSaved: 4,
  available: 3,
  unavailable: 1,
  boardTypes: ['LED Billboard', 'Static Billboard'],
};

export const myWatchStatsEmptyExample = {
  totalSaved: 0,
  available: 0,
  unavailable: 0,
  boardTypes: [],
};

export const watchStatsExample = {
  totalWatches: metricOf(34000, 33074),
  boardsWatched: metricOf(1200, 1167),
  availableBoards: metricOf(310, 319),
};

export const watchFiltersExample = {
  billboards: [
    {
      billboardId: '6b17e224c627eefe2f48d638',
      name: 'Gantry LED',
      location: 'Lekki, Lagos',
    },
  ],
  locations: [{ state: 'Lagos', city: 'Lekki', label: 'Lekki, Lagos' }],
};

export const watchListExample = {
  count: 256,
  limit: 10,
  totalPages: 26,
  currentPage: 1,
  nextPage: 2,
  foundItems: [
    {
      customerId: '6b0d5cf101f96dedc4985bdd',
      customerName: 'John Ade',
      email: 'johnade@example.com',
      billboards: [
        {
          billboardId: '6b17e224c627eefe2f48d638',
          name: 'Gantry LED',
          location: 'Lekki, Lagos',
        },
        {
          billboardId: '6b17e224c627eefe2f48d639',
          name: 'Unipole',
          location: 'Ikeja, Lagos',
        },
      ],
      billboardsLabel: 'Gantry LED, Unipole',
      location: 'Lekki, Lagos',
      watchedOn: '2026-02-28T09:00:00.000Z',
      boardCount: 2,
    },
  ],
};

export const watchDetailsExample = {
  customerId: '6b0d5cf101f96dedc4985bdd',
  intent: {
    level: 'HIGH',
    title: 'High Purchase Intent',
    message: 'Customer has viewed 3 billboards within 24 hours.',
    boards: 3,
  },
  customer: {
    customerId: '6b0d5cf101f96dedc4985bdd',
    name: 'John Adebemiga',
    email: 'johnade@example.com',
    phoneNumber: '09016278192',
    status: 'ACTIVE',
  },
  watchInfo: {
    totalBoardsWatching: 5,
    firstWatched: '2026-10-01T09:00:00.000Z',
    lastActivity: '2026-10-02T15:30:00.000Z',
  },
  lastNudgedAt: null,
  canNudge: true,
};

export const watchedBoardsExample = {
  count: 5,
  limit: 7,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    {
      billboardId: '6b17e224c627eefe2f48d638',
      name: 'Gantry LED',
      location: 'Lekki, Lagos',
      type: 'Digital',
      mediaType: 'LED Billboard',
      watchedAt: '2026-10-01T09:00:00.000Z',
      lastViewedAt: '2026-10-02T15:30:00.000Z',
      viewCount: 4,
      available: false,
    },
  ],
};

export const nudgeExample = {
  customerId: '6b0d5cf101f96dedc4985bdd',
  nudged: true,
  nudgedAt: '2026-12-16T10:00:00.000Z',
};

export const removeWatchExample = {
  customerId: '6b0d5cf101f96dedc4985bdd',
  removed: true,
  boardsRemoved: 5,
};

export const watchAvailableStateExample = {
  ...watchStateExample,
  available: true,
};

export const watchDetailsNoIntentExample = {
  ...watchDetailsExample,
  intent: null,
  watchInfo: {
    totalBoardsWatching: 1,
    firstWatched: '2026-10-01T09:00:00.000Z',
    lastActivity: '2026-10-01T09:00:00.000Z',
  },
};

export const watchDetailsNudgedExample = {
  ...watchDetailsExample,
  lastNudgedAt: '2026-12-16T08:00:00.000Z',
  canNudge: false,
};

export const watchListFilteredExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    {
      ...watchListExample.foundItems[0],
      billboards: [watchListExample.foundItems[0].billboards[0]],
      billboardsLabel: 'Gantry LED',
      boardCount: 1,
    },
  ],
};

export const watchedBoardsDeletedRowExample = {
  ...watchedBoardsExample,
  foundItems: [
    ...watchedBoardsExample.foundItems,
    {
      billboardId: '6b17e224c627eefe2f48d640',
      name: null,
      location: null,
      type: null,
      mediaType: null,
      watchedAt: '2026-09-20T09:00:00.000Z',
      lastViewedAt: '2026-09-20T09:00:00.000Z',
      viewCount: 0,
      available: false,
    },
  ],
};
