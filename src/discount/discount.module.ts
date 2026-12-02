import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { Discount, DiscountSchema } from './schema/discount.schema';
import { DiscountController } from './controller/discount.controller';
import { DiscountService } from './service/discount.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Discount.name, schema: DiscountSchema },
    ]),
  ],
  controllers: [DiscountController],
  providers: [DiscountService],
  exports: [DiscountService],
})
export class DiscountModule {}
