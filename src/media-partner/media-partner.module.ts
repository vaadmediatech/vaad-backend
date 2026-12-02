import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BillboardModule } from 'src/billboard/billboard.module';
import { MediaPartnerController } from './controller/media-partner.controller';
import {
  MediaPartner,
  MediaPartnerSchema,
} from './schema/media-partner.schema';
import { MediaPartnerService } from './service/media-partner.service';

@Module({
  imports: [
    forwardRef(() => BillboardModule),
    MongooseModule.forFeature([
      { name: MediaPartner.name, schema: MediaPartnerSchema },
    ]),
  ],
  controllers: [MediaPartnerController],
  providers: [MediaPartnerService],
  exports: [MediaPartnerService],
})
export class MediaPartnerModule {}
