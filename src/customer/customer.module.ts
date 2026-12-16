import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Billboard,
  BillboardSchema,
} from 'src/billboard/schema/billboard.schema';
import { Booking, BookingSchema } from 'src/order/schema/booking.schema';
import { Order, OrderSchema } from 'src/order/schema/order.schema';
import {
  Transaction,
  TransactionSchema,
} from 'src/transaction/schema/transaction.schema';
import { User, UserSchema } from 'src/users/schema/users.schema';
import { AdminCustomerController } from './controller/admin-customer.controller';
import { CustomerService } from './service/customer.service';
import { CustomerAdminService } from './service/customer-admin.service';
import { ActivityModule } from 'src/activity/activity.module';
import { BullModule } from '@nestjs/bullmq';
import { OtpModule } from '@app/util/otp/otp.module';

/** The admin Customers pages: list, cards, chart, export, details, Manage. */
@Module({
  controllers: [AdminCustomerController],
  providers: [CustomerService, CustomerAdminService],
  imports: [
    ActivityModule,
    OtpModule,
    BullModule.registerQueue({ name: 'EMAIL_QUEUE' }),
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Booking.name, schema: BookingSchema },
      { name: Order.name, schema: OrderSchema },
      { name: Transaction.name, schema: TransactionSchema },
      { name: Billboard.name, schema: BillboardSchema },
    ]),
  ],
})
export class CustomerModule {}
