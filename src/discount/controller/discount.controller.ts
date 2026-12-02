import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Post,
  ValidationPipe,
} from '@nestjs/common';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import { DiscountService } from '../service/discount.service';
import { CreateDiscountDto } from '../dto/create-discount.dto';

@Controller('discounts/admins')
export class DiscountController {
  constructor(private readonly service: DiscountService) {}

  @Post()
  create(
    @Token() token: TokenDto,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: CreateDiscountDto,
  ) {
    this.requireAdmin(token);
    return this.service.create(dto);
  }

  @Get()
  list(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.service.list();
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
