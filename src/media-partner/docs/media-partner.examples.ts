/**
 * Example response bodies for Swagger. They mirror what the service returns;
 * update them when a response changes. Ids and names are made up.
 */
export const partnerIdsExample = { ids: ['VAAD-MP-0049', 'VAAD-MP-0050'] };

export const partnerOptionsExample = [
  {
    _id: '6b0a0f00d4e5f60718293a40',
    email: 'partner@example.com',
    fullName: 'Tunde Bello',
    businessName: 'Bello Outdoor Ltd',
    status: 'ACTIVE',
    verificationStatus: 'APPROVED',
  },
];

export const partnerDetailsExample = {
  _id: '6b0a0f00d4e5f60718293a40',
  partnerId: 'VAAD-MP-0049',
  fullName: 'Tunde Bello',
  email: 'partner@example.com',
  businessName: 'Bello Outdoor Ltd',
  address: '12 Allen Avenue',
  city: 'Ikeja',
  state: 'Lagos',
  country: 'Nigeria',
  logo: null,
  status: 'ACTIVE',
  verificationStatus: 'APPROVED',
  createdAt: '2026-11-01T08:00:00.000Z',
};
