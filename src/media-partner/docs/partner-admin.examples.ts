/**
 * Example response bodies for the admin Media Partners pages. They mirror
 * what PartnerAdminService returns. Ids and names are made up.
 */
const metric = (value: number, lastWeekValue: number) => ({
  value,
  lastWeekValue,
  changePercent:
    lastWeekValue > 0
      ? Number((((value - lastWeekValue) / lastWeekValue) * 100).toFixed(1))
      : null,
});

export const partnerStatsExample = {
  totalPartners: metric(124, 120),
  activePartners: metric(96, 93),
  pendingRequests: metric(9, 11),
  suspendedPartners: metric(3, 3),
};

export const partnerStatsEmptyExample = {
  totalPartners: metric(0, 0),
  activePartners: metric(0, 0),
  pendingRequests: metric(0, 0),
  suspendedPartners: metric(0, 0),
};

const row = (
  index: number,
  status: string,
  boardCount: number,
  partnerCode: string | null,
) => ({
  partnerId: `6b2160dcf728b097268d96${String(10 + index)}`,
  mediaPartner: 'Prime Billboard Agency',
  businessName: 'Prime Billboard Agency',
  fullName: 'John Shawn',
  email: `john${index}@primebillboard.com`,
  partnerCode,
  primaryContact: 'Mary James',
  dateJoined: '2026-05-12T09:00:00.000Z',
  boardCount,
  status,
});

export const partnerPageExample = {
  count: 3,
  limit: 10,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    row(1, 'PENDING', 0, null),
    row(2, 'ACTIVE', 24, 'MP-VAAD-002'),
    row(3, 'INCOMPLETE', 0, null),
  ],
};

export const partnerPageEmptyExample = {
  count: 0,
  limit: 10,
  totalPages: 0,
  currentPage: 1,
  nextPage: null,
  foundItems: [],
};

export const partnerCsvExample =
  'Partner ID,First Name,Last Name,Email Address,Contact Person,No of Boards,Account Status,Date Joined\r\nMP-VAAD-002,John,Shawn,john2@primebillboard.com,Mary James,24,Active,2026-05-12\r\n';

export const partnerBoardsExample = {
  count: 2,
  limit: 5,
  totalPages: 1,
  currentPage: 1,
  nextPage: null,
  foundItems: [
    {
      boardId: '6a1f0c2e9b1d4a0012ab34cd',
      name: 'Static Billboard - Bridge Panel',
      partnerCode: 'MP-VAAD-002',
      location: 'Muler Ilepo, Iyanaipaja',
      status: 'Approved',
    },
    {
      boardId: '6a1f0c2e9b1d4a0012ab34ce',
      name: 'Static Billboard - Bridge Panel',
      partnerCode: 'MP-VAAD-002',
      location: 'Muler Ilepo, Iyanaipaja',
      status: 'Pending',
    },
  ],
};

export const partnerDeletedExample = {
  partnerId: '6b2160dcf728b097268d9612',
  deleted: true,
};
