import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from 'src/users/schema/users.schema';
import {
  AdminNotification,
  AdminNotificationSchema,
} from 'src/notification/schema/admin-notification.schema';
import {
  UserNotification,
  UserNotificationSchema,
} from 'src/notification/schema/user-notification.schema';
import { Order, OrderSchema } from 'src/order/schema/order.schema';
import { Activity, ActivitySchema } from './schema/activity.schema';
import { ActivityService } from './service/activity.service';

/** The admin Activity History. Import it to record activity. */
@Module({
  providers: [ActivityService],
  exports: [ActivityService],
  imports: [
    MongooseModule.forFeature([
      { name: Activity.name, schema: ActivitySchema },
      { name: User.name, schema: UserSchema },
      { name: AdminNotification.name, schema: AdminNotificationSchema },
      { name: UserNotification.name, schema: UserNotificationSchema },
      { name: Order.name, schema: OrderSchema },
    ]),
  ],
})
export class ActivityModule {}
