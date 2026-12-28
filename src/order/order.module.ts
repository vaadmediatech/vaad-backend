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
import { PricingModule } from 'src/pricing/pricing.module';
import {
  Transaction,
  TransactionSchema,
} from 'src/transaction/schema/transaction.schema';
import { AdminBookingService } from './service/admin-booking.service';
import { CampaignReportService } from './service/campaign-report.service';
import { DeploymentExpiryService } from './service/deployment-expiry.service';
import { PartnerLinkService } from './service/partner-link.service';
import {
  MediaPartnerId,
  MediaPartnerIdSchema,
} from 'src/media-partner-id/schema/media-partner-id.schema';
import {
  MediaPartner,
  MediaPartnerSchema,
} from 'src/media-partner/schema/media-partner.schema';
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
    DeploymentExpiryService,
    PartnerLinkService,
  ],
  // The customer My Bookings page (UserDashboardModule).
  exports: [OrderService, CampaignReportService],
  imports: [
    BillboardModule,
    ActivityModule,
    FileModule,
    TransactionModule,
    PricingModule,
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      // { name: Payment.name, schema: PaymentSchema },
      { name: Cart.name, schema: CartSchema },
      { name: Booking.name, schema: BookingSchema },
      { name: CampaignImage.name, schema: CampaignImageSchema },
      // Booking details: Payment Method and Transaction ID.
      { name: Transaction.name, schema: TransactionSchema },
      // Media Partner ID links: code -> partner account.
      { name: MediaPartnerId.name, schema: MediaPartnerIdSchema },
      { name: MediaPartner.name, schema: MediaPartnerSchema },
    ]),
  ],
})
export class OrderModule {}
