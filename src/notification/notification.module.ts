import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Admin, AdminSchema } from 'src/admin/schema/admin.schema';
import { AdminRole, AdminRoleSchema } from 'src/admin/schema/admin-role.schema';
import { NotificationService } from './service/notification.service';
import { NotificationController } from './controller/notification.controller';
import { AdminNotificationController } from './controller/admin-notification.controller';
import { UserNotificationController } from './controller/user-notification.controller';
import { SesService } from './service/ses.service';
import { EmailProcessor } from './processor/email.processor';
import { AdminNotificationService } from './service/admin-notification.service';
import { UserNotificationService } from './service/user-notification.service';
import {
  AdminNotification,
  AdminNotificationSchema,
} from './schema/admin-notification.schema';
import {
  UserNotification,
  UserNotificationSchema,
} from './schema/user-notification.schema';

@Module({
  exports: [NotificationService, UserNotificationService],
  controllers: [
    NotificationController,
    AdminNotificationController,
    UserNotificationController,
  ],
  providers: [
    NotificationService,
    SesService,
    EmailProcessor,
    AdminNotificationService,
    UserNotificationService,
  ],
  imports: [
    // Notifications are made by ActivityService (see ActivityModule).
    MongooseModule.forFeature([
      { name: AdminNotification.name, schema: AdminNotificationSchema },
      { name: UserNotification.name, schema: UserNotificationSchema },
      { name: Admin.name, schema: AdminSchema },
      { name: AdminRole.name, schema: AdminRoleSchema },
    ]),
  ],
})
export class NotificationModule {}
