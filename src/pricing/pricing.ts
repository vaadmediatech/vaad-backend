import {
  AmountTypeEnum,
  CommissionBaseEnum,
  CommissionScopeEnum,
  FeePayerEnum,
  ReferralBaseEnum,
  ReferralTriggerEnum,
} from './enum/pricing.enum';

/** Rounds to kobo, the smallest unit Paystack charges. */
export function roundMoney(amount: number) {
  return Math.round(amount * 100) / 100;
}

/** The example booking amount on every preview of the designs. */
export const PREVIEW_AMOUNT = 100_000;

export interface CheckoutFeeConfig {
  enabled: boolean;
  feeType: AmountTypeEnum;
  /** A percentage (0-100) or naira. */
  feeValue: number;
  paidBy: FeePayerEnum;
  /** Naira; null or 0 means no cap. Only caps percentage fees. */
  maxFee: number | null;
}

export interface BookingCommissionConfig {
  commissionType: AmountTypeEnum;
  /** A percentage (0-100), or naira per booking. */
  rate: number;
  calculatedOn: CommissionBaseEnum;
  appliesTo: CommissionScopeEnum;
  /** Media partner account ids, for SELECTED_MEDIA_PARTNERS. */
  mediaPartnerIds: string[];
}

export interface ReferralRewardConfig {
  enabled: boolean;
  rewardType: AmountTypeEnum;
  /** A percentage (0-100), or naira per reward. */
  rewardValue: number;
  calculatedOn: ReferralBaseEnum;
  earnedOn: ReferralTriggerEnum;
}

/**
 * Until an admin saves Payment & Checkout Fees, checkout keeps charging
 * what it charged before these settings existed: 10% of the subtotal.
 */
export const DEFAULT_CHECKOUT_FEE: CheckoutFeeConfig = {
  enabled: true,
  feeType: AmountTypeEnum.PERCENTAGE,
  feeValue: 10,
  paidBy: FeePayerEnum.CUSTOMER,
  maxFee: null,
};

export const DEFAULT_BOOKING_COMMISSION: BookingCommissionConfig = {
  commissionType: AmountTypeEnum.PERCENTAGE,
  rate: 0,
  calculatedOn: CommissionBaseEnum.BOARD_BOOKING_AMOUNT,
  appliesTo: CommissionScopeEnum.ALL_BOOKINGS,
  mediaPartnerIds: [],
};

export const DEFAULT_REFERRAL_REWARD: ReferralRewardConfig = {
  enabled: false,
  rewardType: AmountTypeEnum.PERCENTAGE,
  rewardValue: 0,
  calculatedOn: ReferralBaseEnum.ELIGIBLE_BOOKING_AMOUNT,
  earnedOn: ReferralTriggerEnum.FIRST_PAID_BOOKING,
};

/** A percentage of base, or the flat amount. Never negative. */
function amountOf(type: AmountTypeEnum, value: number, base: number) {
  const raw = type === AmountTypeEnum.PERCENTAGE ? (base * value) / 100 : value;
  return roundMoney(Math.max(0, raw));
}

/**
 * The checkout fee on a subtotal (the Max Fee Cap note):
 * - disabled: no fee;
 * - percentage: that share of the subtotal, but never more than maxFee
 *   when one is set;
 * - fixed: the amount.
 * customerPays is what is added to the checkout total: the whole fee when
 * the customer pays it, nothing when the platform absorbs it.
 */
export function checkoutFeeOf(subtotal: number, config: CheckoutFeeConfig) {
  if (!config.enabled) {
    return { fee: 0, customerPays: 0, paidBy: config.paidBy };
  }
  let fee = amountOf(config.feeType, config.feeValue, subtotal);
  if (
    config.feeType === AmountTypeEnum.PERCENTAGE &&
    config.maxFee != null &&
    config.maxFee > 0
  ) {
    fee = Math.min(fee, roundMoney(config.maxFee));
  }
  return {
    fee,
    customerPays: config.paidBy === FeePayerEnum.CUSTOMER ? fee : 0,
    paidBy: config.paidBy,
  };
}

/** One booking, as the commission needs it. */
export interface CommissionInput {
  /** The board's normal price per month, before discounts. */
  listPricePerMonth: number;
  durationInMonths: number;
  /** What the booking costs after discounts. */
  amount: number;
  /** The board's media partner account id, if known. */
  mediaPartnerId?: string | null;
}

/**
 * The platform's commission on one booking. commissionBase depends on
 * calculatedOn; commission never exceeds the base, nor what the booking
 * costs. partnerEarning is what the media partner keeps of the booking:
 * its amount minus the commission. Bookings outside the selected partners
 * carry no commission.
 */
export function bookingCommissionOf(
  booking: CommissionInput,
  config: BookingCommissionConfig,
) {
  const commissionBase = roundMoney(
    config.calculatedOn === CommissionBaseEnum.BOARD_BOOKING_AMOUNT
      ? booking.listPricePerMonth * booking.durationInMonths
      : booking.amount,
  );
  const applies =
    config.appliesTo === CommissionScopeEnum.ALL_BOOKINGS ||
    (!!booking.mediaPartnerId &&
      config.mediaPartnerIds.includes(String(booking.mediaPartnerId)));

  const commission = applies
    ? Math.min(
        amountOf(config.commissionType, config.rate, commissionBase),
        commissionBase,
        booking.amount,
      )
    : 0;

  return {
    commissionBase,
    commission: roundMoney(commission),
    partnerEarning: roundMoney(booking.amount - commission),
  };
}

/**
 * The referrer's reward on one paid order: a percentage of the eligible
 * booking amount or of the platform's commission, or a flat amount.
 */
export function referralRewardOf(
  order: { eligibleAmount: number; platformCommission: number },
  config: ReferralRewardConfig,
) {
  const base = roundMoney(
    config.calculatedOn === ReferralBaseEnum.PLATFORM_COMMISSION
      ? order.platformCommission
      : order.eligibleAmount,
  );
  return {
    base,
    amount: amountOf(config.rewardType, config.rewardValue, base),
  };
}

/** Checkout Preview on the Payment & Checkout Fees page. */
export function checkoutFeePreview(config: CheckoutFeeConfig) {
  const { fee, customerPays } = checkoutFeeOf(PREVIEW_AMOUNT, config);
  return {
    exampleAmount: PREVIEW_AMOUNT,
    bookingSubtotal: PREVIEW_AMOUNT,
    serviceCharge: fee,
    customerPays: roundMoney(PREVIEW_AMOUNT + customerPays),
  };
}

/** Commission preview on the Commission Configuration page. */
export function bookingCommissionPreview(config: BookingCommissionConfig) {
  const { commissionBase, commission } = bookingCommissionOf(
    {
      listPricePerMonth: PREVIEW_AMOUNT,
      durationInMonths: 1,
      amount: PREVIEW_AMOUNT,
    },
    // The preview shows the rate, whichever partners it applies to.
    { ...config, appliesTo: CommissionScopeEnum.ALL_BOOKINGS },
  );
  return {
    exampleAmount: PREVIEW_AMOUNT,
    commissionBase,
    platformCommission: commission,
    amountAfterCommission: roundMoney(commissionBase - commission),
  };
}

/** Reward preview on the Commission Configuration page. */
export function referralRewardPreview(
  config: ReferralRewardConfig,
  commission: BookingCommissionConfig,
) {
  const { platformCommission } = bookingCommissionPreview(commission);
  const { amount } = referralRewardOf(
    { eligibleAmount: PREVIEW_AMOUNT, platformCommission },
    config,
  );
  return { exampleAmount: PREVIEW_AMOUNT, referralReward: amount };
}
