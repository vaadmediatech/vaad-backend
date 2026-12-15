import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FileModule } from 'src/file/file.module';
import {
  MediaPartner,
  MediaPartnerSchema,
} from 'src/media-partner/schema/media-partner.schema';
import { ExpenseController } from './controller/expense.controller';
import { Expense, ExpenseSchema } from './schema/expense.schema';
import { ExpenseService } from './service/expense.service';

/** Admin Expenses: money paid out, with receipts. */
@Module({
  controllers: [ExpenseController],
  providers: [ExpenseService],
  imports: [
    FileModule,
    MongooseModule.forFeature([
      { name: Expense.name, schema: ExpenseSchema },
      { name: MediaPartner.name, schema: MediaPartnerSchema },
    ]),
  ],
})
export class ExpenseModule {}
