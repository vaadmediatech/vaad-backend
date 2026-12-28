/** Swagger examples for the Services pages. */

const contact = {
  name: 'John Doe',
  phone: '080763542652',
  company: 'Skyline',
  email: 'johndoe@company.com',
};

export const serviceOptionsExample = {
  mediaTypes: [
    { value: 'PRINT', label: 'Print' },
    { value: 'TELEVISION', label: 'Television' },
    { value: 'RADIO', label: 'Radio' },
    { value: 'DIGITAL_MARKETING', label: 'Digital marketing' },
  ],
  campaignObjectives: ['Brand awareness', 'Product launch', 'Sales'],
  campaignBudgets: ['Below 1M', '1M - 5M', '5M - 10M'],
  campaignTimings: ['Immediately', 'Within 2 weeks', 'Flexible'],
  campaignDurations: ['1 week', '2 weeks', '1 month'],
  applicantTypes: ['Advertiser', 'Advertising agency', 'Media owner'],
  advertisingMediums: ['Outdoor advertising and billboards', 'Television'],
};

export const quoteSubmittedExample = {
  serviceRequestId: '6b3f2a1c9e1d4a3b2c1d0f20',
  serviceType: 'PRINT',
  serviceTypeLabel: 'Print',
  createdAt: '2026-02-28T10:24:00.000Z',
  message: 'Your request has been received. Our team will contact you shortly.',
};

export const arconSubmittedExample = {
  ...quoteSubmittedExample,
  serviceType: 'ARCON_VETTING',
  serviceTypeLabel: 'ARCON vetting',
};

export const arconDocumentExample = {
  fileUrl:
    'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/application/pdf/1f0c-authorization-letter.pdf',
  previewUrl:
    'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/application/pdf/1f0c-authorization-letter.pdf?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Expires=3600&X-Amz-Signature=<signature>',
  name: "Advertiser's authorization letter.pdf",
  size: 1258291,
  contentType: 'application/pdf',
  uploadedAt: '2026-10-12T10:24:00.000Z',
};

const card = (value: number, lastWeekValue: number) => ({
  value,
  lastWeekValue,
  changePercent: lastWeekValue
    ? Number((((value - lastWeekValue) / lastWeekValue) * 100).toFixed(1))
    : null,
});

export const serviceStatsExample = {
  allServices: card(256, 240),
  print: card(60, 58),
  television: card(48, 45),
  radio: card(52, 50),
  digitalMarketing: card(56, 52),
  arconVetting: card(40, 35),
};

export const serviceStatsEmptyExample = {
  allServices: card(0, 0),
  print: card(0, 0),
  television: card(0, 0),
  radio: card(0, 0),
  digitalMarketing: card(0, 0),
  arconVetting: card(0, 0),
};

export const servicePageExample = {
  count: 256,
  limit: 10,
  totalPages: 26,
  currentPage: 1,
  nextPage: 2,
  foundItems: [
    {
      serviceRequestId: '6b3f2a1c9e1d4a3b2c1d0f20',
      name: 'John Doe',
      email: 'johndoe@company.com',
      date: '2026-02-28T10:24:00.000Z',
      serviceType: 'PRINT',
      serviceTypeLabel: 'Print',
    },
    {
      serviceRequestId: '6b3f2a1c9e1d4a3b2c1d0f21',
      name: 'John Doe',
      email: 'johndoe@company.com',
      date: '2026-02-28T09:10:00.000Z',
      serviceType: 'ARCON_VETTING',
      serviceTypeLabel: 'ARCON vetting',
    },
  ],
};

export const serviceEmptyPageExample = {
  count: 0,
  limit: 10,
  totalPages: 0,
  currentPage: 1,
  nextPage: null,
  foundItems: [],
};

export const quoteDetailsExample = {
  serviceRequestId: '6b3f2a1c9e1d4a3b2c1d0f20',
  serviceType: 'PRINT',
  serviceTypeLabel: 'Print',
  date: '2026-02-28T10:24:00.000Z',
  contact,
  quote: {
    brandName: 'Skyline',
    companyAddress: 'Lagos, Nigeria',
    campaignObjective: 'Sales',
    campaignBudget: 'Below 1M',
    campaignTiming: '2 weeks',
    desiredConsumerAction: 'Sales generation',
    location: 'Lagos',
    targetAudience: 'Business owners',
    commencementDate: '2026-07-31T23:00:00.000Z',
    deliverables: null,
    campaignDuration: '2 weeks',
    mediaType: 'Print',
    campaignDetails: null,
  },
  arcon: null,
  documents: [],
};

export const arconDetailsExample = {
  serviceRequestId: '6b3f2a1c9e1d4a3b2c1d0f21',
  serviceType: 'ARCON_VETTING',
  serviceTypeLabel: 'ARCON vetting',
  date: '2026-10-12T10:24:00.000Z',
  contact,
  quote: null,
  arcon: {
    companyName: 'Chivita Foods Nigeria Ltd',
    companyAddress: '12 Adeola Odeku Street, Victoria Island, Lagos',
    applicantType: 'Advertiser',
    brandName: 'Chivita Foods Nigeria Ltd',
    campaignTitle: 'Launch product',
    proposedStartDate: '2026-09-30T23:00:00.000Z',
    advertisingMedium: 'Outdoor advertising and billboards',
    arconRenewal: true,
    campaignStartDate: '2026-09-30T23:00:00.000Z',
    campaignEndDate: '2026-11-11T23:00:00.000Z',
  },
  documents: [
    {
      key: 'authorizationLetter',
      label: "Advertiser's authorization letter",
      url: arconDocumentExample.previewUrl,
      name: "Advertiser's authorization letter.pdf",
      size: 1258291,
      contentType: 'application/pdf',
      uploadedAt: '2026-10-12T10:24:00.000Z',
    },
    {
      key: 'creativeMaterial',
      label: 'Advertising artwork or creative material',
      url: arconDocumentExample.previewUrl.replace(
        'authorization-letter',
        'creative-material',
      ),
      name: 'Advertising artwork or creative material.pdf',
      size: 1258291,
      contentType: 'application/pdf',
      uploadedAt: '2026-10-12T10:24:00.000Z',
    },
  ],
};
