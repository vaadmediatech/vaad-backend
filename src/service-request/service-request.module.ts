import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ActivityModule } from 'src/activity/activity.module';
import { FileModule } from 'src/file/file.module';
import { AdminServiceRequestController } from './controller/admin-service-request.controller';
import { ServiceRequestController } from './controller/service-request.controller';
import {
  ServiceRequest,
  ServiceRequestSchema,
} from './schema/service-request.schema';
import { ServiceRequestService } from './service/service-request.service';

/**
 * Services: Get a Quick Quote (Print, Television, Radio, Digital Marketing)
 * and Request ARCON Vetting on the web app, and the admin Services page.
 */
@Module({
  controllers: [ServiceRequestController, AdminServiceRequestController],
  providers: [ServiceRequestService],
  imports: [
    FileModule,
    ActivityModule,
    MongooseModule.forFeature([
      { name: ServiceRequest.name, schema: ServiceRequestSchema },
    ]),
  ],
})
export class ServiceRequestModule {}
