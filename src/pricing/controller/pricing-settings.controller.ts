import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAdminAuth,
  ApiBadRequest,
  ApiForbidden,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  checkoutFeeExample,
  checkoutFeeOffExample,
  commissionPageExample,
} from '../docs/pricing.examples';
import {
  UpdateBookingCommissionDto,
  UpdateCheckoutFeeDto,
  UpdateReferralRewardDto,
} from '../dto/pricing.dto';
import { PricingSettingsService } from '../service/pricing-settings.service';

const strictBody = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

const ACCESS_NOTE =
  "Needs Settings access on the team member's role (VIEW to read, MANAGE to change); Super Admins always have it.";
const READ_403 = [
  'Admin access required: signed in, but not as an admin',
  "Your role does not give access to Settings: the team member's role has no Settings access",
];
const WRITE_403 = [
  ...READ_403,
  'Your role can only view Settings: the role has Settings VIEW, and this changes something',
];

function requireAdmin(token: TokenDto) {
  if (token?.data?.role !== RolesEnum.ADMIN) {
    throw new ForbiddenException('Admin access required');
  }
}

@ApiTags('Settings: Payment & Checkout Fees')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.SETTINGS)
@Controller('settings/checkout-fee')
export class CheckoutFeeSettingsController {
  constructor(private readonly pricing: PricingSettingsService) {}

  @Get()
  @ApiOperation({
    summary: 'Payment & Checkout Fees page',
    description: `The saved fee, and preview (Checkout Preview on ₦100,000). enabled false: show only the toggle. Until saved the first time it is 10% paid by the customer, which is what checkout charged before. updatedAt and updatedBy are null until then. ${ACCESS_NOTE}`,
  })
  @ApiOkExamples('The checkout fee', {
    on: { summary: 'On: 2.5%, capped at ₦600', value: checkoutFeeExample },
    off: { summary: 'Off', value: checkoutFeeOffExample },
  })
  @ApiForbidden(...READ_403)
  get(@Token() token: TokenDto) {
    requireAdmin(token);
    return this.pricing.getCheckoutFeePage();
  }

  @Patch()
  @ApiOperation({
    summary: 'Save changes, and the Enable checkout fee toggle',
    description: `Send only what changed (the toggle sends just { enabled }). Applies to bookings made from now on; orders already placed keep their fee. How it is charged: PERCENTAGE takes feeValue % of the booking subtotal, never more than maxFee when maxFee is set (null or 0: no cap); FIXED charges feeValue naira (maxFee is not used). paidBy CUSTOMER adds the fee to what the customer pays; PLATFORM charges the customer nothing for it (the order keeps it as absorbedServiceFee). Off: no fee. VAT (7.5% of the subtotal) is charged as before. Returns the page. Unknown fields are rejected. ${ACCESS_NOTE}`,
  })
  @ApiOk('The checkout fee', checkoutFeeExample)
  @ApiBadRequest(
    'Fee value cannot be more than 100%',
    'Fee value cannot be negative',
    'Select a fee type',
    'Select who pays the fee',
    'property amount should not exist',
  )
  @ApiForbidden(...WRITE_403)
  @ApiBody({
    type: UpdateCheckoutFeeDto,
    examples: {
      percentage: {
        summary: '2.5%, at most ₦600, customer pays',
        value: {
          enabled: true,
          feeType: 'PERCENTAGE',
          feeValue: 2.5,
          paidBy: 'CUSTOMER',
          maxFee: 600,
        },
      },
      fixed: {
        summary: '₦1,500, absorbed by the platform',
        value: { feeType: 'FIXED', feeValue: 1500, paidBy: 'PLATFORM' },
      },
      off: { summary: 'Toggle off', value: { enabled: false } },
      noCap: { summary: 'Remove the cap', value: { maxFee: null } },
    },
  })
  update(
    @Token() token: TokenDto,
    @Body(strictBody) dto: UpdateCheckoutFeeDto,
  ) {
    requireAdmin(token);
    return this.pricing.updateCheckoutFee(dto, token.identifier);
  }
}

@ApiTags('Settings: Commission Configuration')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.SETTINGS)
@Controller('settings/commission')
export class CommissionSettingsController {
  constructor(private readonly pricing: PricingSettingsService) {}

