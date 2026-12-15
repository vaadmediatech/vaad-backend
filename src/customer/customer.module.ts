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

/** The admin Customer Profile page. */
@Module({
  controllers: [AdminCustomerController],
  providers: [CustomerService],
  imports: [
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
