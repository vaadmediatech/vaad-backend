import { Module } from '@nestjs/common';
import { OrderService } from './service/order.service';
import { OrderController } from './controller/order.controller';
import { AdminOrderController } from './controller/admin-order.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { Order, OrderSchema } from './schema/order.schema';
// import { Payment, PaymentSchema } from './schema/payment.schema';
import { PaymentService } from './service/payment.service';
import { BillboardModule } from 'src/billboard/billboard.module';
import { CartController } from './controller/cart.controller';
import { Cart, CartSchema } from './schema/cart.schema';
import { CartService } from './service/cart.service';
import { Booking, BookingSchema } from './schema/booking.schema';
import { ActivityModule } from 'src/activity/activity.module';
import { FileModule } from 'src/file/file.module';
import { TransactionModule } from 'src/transaction/transaction.module';
import { AdminBookingService } from './service/admin-booking.service';
import { CampaignReportService } from './service/campaign-report.service';
import {
  CampaignImage,
  CampaignImageSchema,
} from './schema/campaign-image.schema';

@Module({
  controllers: [AdminOrderController, OrderController, CartController],
  providers: [
    OrderService,
    PaymentService,
    CartService,
    AdminBookingService,
    CampaignReportService,
  ],
  imports: [
    BillboardModule,
    ActivityModule,
    FileModule,
    TransactionModule,
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      // { name: Payment.name, schema: PaymentSchema },
      { name: Cart.name, schema: CartSchema },
      { name: Booking.name, schema: BookingSchema },
      { name: CampaignImage.name, schema: CampaignImageSchema },
    ]),
  ],
})
export class OrderModule {}
