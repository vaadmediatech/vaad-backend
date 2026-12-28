import { ActivityTypeEnum } from 'src/activity/enum/activity.enum';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';

/**
 * The sidebar section each activity belongs to. An activity notifies the
 * admins of its section unless a team member caused it (they already know).
 */
export const NOTIFICATION_SECTIONS: Record<ActivityTypeEnum, AdminSectionEnum> =
  {
    [ActivityTypeEnum.NEW_BOOKING_ORDER]: AdminSectionEnum.BOOKINGS_ORDERS,
    [ActivityTypeEnum.BOOKING_CONFIRMED]: AdminSectionEnum.BOOKINGS_ORDERS,
    [ActivityTypeEnum.BOOKING_CANCELLED]: AdminSectionEnum.BOOKINGS_ORDERS,
    [ActivityTypeEnum.DEPLOYMENT_STATUS_CHANGED]:
      AdminSectionEnum.BOOKINGS_ORDERS,
    [ActivityTypeEnum.PAYMENT_RECEIVED]: AdminSectionEnum.TRANSACTIONS,
    [ActivityTypeEnum.PAYMENT_REFUNDED]: AdminSectionEnum.TRANSACTIONS,
    [ActivityTypeEnum.BILLBOARD_ADDED]: AdminSectionEnum.BOARDS,
    [ActivityTypeEnum.BILLBOARD_APPROVAL_CHANGED]: AdminSectionEnum.BOARDS,
    [ActivityTypeEnum.BILLBOARD_DELETED]: AdminSectionEnum.BOARDS,
    [ActivityTypeEnum.BILLBOARD_STATUS_CHANGED]: AdminSectionEnum.BOARDS,
    [ActivityTypeEnum.PARTNER_REGISTRATION_SUBMITTED]:
      AdminSectionEnum.MEDIA_PARTNERS,
    [ActivityTypeEnum.PARTNER_VERIFICATION_CHANGED]:
      AdminSectionEnum.MEDIA_PARTNERS,
    [ActivityTypeEnum.PARTNER_DETAILS_UPDATED]: AdminSectionEnum.MEDIA_PARTNERS,
    [ActivityTypeEnum.PARTNER_SUSPENDED]: AdminSectionEnum.MEDIA_PARTNERS,
    [ActivityTypeEnum.PARTNER_REACTIVATED]: AdminSectionEnum.MEDIA_PARTNERS,
    [ActivityTypeEnum.PARTNER_DELETED]: AdminSectionEnum.MEDIA_PARTNERS,
    [ActivityTypeEnum.CUSTOMER_DETAILS_UPDATED]: AdminSectionEnum.CUSTOMERS,
    [ActivityTypeEnum.CUSTOMER_DEACTIVATED]: AdminSectionEnum.CUSTOMERS,
    [ActivityTypeEnum.CUSTOMER_REACTIVATED]: AdminSectionEnum.CUSTOMERS,
    [ActivityTypeEnum.CUSTOMER_DELETED]: AdminSectionEnum.CUSTOMERS,
    [ActivityTypeEnum.CUSTOMER_NUDGED]: AdminSectionEnum.CUSTOMERS,
    [ActivityTypeEnum.TEAM_MEMBER_INVITED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.TEAM_MEMBER_JOINED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.TEAM_MEMBER_UPDATED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.TEAM_MEMBER_DEACTIVATED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.TEAM_MEMBER_REACTIVATED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.TEAM_MEMBER_DELETED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.ROLE_CREATED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.ROLE_UPDATED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.ROLE_DELETED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.CHECKOUT_FEE_UPDATED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.BOOKING_COMMISSION_UPDATED]: AdminSectionEnum.SETTINGS,
    [ActivityTypeEnum.REFERRAL_REWARD_UPDATED]: AdminSectionEnum.REFERRALS,
    [ActivityTypeEnum.REFERRAL_REWARD_EARNED]: AdminSectionEnum.REFERRALS,
    [ActivityTypeEnum.SERVICE_REQUEST_SUBMITTED]: AdminSectionEnum.SERVICES,
  };
