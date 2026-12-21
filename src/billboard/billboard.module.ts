import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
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
import { FileModule } from 'src/file/file.module';
import { Booking, BookingSchema } from 'src/order/schema/booking.schema';
import { Cart, CartSchema } from 'src/order/schema/cart.schema';
import {
  BoardStatsSnapshot,
  BoardStatsSnapshotSchema,
} from './schema/board-stats-snapshot.schema';
import { BoardStatsService } from './service/board-stats.service';
import { ActivityModule } from 'src/activity/activity.module';
import {
  BoardWatch,
  BoardWatchSchema,
} from 'src/watch-board/schema/board-watch.schema';

@Module({
  // Order matters: the prefixed controllers must register before
  // BillboardController, whose GET /billboards/:id would otherwise
  // swallow paths like /billboards/admins.
  controllers: [
    AdminBillboardController,
    MediaPartnerBillboardController,
    BillboardController,
  ],
  providers: [
    BillboardService,
    FavoriteBillboardService,
    BillboardEmailTemplate,
    BoardStatsService,
  ],
  exports: [BillboardService, BoardStatsService],
  imports: [
    MongooseModule.forFeature([
      { name: Billboard.name, schema: BillboardSchema },
      { name: FavoriteBillboard.name, schema: FavoriteBillboardSchema },
      { name: BoardStatsSnapshot.name, schema: BoardStatsSnapshotSchema },
      // Read on delete: active bookings block it; carts are cleaned up.
      { name: Booking.name, schema: BookingSchema },
      { name: Cart.name, schema: CartSchema },
      // Watch Board: views are recorded here; watches go with their board.
      { name: BoardWatch.name, schema: BoardWatchSchema },
    ]),
    MediaPartnerIdModule,
    DiscountModule,
    FileModule,
    ActivityModule,
    // Review board emails the partner its decision.
    BullModule.registerQueue({ name: 'EMAIL_QUEUE' }),
  ],
})
export class BillboardModule {}
