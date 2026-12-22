/** Percentage of a base amount, or a flat naira amount. */
export enum AmountTypeEnum {
  PERCENTAGE = 'PERCENTAGE',
  FIXED = 'FIXED',
}

/** Who pays the checkout fee. */
export enum FeePayerEnum {
  /** Added to the checkout total. */
  CUSTOMER = 'CUSTOMER',
  /** Not charged to the customer: the platform absorbs it. */
  PLATFORM = 'PLATFORM',
}

/** What the booking commission is worked out on, per booking. */
export enum CommissionBaseEnum {
  /** The board's normal price × months, before any discount. */
  BOARD_BOOKING_AMOUNT = 'BOARD_BOOKING_AMOUNT',
  /** What the booking costs after discounts (the booking's amount). */
  AMOUNT_AFTER_DISCOUNTS = 'AMOUNT_AFTER_DISCOUNTS',
}

/** Which bookings the commission is taken from. */
export enum CommissionScopeEnum {
  ALL_BOOKINGS = 'ALL_BOOKINGS',
  /** Only boards of the media partners listed. */
  SELECTED_MEDIA_PARTNERS = 'SELECTED_MEDIA_PARTNERS',
}

/** What a percentage referral reward is worked out on, per paid order. */
export enum ReferralBaseEnum {
  /** The order's bookings added up, after discounts, without fees or VAT. */
  ELIGIBLE_BOOKING_AMOUNT = 'ELIGIBLE_BOOKING_AMOUNT',
  /** The commission the platform earned on the order's bookings. */
  PLATFORM_COMMISSION = 'PLATFORM_COMMISSION',
}

/** When the referrer earns the reward. */
export enum ReferralTriggerEnum {
  /** Only the referred customer's first paid order. */
  FIRST_PAID_BOOKING = 'FIRST_PAID_BOOKING',
  /** Every paid order of the referred customer. */
  EVERY_PAID_BOOKING = 'EVERY_PAID_BOOKING',
}

export enum ReferralRewardStatusEnum {
  /** Earned and not yet paid out to the referrer. */
  EARNED = 'EARNED',
}

/** The dropdown labels on the designs. */
export const PRICING_LABELS = {
  amountType: {
    [AmountTypeEnum.PERCENTAGE]: 'Percentage',
    [AmountTypeEnum.FIXED]: 'Fixed amount',
  },
  feePayer: {
    [FeePayerEnum.CUSTOMER]: 'Customer - added to check out total',
    [FeePayerEnum.PLATFORM]: 'Platform - absorbed by the platform',
  },
  commissionBase: {
    [CommissionBaseEnum.BOARD_BOOKING_AMOUNT]: 'Board booking amount',
    [CommissionBaseEnum.AMOUNT_AFTER_DISCOUNTS]:
      'Booking amount after discounts',
  },
  commissionScope: {
    [CommissionScopeEnum.ALL_BOOKINGS]: 'All bookings',
    [CommissionScopeEnum.SELECTED_MEDIA_PARTNERS]: 'Selected media partners',
  },
  referralBase: {
    [ReferralBaseEnum.ELIGIBLE_BOOKING_AMOUNT]: 'Eligible booking amount',
    [ReferralBaseEnum.PLATFORM_COMMISSION]: 'Platform commission earned',
  },
  referralTrigger: {
    [ReferralTriggerEnum.FIRST_PAID_BOOKING]: 'First successful paid booking',
    [ReferralTriggerEnum.EVERY_PAID_BOOKING]: 'Every successful paid booking',
  },
} as const;
