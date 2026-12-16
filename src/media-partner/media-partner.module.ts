import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BillboardModule } from 'src/billboard/billboard.module';
import { MediaPartnerController } from './controller/media-partner.controller';
import {
  MediaPartner,
  MediaPartnerSchema,
} from './schema/media-partner.schema';
import { MediaPartnerService } from './service/media-partner.service';

import { BullModule } from '@nestjs/bullmq';
import { ActivityModule } from 'src/activity/activity.module';
import { FileModule } from 'src/file/file.module';
import { PartnerOnboardingController } from './controller/partner-onboarding.controller';
import { PartnerOnboardingService } from './service/partner-onboarding.service';
import { PartnerAdminController } from './controller/partner-admin.controller';
import { PartnerAdminService } from './service/partner-admin.service';
import { PartnerCodeService } from './service/partner-code.service';
import {
  MediaPartnerId,
  MediaPartnerIdSchema,
} from 'src/media-partner-id/schema/media-partner-id.schema';
import {
  Billboard,
  BillboardSchema,
} from 'src/billboard/schema/billboard.schema';
import { Booking, BookingSchema } from 'src/order/schema/booking.schema';

@Module({
  imports: [
    forwardRef(() => BillboardModule),
    FileModule,
    ActivityModule,
    BullModule.registerQueue({ name: 'EMAIL_QUEUE' }),
    MongooseModule.forFeature([
      { name: MediaPartner.name, schema: MediaPartnerSchema },
      // Partner IDs (made on approval), their boards, and open bookings.
      { name: MediaPartnerId.name, schema: MediaPartnerIdSchema },
      { name: Billboard.name, schema: BillboardSchema },
      { name: Booking.name, schema: BookingSchema },
    ]),
  ],
  // Before MediaPartnerController: 'admins/stats', 'admins/export',
  // 'admins/reasons' and 'admins/registrations' must win over 'admins/:id'.
  controllers: [
    PartnerAdminController,
    PartnerOnboardingController,
    MediaPartnerController,
  ],
  providers: [
    MediaPartnerService,
    PartnerOnboardingService,
    PartnerCodeService,
    PartnerAdminService,
  ],
  exports: [MediaPartnerService],
})
export class MediaPartnerModule {}
