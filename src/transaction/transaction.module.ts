import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ActivityModule } from 'src/activity/activity.module';
import { PricingModule } from 'src/pricing/pricing.module';
import {
  Billboard,
  BillboardSchema,
} from 'src/billboard/schema/billboard.schema';
import { Booking, BookingSchema } from 'src/order/schema/booking.schema';
import { Order, OrderSchema } from 'src/order/schema/order.schema';
import { User, UserSchema } from 'src/users/schema/users.schema';
import { AdminTransactionController } from './controller/admin-transaction.controller';
import { PaymentController } from './controller/payment.controller';
import { Transaction, TransactionSchema } from './schema/transaction.schema';
import { AdminTransactionService } from './service/admin-transaction.service';
import { RefundService } from './service/refund.service';
import { TransactionService } from './service/transaction.service';

/** Paystack payments: records, verify, webhook and the admin pages. */
@Module({
  controllers: [PaymentController, AdminTransactionController],
  providers: [TransactionService, AdminTransactionService, RefundService],
  exports: [TransactionService],
  imports: [
    ActivityModule,
    PricingModule,
    MongooseModule.forFeature([
      { name: Transaction.name, schema: TransactionSchema },
      { name: Order.name, schema: OrderSchema },
      { name: Booking.name, schema: BookingSchema },
      { name: User.name, schema: UserSchema },
      // Transaction details show each booking's board.
      { name: Billboard.name, schema: BillboardSchema },
    ]),
  ],
})
export class TransactionModule {}
