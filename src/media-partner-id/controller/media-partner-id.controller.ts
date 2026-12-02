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
import { CreateMediaPartnerIdDto } from '../dto/create-media-partner-id.dto';
import { MediaPartnerIdService } from '../service/media-partner-id.service';

@Controller('media-partner-ids/admins')
export class MediaPartnerIdController {
  constructor(private readonly service: MediaPartnerIdService) {}

  @Post()
  create(
    @Token() token: TokenDto,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: CreateMediaPartnerIdDto,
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
