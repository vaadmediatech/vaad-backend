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

@Module({
  imports: [
    forwardRef(() => BillboardModule),
    FileModule,
    ActivityModule,
    BullModule.registerQueue({ name: 'EMAIL_QUEUE' }),
    MongooseModule.forFeature([
      { name: MediaPartner.name, schema: MediaPartnerSchema },
    ]),
  ],
  // Registration first: its 'admins/registrations' must win over 'admins/:id'.
  controllers: [PartnerOnboardingController, MediaPartnerController],
  providers: [MediaPartnerService, PartnerOnboardingService],
  exports: [MediaPartnerService],
})
export class MediaPartnerModule {}
