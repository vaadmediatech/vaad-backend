/** The Activity History tabs. */
export enum ActivityCategoryEnum {
  BOOKINGS_ORDERS = 'BOOKINGS_ORDERS',
  PAYMENT = 'PAYMENT',
  BOARDS = 'BOARDS',
  OTHER = 'OTHER',
}

export enum ActivityTypeEnum {
  NEW_BOOKING_ORDER = 'NEW_BOOKING_ORDER',
  BOOKING_CONFIRMED = 'BOOKING_CONFIRMED',
  BOOKING_CANCELLED = 'BOOKING_CANCELLED',
  DEPLOYMENT_STATUS_CHANGED = 'DEPLOYMENT_STATUS_CHANGED',
  PAYMENT_RECEIVED = 'PAYMENT_RECEIVED',
  PAYMENT_REFUNDED = 'PAYMENT_REFUNDED',
  BILLBOARD_ADDED = 'BILLBOARD_ADDED',
  BILLBOARD_APPROVAL_CHANGED = 'BILLBOARD_APPROVAL_CHANGED',
  BILLBOARD_DELETED = 'BILLBOARD_DELETED',
  BILLBOARD_STATUS_CHANGED = 'BILLBOARD_STATUS_CHANGED',
  PARTNER_REGISTRATION_SUBMITTED = 'PARTNER_REGISTRATION_SUBMITTED',
  PARTNER_VERIFICATION_CHANGED = 'PARTNER_VERIFICATION_CHANGED',
  PARTNER_DETAILS_UPDATED = 'PARTNER_DETAILS_UPDATED',
  PARTNER_SUSPENDED = 'PARTNER_SUSPENDED',
  PARTNER_REACTIVATED = 'PARTNER_REACTIVATED',
  PARTNER_DELETED = 'PARTNER_DELETED',
  CUSTOMER_DETAILS_UPDATED = 'CUSTOMER_DETAILS_UPDATED',
  CUSTOMER_DEACTIVATED = 'CUSTOMER_DEACTIVATED',
  CUSTOMER_REACTIVATED = 'CUSTOMER_REACTIVATED',
  CUSTOMER_DELETED = 'CUSTOMER_DELETED',
  CUSTOMER_NUDGED = 'CUSTOMER_NUDGED',
  TEAM_MEMBER_INVITED = 'TEAM_MEMBER_INVITED',
  TEAM_MEMBER_JOINED = 'TEAM_MEMBER_JOINED',
  TEAM_MEMBER_UPDATED = 'TEAM_MEMBER_UPDATED',
  TEAM_MEMBER_DEACTIVATED = 'TEAM_MEMBER_DEACTIVATED',
  TEAM_MEMBER_REACTIVATED = 'TEAM_MEMBER_REACTIVATED',
  TEAM_MEMBER_DELETED = 'TEAM_MEMBER_DELETED',
  ROLE_CREATED = 'ROLE_CREATED',
  ROLE_UPDATED = 'ROLE_UPDATED',
  ROLE_DELETED = 'ROLE_DELETED',
  CHECKOUT_FEE_UPDATED = 'CHECKOUT_FEE_UPDATED',
  BOOKING_COMMISSION_UPDATED = 'BOOKING_COMMISSION_UPDATED',
  REFERRAL_REWARD_UPDATED = 'REFERRAL_REWARD_UPDATED',
  REFERRAL_REWARD_EARNED = 'REFERRAL_REWARD_EARNED',
  SERVICE_REQUEST_SUBMITTED = 'SERVICE_REQUEST_SUBMITTED',
}

export enum ActivityEntityEnum {
  ORDER = 'Order',
  BOOKING = 'Booking',
  BILLBOARD = 'Billboard',
  MEDIA_PARTNER = 'MediaPartner',
  CUSTOMER = 'User',
  ADMIN = 'Admin',
  ADMIN_ROLE = 'AdminRole',
  PRICING_SETTINGS = 'PricingSettings',
  REFERRAL_REWARD = 'ReferralReward',
  SERVICE_REQUEST = 'ServiceRequest',
}

/** Each type's tab and the label shown in the Activity column. */
export const ACTIVITY_TYPES: Record<
  ActivityTypeEnum,
  { category: ActivityCategoryEnum; title: string }
