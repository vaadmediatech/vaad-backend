import { PRICING_LABELS } from '../enum/pricing.enum';

export const checkoutFeeExample = {
  enabled: true,
  feeType: 'PERCENTAGE',
  feeValue: 2.5,
  paidBy: 'CUSTOMER',
  maxFee: 600,
  preview: {
    exampleAmount: 100000,
    bookingSubtotal: 100000,
    serviceCharge: 600,
    customerPays: 100600,
  },
  updatedAt: '2026-12-22T10:15:00.000Z',
  updatedBy: '6758a1f0c2d3e4f5a6b7c8d9',
};

export const checkoutFeeOffExample = {
  ...checkoutFeeExample,
  enabled: false,
  preview: {
    exampleAmount: 100000,
    bookingSubtotal: 100000,
    serviceCharge: 0,
    customerPays: 100000,
  },
};

export const commissionPageExample = {
  bookingCommission: {
    commissionType: 'PERCENTAGE',
    rate: 10,
    calculatedOn: 'BOARD_BOOKING_AMOUNT',
    appliesTo: 'SELECTED_MEDIA_PARTNERS',
    mediaPartnerIds: ['6760c2a5f1d2a3b4c5d6e7f8'],
    mediaPartners: [
      {
        mediaPartnerId: '6760c2a5f1d2a3b4c5d6e7f8',
        businessName: 'Skyline Media',
        partnerCode: 'VAAD-MP-0049',
        deleted: false,
      },
    ],
    preview: {
      exampleAmount: 100000,
      commissionBase: 100000,
      platformCommission: 10000,
      amountAfterCommission: 90000,
    },
    updatedAt: '2026-12-22T10:15:00.000Z',
    updatedBy: '6758a1f0c2d3e4f5a6b7c8d9',
  },
  referralReward: {
    enabled: true,
    rewardType: 'PERCENTAGE',
    rewardValue: 5,
    calculatedOn: 'ELIGIBLE_BOOKING_AMOUNT',
    earnedOn: 'FIRST_PAID_BOOKING',
    preview: { exampleAmount: 100000, referralReward: 5000 },
    updatedAt: '2026-12-22T10:20:00.000Z',
    updatedBy: '6758a1f0c2d3e4f5a6b7c8d9',
  },
  options: PRICING_LABELS,
};

export const myReferralsExample = {
  referralCode: 'K7QX2MPA',
  referredCount: 3,
  totalEarned: 12500,
  rewards: {
    count: 1,
    page: 1,
    limit: 10,
    data: [
      {
        rewardId: '6768d1a2b3c4d5e6f7a8b9c0',
        referredCustomer: 'Ada Obi',
        orderId: '6767c0f1a2b3c4d5e6f7a8b9',
        amount: 12500,
        status: 'EARNED',
        earnedAt: '2026-12-20T14:02:11.000Z',
      },
    ],
  },
};
