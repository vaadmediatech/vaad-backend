import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BullModule } from '@nestjs/bullmq';
import { MongooseModule } from '@nestjs/mongoose';
import { OtpModule } from '@app/util/otp/otp.module';
import { ActivityModule } from 'src/activity/activity.module';
import { FileModule } from 'src/file/file.module';
import { AdminService } from './service/admin.service';
import { AdminController } from './controller/admin.controller';
import {
  SettingsProfileController,
  SettingsRolesController,
  SettingsTeamController,
} from './controller/settings.controller';
import { Admin, AdminSchema } from './schema/admin.schema';
import { AdminRole, AdminRoleSchema } from './schema/admin-role.schema';
import { AdminAccessGuard } from './guard/admin-access.guard';
import { RoleService } from './service/role.service';
import { TeamService } from './service/team.service';
import { ProfileService } from './service/profile.service';
import { AdminContextMiddleware } from './admin-context.middleware';

@Module({
  controllers: [
    AdminController,
    SettingsProfileController,
    SettingsRolesController,
    SettingsTeamController,
  ],
  providers: [
    AdminService,
    RoleService,
    TeamService,
    ProfileService,
    // Every route: admins are checked against their role (see the guard).
    { provide: APP_GUARD, useClass: AdminAccessGuard },
  ],
  imports: [
    ActivityModule,
    OtpModule,
    FileModule,
    BullModule.registerQueue({ name: 'EMAIL_QUEUE' }),
    MongooseModule.forFeature([
      { name: Admin.name, schema: AdminSchema },
      { name: AdminRole.name, schema: AdminRoleSchema },
    ]),
  ],
  exports: [AdminService, TeamService],
})
export class AdminModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // A fresh context per request, for the guard to record the admin in.
    consumer.apply(AdminContextMiddleware).forRoutes('*');
  }
}
