import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { MongooseModule } from '@nestjs/mongoose';
import { BillboardModule } from 'src/billboard/billboard.module';
import {
  Billboard,
  BillboardSchema,
} from 'src/billboard/schema/billboard.schema';
import { User, UserSchema } from 'src/users/schema/users.schema';
import { AdminWatchBoardController } from './controller/admin-watch-board.controller';
import { WatchBoardController } from './controller/watch-board.controller';
import { BoardWatch, BoardWatchSchema } from './schema/board-watch.schema';
import { WatchBoardService } from './service/watch-board.service';

/** Watch Board: customers watch boards; admins follow up. */
@Module({
  imports: [
    BillboardModule,
    BullModule.registerQueue({ name: 'EMAIL_QUEUE' }),
    MongooseModule.forFeature([
      { name: BoardWatch.name, schema: BoardWatchSchema },
      { name: Billboard.name, schema: BillboardSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  // The admin routes first: GET /watch-boards/admins must not reach the
  // customer controller.
  controllers: [AdminWatchBoardController, WatchBoardController],
  providers: [WatchBoardService],
})
export class WatchBoardModule {}
