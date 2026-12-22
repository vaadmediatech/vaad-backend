/** The admin dashboard's sidebar sections: what a role can be given. */
export enum AdminSectionEnum {
  DASHBOARD = 'DASHBOARD',
  BOARDS = 'BOARDS',
  BOOKINGS_ORDERS = 'BOOKINGS_ORDERS',
  TRANSACTIONS = 'TRANSACTIONS',
  MEDIA_PARTNERS = 'MEDIA_PARTNERS',
  CUSTOMERS = 'CUSTOMERS',
  WATCH_BOARD = 'WATCH_BOARD',
  BLOG = 'BLOG',
  SUBSCRIPTIONS = 'SUBSCRIPTIONS',
  SERVICES = 'SERVICES',
  REFERRALS = 'REFERRALS',
  SETTINGS = 'SETTINGS',
}

export const ADMIN_SECTIONS: Record<
  AdminSectionEnum,
  { label: string; description: string }
> = {
  [AdminSectionEnum.DASHBOARD]: {
    label: 'Dashboard',
    description: 'Summary cards, charts and the Activity History',
  },
  [AdminSectionEnum.BOARDS]: {
    label: 'Boards',
    description: 'Boards, Partner IDs and discounts',
  },
  [AdminSectionEnum.BOOKINGS_ORDERS]: {
    label: 'Bookings & Orders',
    description: 'Bookings, campaign deployment and reports',
  },
  [AdminSectionEnum.TRANSACTIONS]: {
    label: 'Transactions',
    description: 'Payments, refunds and expenses',
  },
  [AdminSectionEnum.MEDIA_PARTNERS]: {
    label: 'Media Partners',
    description: 'Partner accounts and registration review',
  },
  [AdminSectionEnum.CUSTOMERS]: {
    label: 'Customers',
    description: 'Customer accounts',
  },
  [AdminSectionEnum.WATCH_BOARD]: {
    label: 'Watch Billboard',
    description: 'Boards customers are watching',
  },
  [AdminSectionEnum.BLOG]: {
    label: 'Blog post',
    description: 'Publishing blog posts',
  },
  [AdminSectionEnum.SUBSCRIPTIONS]: {
    label: 'Subscriptions',
    description: 'Newsletter subscribers',
  },
  [AdminSectionEnum.SERVICES]: { label: 'Services', description: 'Services' },
  [AdminSectionEnum.REFERRALS]: {
    label: 'Referrals',
    description: 'Referrals',
  },
  [AdminSectionEnum.SETTINGS]: {
    label: 'Settings',
    description:
      'Team members, roles and permissions, checkout fees and commission',
  },
};

/** VIEW: open the pages (GET). MANAGE: also change things. */
export enum AccessLevelEnum {
  VIEW = 'VIEW',
  MANAGE = 'MANAGE',
}

/** The built-in role: every section, and the only one that manages itself. */
export const SUPER_ADMIN_ROLE_ID = 'super-admin';
export const SUPER_ADMIN_ROLE_NAME = 'Super Admin';

/** The Status column of All Team Members. */
export enum TeamMemberStatusEnum {
  ACTIVE = 'ACTIVE',
  PENDING = 'PENDING',
  DEACTIVATED = 'DEACTIVATED',
}

export enum TeamDeactivationReasonEnum {
  LEFT_ORGANIZATION = 'LEFT_ORGANIZATION',
  ROLE_OR_ACCESS_CHANGE = 'ROLE_OR_ACCESS_CHANGE',
  SECURITY_CONCERN = 'SECURITY_CONCERN',
  CUSTOM = 'CUSTOM',
}

export const TEAM_DEACTIVATION_REASON_LABELS: Record<
  TeamDeactivationReasonEnum,
  string
> = {
  [TeamDeactivationReasonEnum.LEFT_ORGANIZATION]:
    'Team member left organization',
  [TeamDeactivationReasonEnum.ROLE_OR_ACCESS_CHANGE]: 'Role or access change',
  [TeamDeactivationReasonEnum.SECURITY_CONCERN]: 'Security concern',
  [TeamDeactivationReasonEnum.CUSTOM]: 'Custom',
};

/** Invitation links work for 7 days. */
export const INVITE_MINUTES = 7 * 24 * 60;
export const INVITE_AUDIENCE = 'admin-invite';
export const INVALID_INVITE_LINK =
  'This invitation is not valid or has expired. Ask for a new one';
