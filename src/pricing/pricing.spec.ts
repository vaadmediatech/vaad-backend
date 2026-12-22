import {
  AmountTypeEnum,
  CommissionBaseEnum,
  CommissionScopeEnum,
  FeePayerEnum,
  ReferralBaseEnum,
  ReferralTriggerEnum,
} from './enum/pricing.enum';
import {
  BookingCommissionConfig,
  bookingCommissionOf,
  bookingCommissionPreview,
  CheckoutFeeConfig,
  checkoutFeeOf,
  checkoutFeePreview,
  ReferralRewardConfig,
  referralRewardOf,
  referralRewardPreview,
} from './pricing';

const fee: CheckoutFeeConfig = {
  enabled: true,
  feeType: AmountTypeEnum.PERCENTAGE,
  feeValue: 2.5,
  paidBy: FeePayerEnum.CUSTOMER,
  maxFee: null,
};

describe('checkoutFeeOf (the Max Fee Cap note)', () => {
  it('takes the percentage of the subtotal when there is no cap', () => {
    expect(checkoutFeeOf(100_000, fee)).toEqual({
      fee: 2_500,
      customerPays: 2_500,
      paidBy: FeePayerEnum.CUSTOMER,
    });
  });

  it('charges only the cap when the percentage goes above it', () => {
    expect(checkoutFeeOf(100_000, { ...fee, maxFee: 600 }).fee).toBe(600);
  });

  it('charges the percentage when it is below the cap', () => {
    expect(checkoutFeeOf(10_000, { ...fee, maxFee: 600 }).fee).toBe(250);
  });

  it('treats a cap of 0 as no cap', () => {
    expect(checkoutFeeOf(100_000, { ...fee, maxFee: 0 }).fee).toBe(2_500);
  });

  it('charges a fixed amount whatever the cap', () => {
    expect(
      checkoutFeeOf(100_000, {
        ...fee,
        feeType: AmountTypeEnum.FIXED,
        feeValue: 1_500,
        maxFee: 600,
      }).fee,
    ).toBe(1_500);
  });

  it('charges nothing when the checkout fee is off', () => {
    expect(checkoutFeeOf(100_000, { ...fee, enabled: false })).toMatchObject({
      fee: 0,
      customerPays: 0,
    });
  });

  it('does not add a fee the platform absorbs to what the customer pays', () => {
    expect(
      checkoutFeeOf(100_000, { ...fee, paidBy: FeePayerEnum.PLATFORM }),
    ).toMatchObject({ fee: 2_500, customerPays: 0 });
  });

  it('matches the Checkout Preview designs', () => {
    expect(checkoutFeePreview(fee)).toEqual({
      exampleAmount: 100_000,
      bookingSubtotal: 100_000,
      serviceCharge: 2_500,
      customerPays: 102_500,
    });
    expect(checkoutFeePreview({ ...fee, maxFee: 600 }).serviceCharge).toBe(600);
  });
});

const commission: BookingCommissionConfig = {
  commissionType: AmountTypeEnum.PERCENTAGE,
  rate: 10,
  calculatedOn: CommissionBaseEnum.BOARD_BOOKING_AMOUNT,
  appliesTo: CommissionScopeEnum.ALL_BOOKINGS,
  mediaPartnerIds: [],
};
// ₦150,000 a month for 2 months, discounted to ₦120,000 a month.
const discounted = {
  listPricePerMonth: 150_000,
  durationInMonths: 2,
  amount: 240_000,
  mediaPartnerId: 'partner-a',
};

describe('bookingCommissionOf', () => {
  it('works on the normal price × months for the board booking amount', () => {
    expect(bookingCommissionOf(discounted, commission)).toEqual({
      commissionBase: 300_000,
      commission: 30_000,
      partnerEarning: 210_000,
    });
  });

  it('works on what the booking costs after discounts', () => {
    expect(
      bookingCommissionOf(discounted, {
        ...commission,
        calculatedOn: CommissionBaseEnum.AMOUNT_AFTER_DISCOUNTS,
      }),
    ).toEqual({
      commissionBase: 240_000,
      commission: 24_000,
      partnerEarning: 216_000,
    });
  });

  it('takes a fixed amount per booking, never more than the booking', () => {
    const fixed = { ...commission, commissionType: AmountTypeEnum.FIXED };
    expect(
      bookingCommissionOf(discounted, { ...fixed, rate: 5_000 }).commission,
    ).toBe(5_000);
    expect(
      bookingCommissionOf(discounted, { ...fixed, rate: 900_000 }),
    ).toMatchObject({ commission: 240_000, partnerEarning: 0 });
  });

  it('takes it only from the selected media partners', () => {
    const selected = {
      ...commission,
      appliesTo: CommissionScopeEnum.SELECTED_MEDIA_PARTNERS,
      mediaPartnerIds: ['partner-a'],
    };
    expect(bookingCommissionOf(discounted, selected).commission).toBe(30_000);
    expect(
      bookingCommissionOf(
        { ...discounted, mediaPartnerId: 'partner-b' },
        selected,
      ),
    ).toMatchObject({ commission: 0, partnerEarning: 240_000 });
    expect(
      bookingCommissionOf({ ...discounted, mediaPartnerId: null }, selected)
        .commission,
    ).toBe(0);
  });

  it('matches the Commission preview', () => {
    expect(bookingCommissionPreview(commission)).toEqual({
      exampleAmount: 100_000,
      commissionBase: 100_000,
      platformCommission: 10_000,
      amountAfterCommission: 90_000,
    });
  });
});

const referral: ReferralRewardConfig = {
  enabled: true,
  rewardType: AmountTypeEnum.PERCENTAGE,
  rewardValue: 5,
  calculatedOn: ReferralBaseEnum.ELIGIBLE_BOOKING_AMOUNT,
  earnedOn: ReferralTriggerEnum.FIRST_PAID_BOOKING,
};

describe('referralRewardOf', () => {
  const order = { eligibleAmount: 100_000, platformCommission: 10_000 };

  it('takes the percentage of the eligible booking amount', () => {
    expect(referralRewardOf(order, referral)).toEqual({
      base: 100_000,
      amount: 5_000,
    });
  });

  it('takes the percentage of the platform commission', () => {
    expect(
      referralRewardOf(order, {
        ...referral,
        rewardValue: 20,
        calculatedOn: ReferralBaseEnum.PLATFORM_COMMISSION,
      }),
    ).toEqual({ base: 10_000, amount: 2_000 });
  });

  it('gives a fixed amount', () => {
    expect(
      referralRewardOf(order, {
        ...referral,
        rewardType: AmountTypeEnum.FIXED,
        rewardValue: 3_000,
      }).amount,
    ).toBe(3_000);
  });

  it('matches the Reward preview (5% of ₦100,000)', () => {
    expect(referralRewardPreview(referral, commission)).toEqual({
      exampleAmount: 100_000,
      referralReward: 5_000,
    });
  });
});
