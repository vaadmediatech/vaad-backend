import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BillboardModule } from 'src/billboard/billboard.module';
import { ActivityModule } from 'src/activity/activity.module';
import {
  Billboard,
  BillboardSchema,
} from 'src/billboard/schema/billboard.schema';
import { Booking, BookingSchema } from 'src/order/schema/booking.schema';
import { Order, OrderSchema } from 'src/order/schema/order.schema';
import { AdminDashboardController } from './controller/admin-dashboard.controller';
import {
  DashboardSnapshot,
  DashboardSnapshotSchema,
} from './schema/dashboard-snapshot.schema';
import { DashboardService } from './service/dashboard.service';

@Module({
  controllers: [AdminDashboardController],
  providers: [DashboardService],
  imports: [
    BillboardModule,
    ActivityModule,
    MongooseModule.forFeature([
      { name: Booking.name, schema: BookingSchema },
      { name: Order.name, schema: OrderSchema },
      { name: DashboardSnapshot.name, schema: DashboardSnapshotSchema },
      { name: Billboard.name, schema: BillboardSchema },
    ]),
  ],
})
export class DashboardModule {}
