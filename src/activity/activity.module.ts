import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from 'src/users/schema/users.schema';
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
    ]),
  ],
})
export class ActivityModule {}
