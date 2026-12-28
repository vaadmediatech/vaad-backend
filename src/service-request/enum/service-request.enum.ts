/** The Service type column and the cards on the admin Services page. */
export enum ServiceTypeEnum {
  PRINT = 'PRINT',
  TELEVISION = 'TELEVISION',
  RADIO = 'RADIO',
  DIGITAL_MARKETING = 'DIGITAL_MARKETING',
  ARCON_VETTING = 'ARCON_VETTING',
}

export const SERVICE_TYPE_LABELS: Record<ServiceTypeEnum, string> = {
  [ServiceTypeEnum.PRINT]: 'Print',
  [ServiceTypeEnum.TELEVISION]: 'Television',
  [ServiceTypeEnum.RADIO]: 'Radio',
  [ServiceTypeEnum.DIGITAL_MARKETING]: 'Digital marketing',
  [ServiceTypeEnum.ARCON_VETTING]: 'ARCON vetting',
};

/** The Media type a Get a Quick Quote form can send. */
export const QUOTE_MEDIA_TYPES = [
  ServiceTypeEnum.PRINT,
  ServiceTypeEnum.TELEVISION,
  ServiceTypeEnum.RADIO,
  ServiceTypeEnum.DIGITAL_MARKETING,
] as const;

/**
 * The dropdowns on the web forms, from GET /services/options. The saved
 * values are plain text, so these lists can change without a migration.
 */
export const SERVICE_FORM_OPTIONS = {
  campaignObjectives: [
    'Brand awareness',
    'Product launch',
    'Sales',
    'Lead generation',
    'Customer engagement',
    'Event promotion',
    'Other',
  ],
  campaignBudgets: [
    'Below 1M',
    '1M - 5M',
    '5M - 10M',
    '10M - 50M',
    'Above 50M',
  ],
  campaignTimings: [
    'Immediately',
    'Within 2 weeks',
    'Within 1 month',
    'Within 3 months',
    'Flexible',
  ],
  campaignDurations: [
    '1 week',
    '2 weeks',
    '1 month',
    '3 months',
    '6 months',
    '12 months',
  ],
  applicantTypes: ['Advertiser', 'Advertising agency', 'Media owner'],
  advertisingMediums: [
    'Outdoor advertising and billboards',
    'Television',
    'Radio',
    'Print',
    'Digital and social media',
    'Cinema',
    'Other',
  ],
};
