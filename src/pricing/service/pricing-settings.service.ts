import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { MediaPartner } from 'src/media-partner/schema/media-partner.schema';
import {
  UpdateBookingCommissionDto,
  UpdateCheckoutFeeDto,
  UpdateReferralRewardDto,
} from '../dto/pricing.dto';
import {
  AmountTypeEnum,
  CommissionScopeEnum,
  PRICING_LABELS,
} from '../enum/pricing.enum';
import {
  BookingCommissionConfig,
  bookingCommissionPreview,
  CheckoutFeeConfig,
  checkoutFeePreview,
  DEFAULT_BOOKING_COMMISSION,
  DEFAULT_CHECKOUT_FEE,
  DEFAULT_REFERRAL_REWARD,
  ReferralRewardConfig,
  referralRewardPreview,
} from '../pricing';
import { PricingSettings } from '../schema/pricing-settings.schema';

const KEY = 'default';

type Saved = {
  updatedAt?: Date | null;
  updatedBy?: Types.ObjectId | null;
};

const meta = (saved?: Saved | null) => ({
  updatedAt: saved?.updatedAt ?? null,
  updatedBy: saved?.updatedBy ?? null,
});

/** A percentage can't go above 100. */
function assertPercentage(type: AmountTypeEnum, value: number, field: string) {
  if (type === AmountTypeEnum.PERCENTAGE && value > 100) {
    throw new BadRequestException(`${field} cannot be more than 100%`);
  }
}

/**
 * Payment & Checkout Fees and Commission Configuration. Checkout and
 * payments read the current values from here; the admin pages change
 * them. Each card saves on its own.
 */
@Injectable()
export class PricingSettingsService {
  constructor(
    @InjectModel(PricingSettings.name)
    private readonly settings: Model<PricingSettings>,
    @InjectModel(MediaPartner.name)
    private readonly partners: Model<MediaPartner>,
    private readonly activityService: ActivityService,
  ) {}

  private async load() {
    return this.settings.findOne({ key: KEY }).lean().exec();
  }

  // ---- What checkout and payments use ----

  async checkoutFee(): Promise<CheckoutFeeConfig> {
    const saved = (await this.load())?.checkoutFee;
    if (!saved) return { ...DEFAULT_CHECKOUT_FEE };
    return {
      enabled: saved.enabled,
      feeType: saved.feeType,
      feeValue: saved.feeValue,
      paidBy: saved.paidBy,
      maxFee: saved.maxFee ?? null,
    };
  }

  async bookingCommission(): Promise<BookingCommissionConfig> {
    return this.commissionFrom(await this.load());
  }

  async referralReward(): Promise<ReferralRewardConfig> {
    return this.referralFrom(await this.load());
  }

  private commissionFrom(
    doc: Pick<PricingSettings, 'bookingCommission'> | null,
  ): BookingCommissionConfig {
    const saved = doc?.bookingCommission;
    if (!saved) return { ...DEFAULT_BOOKING_COMMISSION, mediaPartnerIds: [] };
    return {
      commissionType: saved.commissionType,
      rate: saved.rate,
      calculatedOn: saved.calculatedOn,
      appliesTo: saved.appliesTo,
      mediaPartnerIds: (saved.mediaPartnerIds ?? []).map(String),
    };
  }

  private referralFrom(
    doc: Pick<PricingSettings, 'referralReward'> | null,
  ): ReferralRewardConfig {
    const saved = doc?.referralReward;
    if (!saved) return { ...DEFAULT_REFERRAL_REWARD };
    return {
      enabled: saved.enabled,
      rewardType: saved.rewardType,
      rewardValue: saved.rewardValue,
      calculatedOn: saved.calculatedOn,
      earnedOn: saved.earnedOn,
    };
  }

  // ---- Payment & Checkout Fees page ----

  async getCheckoutFeePage() {
    const doc = await this.load();
    const config = await this.checkoutFee();
    return {
      ...config,
      preview: checkoutFeePreview(config),
      ...meta(doc?.checkoutFee),
    };
  }

  async updateCheckoutFee(dto: UpdateCheckoutFeeDto, adminId?: string) {
    const current = await this.checkoutFee();
    const next: CheckoutFeeConfig = {
      enabled: dto.enabled ?? current.enabled,
      feeType: dto.feeType ?? current.feeType,
      feeValue: dto.feeValue ?? current.feeValue,
      paidBy: dto.paidBy ?? current.paidBy,
      maxFee:
        dto.maxFee === undefined
          ? current.maxFee
          : dto.maxFee === 0
            ? null
            : dto.maxFee,
    };
    assertPercentage(next.feeType, next.feeValue, 'Fee value');

    const id = await this.save('checkoutFee', next, adminId);
    await this.record(
      id,
      ActivityTypeEnum.CHECKOUT_FEE_UPDATED,
      next.enabled
        ? `${this.describe(next.feeType, next.feeValue)}, paid by ${next.paidBy.toLowerCase()}`
        : 'Checkout fee turned off',
    );
    return this.getCheckoutFeePage();
  }

  // ---- Commission Configuration page ----