  @Get()
  @ApiOperation({
    summary: 'Commission Configuration page (both cards)',
    description: `bookingCommission (Booking Commission card, with mediaPartners for the picked partners) and referralReward (Referral Commission card); each has its preview on ₦100,000. options holds the dropdown labels for each value. Until saved: 0% commission on all bookings, and referral rewards off. ${ACCESS_NOTE}`,
  })
  @ApiOk('Both cards', commissionPageExample)
  @ApiForbidden(...READ_403)
  get(@Token() token: TokenDto) {
    requireAdmin(token);
    return this.pricing.getCommissionPage();
  }

  @Patch('booking')
  @ApiOperation({
    summary: 'Booking Commission > Save changes',
    description: `Send only what changed. The commission is the platform's share of each booking, worked out when the booking is placed and kept on it (later changes don't alter it): PERCENTAGE takes rate % of the base, FIXED takes rate naira per booking; never more than the base or the booking's amount. calculatedOn BOARD_BOOKING_AMOUNT uses the board's normal price × months, AMOUNT_AFTER_DISCOUNTS what the booking costs after discounts. appliesTo SELECTED_MEDIA_PARTNERS takes it only from boards of mediaPartnerIds (needed then, replaces the list); other bookings carry none. The commission does not change what the customer pays. Returns the page. ${ACCESS_NOTE}`,
  })
  @ApiOk('Both cards', commissionPageExample)
  @ApiBadRequest(
    'Commission rate cannot be more than 100%',
    'Select at least one media partner',
    'Select valid media partners',
  )
  @ApiForbidden(...WRITE_403)
  @ApiBody({
    type: UpdateBookingCommissionDto,
    examples: {
      all: {
        summary: '10% of the board booking amount, all bookings',
        value: {
          commissionType: 'PERCENTAGE',
          rate: 10,
          calculatedOn: 'BOARD_BOOKING_AMOUNT',
          appliesTo: 'ALL_BOOKINGS',
        },
      },
      selected: {
        summary: '₦5,000 per booking, selected partners',
        value: {
          commissionType: 'FIXED',
          rate: 5000,
          calculatedOn: 'AMOUNT_AFTER_DISCOUNTS',
          appliesTo: 'SELECTED_MEDIA_PARTNERS',
          mediaPartnerIds: ['6760c2a5f1d2a3b4c5d6e7f8'],
        },
      },
    },
  })
  updateBooking(
    @Token() token: TokenDto,
    @Body(strictBody) dto: UpdateBookingCommissionDto,
  ) {
    requireAdmin(token);
    return this.pricing.updateBookingCommission(dto, token.identifier);
  }

  @Patch('referral')
  @ApiOperation({
    summary: 'Referral Commission > Save changes, and its toggle',
    description: `Send only what changed (the toggle sends just { enabled }). When a customer who signed up with someone's referral code pays for an order, that referrer earns: PERCENTAGE: rewardValue % of the base (calculatedOn ELIGIBLE_BOOKING_AMOUNT: the order's bookings after discounts, without fees or VAT; PLATFORM_COMMISSION: the booking commission on that order); FIXED: rewardValue naira. earnedOn FIRST_PAID_BOOKING rewards only the customer's first paid order; EVERY_PAID_BOOKING every paid order. Off: no rewards. Returns the page. ${ACCESS_NOTE}`,
  })
  @ApiOk('Both cards', commissionPageExample)
  @ApiBadRequest(
    'Reward value cannot be more than 100%',
    'Select when the reward is earned',
  )
  @ApiForbidden(...WRITE_403)
  @ApiBody({
    type: UpdateReferralRewardDto,
    examples: {
      percentage: {
        summary: '5% of the first paid booking',
        value: {
          enabled: true,
          rewardType: 'PERCENTAGE',
          rewardValue: 5,
          calculatedOn: 'ELIGIBLE_BOOKING_AMOUNT',
          earnedOn: 'FIRST_PAID_BOOKING',
        },
      },
      commission: {
        summary: '20% of the platform commission, every paid booking',
        value: {
          enabled: true,
          rewardType: 'PERCENTAGE',
          rewardValue: 20,
          calculatedOn: 'PLATFORM_COMMISSION',
          earnedOn: 'EVERY_PAID_BOOKING',
        },
      },
      off: { summary: 'Toggle off', value: { enabled: false } },
    },
  })
  updateReferral(
    @Token() token: TokenDto,
    @Body(strictBody) dto: UpdateReferralRewardDto,
  ) {
    requireAdmin(token);
    return this.pricing.updateReferralReward(dto, token.identifier);
  }
}
