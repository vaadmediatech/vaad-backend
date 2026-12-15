import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import {
  Billboard,
  BillboardSchema,
} from '../billboard/schema/billboard.schema';
import { Discount, DiscountSchema } from './schema/discount.schema';
import { DiscountController } from './controller/discount.controller';
import { DiscountService } from './service/discount.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Discount.name, schema: DiscountSchema },
      // Read for a discount's board list; cleared on delete.
      { name: Billboard.name, schema: BillboardSchema },
    ]),
  ],
  controllers: [DiscountController],
  providers: [DiscountService],
  exports: [DiscountService],
})
export class DiscountModule {}