  async getCommissionPage() {
    const doc = await this.load();
    const commission = this.commissionFrom(doc);
    const referral = this.referralFrom(doc);
    return {
      bookingCommission: {
        ...commission,
        mediaPartners: await this.partnerSummaries(commission.mediaPartnerIds),
        preview: bookingCommissionPreview(commission),
        ...meta(doc?.bookingCommission),
      },
      referralReward: {
        ...referral,
        preview: referralRewardPreview(referral, commission),
        ...meta(doc?.referralReward),
      },
      options: PRICING_LABELS,
    };
  }

  async updateBookingCommission(
    dto: UpdateBookingCommissionDto,
    adminId?: string,
  ) {
    const current = await this.bookingCommission();
    const next: BookingCommissionConfig = {
      commissionType: dto.commissionType ?? current.commissionType,
      rate: dto.rate ?? current.rate,
      calculatedOn: dto.calculatedOn ?? current.calculatedOn,
      appliesTo: dto.appliesTo ?? current.appliesTo,
      mediaPartnerIds: [
        ...new Set(dto.mediaPartnerIds ?? current.mediaPartnerIds),
      ],
    };
    assertPercentage(next.commissionType, next.rate, 'Commission rate');

    if (next.appliesTo === CommissionScopeEnum.SELECTED_MEDIA_PARTNERS) {
      if (!next.mediaPartnerIds.length) {
        throw new BadRequestException('Select at least one media partner');
      }
      const found = await this.partners.countDocuments({
        _id: { $in: next.mediaPartnerIds.map((id) => new Types.ObjectId(id)) },
        deletedAt: null,
      });
      if (found !== next.mediaPartnerIds.length) {
        throw new BadRequestException('Select valid media partners');
      }
    }

    const id = await this.save(
      'bookingCommission',
      {
        ...next,
        mediaPartnerIds: next.mediaPartnerIds.map(
          (id) => new Types.ObjectId(id),
        ),
      },
      adminId,
    );
    await this.record(
      id,
      ActivityTypeEnum.BOOKING_COMMISSION_UPDATED,
      `${this.describe(next.commissionType, next.rate)} on ${PRICING_LABELS.commissionBase[next.calculatedOn].toLowerCase()}, ${PRICING_LABELS.commissionScope[next.appliesTo].toLowerCase()}`,
    );
    return this.getCommissionPage();
  }

  async updateReferralReward(dto: UpdateReferralRewardDto, adminId?: string) {
    const current = await this.referralReward();
    const next: ReferralRewardConfig = {
      enabled: dto.enabled ?? current.enabled,
      rewardType: dto.rewardType ?? current.rewardType,
      rewardValue: dto.rewardValue ?? current.rewardValue,
      calculatedOn: dto.calculatedOn ?? current.calculatedOn,
      earnedOn: dto.earnedOn ?? current.earnedOn,
    };
    assertPercentage(next.rewardType, next.rewardValue, 'Reward value');

    const id = await this.save('referralReward', next, adminId);
    await this.record(
      id,
      ActivityTypeEnum.REFERRAL_REWARD_UPDATED,
      next.enabled
        ? `${this.describe(next.rewardType, next.rewardValue)}, ${PRICING_LABELS.referralTrigger[next.earnedOn].toLowerCase()}`
        : 'Referral rewards turned off',
    );
    return this.getCommissionPage();
  }

  // ---- Helpers ----

  private async save(
    part: 'checkoutFee' | 'bookingCommission' | 'referralReward',
    value: object,
    adminId?: string,
  ): Promise<Types.ObjectId> {
    const doc = await this.settings
      .findOneAndUpdate(
        { key: KEY },
        {
          $set: {
            [part]: {
              ...value,
              updatedAt: new Date(),
              ...(adminId && Types.ObjectId.isValid(adminId)
                ? { updatedBy: new Types.ObjectId(adminId) }
                : {}),
            },
          },
          $setOnInsert: { key: KEY },
        },
        { upsert: true, runValidators: true, returnDocument: 'after' },
      )
      .select('_id')
      .lean()
      .exec();
    return doc._id;
  }

  private async partnerSummaries(ids: string[]) {
    if (!ids.length) return [];
    const partners = await this.partners
      .find({ _id: { $in: ids.map((id) => new Types.ObjectId(id)) } })
      .select('businessName fullName partnerId deletedAt')
      .lean()
      .exec();
    const byId = new Map(partners.map((p) => [String(p._id), p]));
    return ids.map((id) => {
      const partner = byId.get(id);
      return {
        mediaPartnerId: id,
        businessName: partner?.businessName ?? partner?.fullName ?? null,
        partnerCode: partner?.partnerId ?? null,
        /** Deleted since it was picked: it no longer gets bookings. */
        deleted: !partner || !!partner.deletedAt,
      };
    });
  }

  private describe(type: AmountTypeEnum, value: number) {
    return type === AmountTypeEnum.PERCENTAGE
      ? `${value}%`
      : `₦${value.toLocaleString('en-NG')}`;
  }

  /** The Activity History, and the team member's Activity Log. */
  private async record(
    settingsId: Types.ObjectId,
    type: ActivityTypeEnum,
    description: string,
  ) {
    await this.activityService.record({
      type,
      description,
      entityType: ActivityEntityEnum.PRICING_SETTINGS,
      entityId: settingsId,
    });
  }
}
