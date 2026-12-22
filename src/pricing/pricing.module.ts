import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ActivityModule } from 'src/activity/activity.module';
import {
  MediaPartner,
  MediaPartnerSchema,
} from 'src/media-partner/schema/media-partner.schema';
import { Booking, BookingSchema } from 'src/order/schema/booking.schema';
import { Order, OrderSchema } from 'src/order/schema/order.schema';
import {
  Transaction,
  TransactionSchema,
} from 'src/transaction/schema/transaction.schema';
import { User, UserSchema } from 'src/users/schema/users.schema';
import {
  CheckoutFeeSettingsController,
  CommissionSettingsController,
} from './controller/pricing-settings.controller';
import { ReferralController } from './controller/referral.controller';
import {
  PricingSettings,
  PricingSettingsSchema,
} from './schema/pricing-settings.schema';
import {
  ReferralReward,
  ReferralRewardSchema,
} from './schema/referral-reward.schema';
import { PricingSettingsService } from './service/pricing-settings.service';
import { ReferralService } from './service/referral.service';

/**
 * Checkout fee, booking commission and referral rewards: the settings,
 * and the referral codes and rewards they drive.
 */
@Module({
  controllers: [
    CheckoutFeeSettingsController,
    CommissionSettingsController,
    ReferralController,
  ],
  providers: [PricingSettingsService, ReferralService],
  exports: [PricingSettingsService, ReferralService],
  imports: [
    ActivityModule,
    MongooseModule.forFeature([
      { name: PricingSettings.name, schema: PricingSettingsSchema },
      { name: ReferralReward.name, schema: ReferralRewardSchema },
      { name: MediaPartner.name, schema: MediaPartnerSchema },
      { name: User.name, schema: UserSchema },
      { name: Order.name, schema: OrderSchema },
      { name: Booking.name, schema: BookingSchema },
      { name: Transaction.name, schema: TransactionSchema },
    ]),
  ],
})
export class PricingModule {}