> = {
  [ActivityTypeEnum.NEW_BOOKING_ORDER]: {
    category: ActivityCategoryEnum.BOOKINGS_ORDERS,
    title: 'New booking order',
  },
  [ActivityTypeEnum.BOOKING_CONFIRMED]: {
    category: ActivityCategoryEnum.BOOKINGS_ORDERS,
    title: 'Booking confirmed',
  },
  [ActivityTypeEnum.BOOKING_CANCELLED]: {
    category: ActivityCategoryEnum.BOOKINGS_ORDERS,
    title: 'Booking cancelled',
  },
  [ActivityTypeEnum.DEPLOYMENT_STATUS_CHANGED]: {
    category: ActivityCategoryEnum.BOOKINGS_ORDERS,
    title: 'Campaign deployment status changed',
  },
  [ActivityTypeEnum.PAYMENT_RECEIVED]: {
    category: ActivityCategoryEnum.PAYMENT,
    title: 'Payment received',
  },
  [ActivityTypeEnum.PAYMENT_REFUNDED]: {
    category: ActivityCategoryEnum.PAYMENT,
    title: 'Payment refunded',
  },
  [ActivityTypeEnum.BILLBOARD_ADDED]: {
    category: ActivityCategoryEnum.BOARDS,
    title: 'New billboard added',
  },
  [ActivityTypeEnum.BILLBOARD_APPROVAL_CHANGED]: {
    category: ActivityCategoryEnum.BOARDS,
    title: 'Billboard approval changed',
  },
  [ActivityTypeEnum.BILLBOARD_DELETED]: {
    category: ActivityCategoryEnum.BOARDS,
    title: 'Billboard deleted',
  },
  [ActivityTypeEnum.BILLBOARD_STATUS_CHANGED]: {
    category: ActivityCategoryEnum.BOARDS,
    title: 'Billboard status changed',
  },
  [ActivityTypeEnum.PARTNER_REGISTRATION_SUBMITTED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner registration submitted',
  },
  [ActivityTypeEnum.PARTNER_VERIFICATION_CHANGED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner registration reviewed',
  },
  [ActivityTypeEnum.PARTNER_DETAILS_UPDATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner details updated',
  },
  [ActivityTypeEnum.PARTNER_SUSPENDED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner suspended',
  },
  [ActivityTypeEnum.PARTNER_REACTIVATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner reactivated',
  },
  [ActivityTypeEnum.PARTNER_DELETED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Media partner deleted',
  },
  [ActivityTypeEnum.CUSTOMER_DETAILS_UPDATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Customer details updated',
  },
  [ActivityTypeEnum.CUSTOMER_DEACTIVATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Customer deactivated',
  },
  [ActivityTypeEnum.CUSTOMER_REACTIVATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Customer activated',
  },
  [ActivityTypeEnum.CUSTOMER_DELETED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Customer deleted',
  },
  [ActivityTypeEnum.CUSTOMER_NUDGED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Customer nudged',
  },
  [ActivityTypeEnum.TEAM_MEMBER_INVITED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Team member invited',
  },
  [ActivityTypeEnum.TEAM_MEMBER_JOINED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Team member joined',
  },
  [ActivityTypeEnum.TEAM_MEMBER_UPDATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Team member details updated',
  },
  [ActivityTypeEnum.TEAM_MEMBER_DEACTIVATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Team member deactivated',
  },
  [ActivityTypeEnum.TEAM_MEMBER_REACTIVATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Team member activated',
  },
  [ActivityTypeEnum.TEAM_MEMBER_DELETED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Team member deleted',
  },
  [ActivityTypeEnum.ROLE_CREATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Role created',
  },
  [ActivityTypeEnum.ROLE_UPDATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Role updated',
  },
  [ActivityTypeEnum.ROLE_DELETED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Role deleted',
  },
  [ActivityTypeEnum.CHECKOUT_FEE_UPDATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Checkout fee updated',
  },
  [ActivityTypeEnum.BOOKING_COMMISSION_UPDATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Booking commission updated',
  },
  [ActivityTypeEnum.REFERRAL_REWARD_UPDATED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'Referral rewards updated',
  },
  [ActivityTypeEnum.REFERRAL_REWARD_EARNED]: {
    category: ActivityCategoryEnum.PAYMENT,
    title: 'Referral reward earned',
  },
  [ActivityTypeEnum.SERVICE_REQUEST_SUBMITTED]: {
    category: ActivityCategoryEnum.OTHER,
    title: 'New service request',
  },
};
