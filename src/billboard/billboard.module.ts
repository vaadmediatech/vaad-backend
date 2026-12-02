import { Module } from '@nestjs/common';
import { BillboardService } from './service/billboard.service';
import { BillboardController } from './controller/user-billboard.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { Billboard, BillboardSchema } from './schema/billboard.schema';
import {
  FavoriteBillboard,
  FavoriteBillboardSchema,
} from './schema/favorite-billboard.schema';
import { FavoriteBillboardService } from './service/favorite-billboard.service';
import { MediaPartnerBillboardController } from './controller/partner-billboard.controller';
import { AdminBillboardController } from './controller/admin-billboard.controller';
import { BillboardEmailTemplate } from './template/billboard.template';
import { MediaPartnerIdModule } from 'src/media-partner-id/media-partner-id.module';
import { DiscountModule } from 'src/discount/discount.module';
import {
  BoardStatsSnapshot,
  BoardStatsSnapshotSchema,
} from './schema/board-stats-snapshot.schema';
import { BoardStatsService } from './service/board-stats.service';

@Module({
  controllers: [
    BillboardController,
    AdminBillboardController,
    MediaPartnerBillboardController,
  ],
  providers: [
    BillboardService,
    FavoriteBillboardService,
    BillboardEmailTemplate,
    BoardStatsService,
  ],
  exports: [BillboardService],
  imports: [
    MongooseModule.forFeature([
      { name: Billboard.name, schema: BillboardSchema },
      { name: FavoriteBillboard.name, schema: FavoriteBillboardSchema },
      { name: BoardStatsSnapshot.name, schema: BoardStatsSnapshotSchema },
    ]),
    MediaPartnerIdModule,
    DiscountModule,
  ],
})
export class BillboardModule {}
