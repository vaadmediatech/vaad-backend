/**
 * Example response bodies for Swagger. They mirror what the service returns;
 * update them when a response changes. Ids and names are made up.
 */
export const partnerIdExample = {
  _id: '6b0a11c2d4e5f60718293a4b',
  code: 'VAAD-MP-0049',
  status: 'ASSIGNED',
  partner: {
    _id: '6b0a0f00d4e5f60718293a40',
    email: 'partner@example.com',
    fullName: 'Tunde Bello',
    businessName: 'Bello Outdoor Ltd',
  },
  boardCount: 12,
  createdAt: '2026-11-02T09:00:00.000Z',
  updatedAt: '2026-11-02T09:00:00.000Z',
};

export const partnerIdPageExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  nextPage: null,
  currentPage: 1,
  foundItems: [partnerIdExample],
};

/** mediaPartnerId is the partner's id, or null when unassigned. */
export const partnerIdOptionsExample = [
  {
    _id: '6b0a11c2d4e5f60718293a4b',
    code: 'VAAD-MP-0049',
    mediaPartnerId: '6b0a0f00d4e5f60718293a40',
  },
];

export const partnerIdDeletedExample = {
  id: '6b0a11c2d4e5f60718293a4b',
  deleted: true,
  code: 'VAAD-MP-0050',
  boardsMoved: 0,
  reassignedTo: null,
};

export const partnerIdReassignedExample = {
  id: '6b0a11c2d4e5f60718293a4b',
  deleted: true,
  code: 'VAAD-MP-0024',
  boardsMoved: 12,
  reassignedTo: 'VAAD-MP-0001',
};
