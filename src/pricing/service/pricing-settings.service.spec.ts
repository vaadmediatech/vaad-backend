import { BadRequestException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { ActivityTypeEnum } from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { MediaPartner } from 'src/media-partner/schema/media-partner.schema';
import {
  AmountTypeEnum,
  CommissionScopeEnum,
  FeePayerEnum,
} from '../enum/pricing.enum';
import { PricingSettings } from '../schema/pricing-settings.schema';
import { PricingSettingsService } from './pricing-settings.service';

const query = (value: unknown) => ({
  select: () => query(value),
  lean: () => query(value),
  exec: () => Promise.resolve(value),
});

const adminId = '6758a1f0c2d3e4f5a6b7c8d9';
const partnerA = '6760c2a5f1d2a3b4c5d6e7f8';

function build(saved: Partial<PricingSettings> | null = null, partners = 1) {
  let doc: Record<string, any> | null = saved ? { ...saved } : null;
  const settings = {
    findOne: jest.fn(() => query(doc)),
    findOneAndUpdate: jest.fn(
      (_filter, update: { $set: Record<string, unknown> }) => {
        doc = { _id: new Types.ObjectId(), ...(doc ?? {}), ...update.$set };
        return query(doc);
      },
    ),
  };
  const mediaPartners = {
    countDocuments: jest.fn().mockResolvedValue(partners),
    find: jest.fn(() =>
      query([{ _id: new Types.ObjectId(partnerA), businessName: 'Skyline' }]),
    ),
  };
  const activity = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new PricingSettingsService(
    settings as unknown as Model<PricingSettings>,
    mediaPartners as unknown as Model<MediaPartner>,
    activity as unknown as ActivityService,
  );
  return { service, settings, mediaPartners, activity };
}

describe('PricingSettingsService: checkout fee', () => {
  it('is 10% paid by the customer until saved (what checkout charged before)', async () => {
    const { service } = build();
    expect(await service.getCheckoutFeePage()).toMatchObject({
      enabled: true,
      feeType: AmountTypeEnum.PERCENTAGE,
      feeValue: 10,
      paidBy: FeePayerEnum.CUSTOMER,
      maxFee: null,
      preview: { serviceCharge: 10_000, customerPays: 110_000 },
      updatedAt: null,
    });
  });

  it('saves only what changed, records who did it, and logs it', async () => {
    const { service, settings, activity } = build();

    const page = await service.updateCheckoutFee(
      { feeValue: 2.5, maxFee: 600 },
      adminId,
    );

    expect(page).toMatchObject({
      enabled: true,
      feeValue: 2.5,
      maxFee: 600,
      preview: { serviceCharge: 600, customerPays: 100_600 },
    });
    const set = settings.findOneAndUpdate.mock.calls[0][1].$set.checkoutFee as {
      updatedBy: unknown;
    };
    expect(String(set.updatedBy)).toBe(adminId);
    expect(activity.record.mock.calls[0][0].type).toBe(
      ActivityTypeEnum.CHECKOUT_FEE_UPDATED,
    );
  });

  it('turns off with just the toggle, keeping the rest', async () => {
    const { service } = build({
      checkoutFee: {
        enabled: true,
        feeType: AmountTypeEnum.FIXED,
        feeValue: 1_500,
        paidBy: FeePayerEnum.PLATFORM,
        maxFee: null,
      },
    });
    expect(await service.updateCheckoutFee({ enabled: false })).toMatchObject({
      enabled: false,
      feeType: AmountTypeEnum.FIXED,
      feeValue: 1_500,
      preview: { serviceCharge: 0 },
    });
  });

  it('stores a cap of 0 as no cap', async () => {
    const { service } = build();
    expect((await service.updateCheckoutFee({ maxFee: 0 })).maxFee).toBeNull();
  });

  it('refuses a percentage above 100, also when only the type changes', async () => {
    const { service, settings } = build({
      checkoutFee: {
        enabled: true,
        feeType: AmountTypeEnum.FIXED,
        feeValue: 1_500,
        paidBy: FeePayerEnum.CUSTOMER,
        maxFee: null,
      },
    });
    await expect(
      service.updateCheckoutFee({ feeType: AmountTypeEnum.PERCENTAGE }),
    ).rejects.toThrow(
      new BadRequestException('Fee value cannot be more than 100%'),
    );
    expect(settings.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('PricingSettingsService: commission', () => {
  it('is 0% on all bookings, and referral rewards off, until saved', async () => {
    const { service } = build();
    expect(await service.getCommissionPage()).toMatchObject({
      bookingCommission: {
        rate: 0,
        appliesTo: CommissionScopeEnum.ALL_BOOKINGS,
        mediaPartners: [],
        preview: { platformCommission: 0, amountAfterCommission: 100_000 },
      },
      referralReward: { enabled: false, preview: { referralReward: 0 } },
    });
  });

  it('needs media partners when it applies to selected ones', async () => {
    const { service } = build();
    await expect(
      service.updateBookingCommission({
        appliesTo: CommissionScopeEnum.SELECTED_MEDIA_PARTNERS,
      }),
    ).rejects.toThrow('Select at least one media partner');
  });

  it('refuses media partners that do not exist', async () => {
    const { service } = build(null, 0);
    await expect(
      service.updateBookingCommission({
        appliesTo: CommissionScopeEnum.SELECTED_MEDIA_PARTNERS,
        mediaPartnerIds: [partnerA],
      }),
    ).rejects.toThrow('Select valid media partners');
  });

  it('saves the selected partners and shows them by name', async () => {
    const { service } = build();
    const page = await service.updateBookingCommission(
      {
        rate: 10,
        appliesTo: CommissionScopeEnum.SELECTED_MEDIA_PARTNERS,
        mediaPartnerIds: [partnerA, partnerA],
      },
      adminId,
    );
    expect(page.bookingCommission).toMatchObject({
      rate: 10,
      mediaPartnerIds: [partnerA],
      mediaPartners: [{ mediaPartnerId: partnerA, businessName: 'Skyline' }],
      preview: { platformCommission: 10_000, amountAfterCommission: 90_000 },
    });
  });

  it('turns referral rewards on and works out the preview', async () => {
    const { service, activity } = build();
    const page = await service.updateReferralReward(
      { enabled: true, rewardValue: 5 },
      adminId,
    );
    expect(page.referralReward).toMatchObject({
      enabled: true,
      rewardValue: 5,
      preview: { referralReward: 5_000 },
    });
    expect(activity.record.mock.calls[0][0].type).toBe(
      ActivityTypeEnum.REFERRAL_REWARD_UPDATED,
    );
  });

  it('refuses a referral percentage above 100', async () => {
    const { service } = build();
    await expect(
      service.updateReferralReward({ rewardValue: 101 }),
    ).rejects.toThrow('Reward value cannot be more than 100%');
  });
});
