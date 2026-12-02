import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaPartnerModule } from '../media-partner/media-partner.module';

import {
  MediaPartnerId,
  MediaPartnerIdSchema,
} from './schema/media-partner-id.schema';
import { MediaPartnerIdController } from './controller/media-partner-id.controller';
import { MediaPartnerIdService } from './service/media-partner-id.service';

@Module({
  imports: [
    MediaPartnerModule,
    MongooseModule.forFeature([
      { name: MediaPartnerId.name, schema: MediaPartnerIdSchema },
    ]),
  ],
  controllers: [MediaPartnerIdController],
  providers: [MediaPartnerIdService],
  exports: [MediaPartnerIdService],
})
export class MediaPartnerIdModule {}
