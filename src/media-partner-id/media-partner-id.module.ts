import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MediaPartnerModule } from '../media-partner/media-partner.module';
import {
  Billboard,
  BillboardSchema,
} from '../billboard/schema/billboard.schema';

import {
  MediaPartnerId,
  MediaPartnerIdSchema,
} from './schema/media-partner-id.schema';
import { MediaPartnerIdController } from './controller/media-partner-id.controller';
import { MediaPartnerIdService } from './service/media-partner-id.service';

@Module({
  imports: [
    // MediaPartner -> Billboard -> MediaPartnerId -> MediaPartner is a cycle.
    forwardRef(() => MediaPartnerModule),
    MongooseModule.forFeature([
      { name: MediaPartnerId.name, schema: MediaPartnerIdSchema },
      // Renamed codes are written to boards; boards block deleting a code.
      { name: Billboard.name, schema: BillboardSchema },
    ]),
  ],
  controllers: [MediaPartnerIdController],
  providers: [MediaPartnerIdService],
  exports: [MediaPartnerIdService],
})
export class MediaPartnerIdModule {}
