import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FileModule } from 'src/file/file.module';
import { NotificationModule } from 'src/notification/notification.module';
import { OrderModule } from 'src/order/order.module';
import { Booking, BookingSchema } from 'src/order/schema/booking.schema';
import { Order, OrderSchema } from 'src/order/schema/order.schema';
import {
  Transaction,
  TransactionSchema,
} from 'src/transaction/schema/transaction.schema';
import { User, UserSchema } from 'src/users/schema/users.schema';
import { SupportController } from './controller/support.controller';
import {
  UserAccountController,
  UserTransactionController,
} from './controller/user-account.controller';
import { UserBookingController } from './controller/user-booking.controller';
import { UserDashboardController } from './controller/user-dashboard.controller';
import { InvoicePdfService } from './service/invoice-pdf.service';
import { UserAccountService } from './service/user-account.service';
import { UserBookingService } from './service/user-booking.service';
import { UserDashboardService } from './service/user-dashboard.service';
import { UserReminderService } from './service/user-reminder.service';
import { UserTransactionService } from './service/user-transaction.service';

/**
 * The customer app: Dashboard, My Bookings, Transaction, Settings and Help &
 * Support, and the customer reminders job.
 */
@Module({
  controllers: [
    UserDashboardController,
    UserBookingController,
    UserAccountController,
    UserTransactionController,
    SupportController,
  ],
  providers: [
    UserDashboardService,
    UserReminderService,
    InvoicePdfService,
    UserBookingService,
    UserAccountService,
    UserTransactionService,
  ],
  imports: [
    NotificationModule,
    OrderModule,
    FileModule,
    MongooseModule.forFeature([
      { name: Booking.name, schema: BookingSchema },
      { name: Order.name, schema: OrderSchema },
      { name: User.name, schema: UserSchema },
      // My Bookings > Payment Information: method and transaction ID.
      { name: Transaction.name, schema: TransactionSchema },
    ]),
  ],
})
export class UserDashboardModule {}
