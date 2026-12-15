import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { ApiOperation, ApiTags, ApiParam } from '@nestjs/swagger';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  CreateMediaPartnerIdDto,
  ListMediaPartnerIdsQuery,
  UpdateMediaPartnerIdDto,
} from '../dto/create-media-partner-id.dto';
import { MediaPartnerIdService } from '../service/media-partner-id.service';
import {
  ApiAdminAuth,
  ApiOk,
  ApiCreated,
  ApiBadRequest,
  ApiNotFound,
  ApiConflict,
} from '@app/util/swagger/api-docs.decorators';
import {
  partnerIdDeletedExample,
  partnerIdExample,
  partnerIdOptionsExample,
  partnerIdPageExample,
} from '../docs/media-partner-id.examples';

const strictBody = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
});

@ApiTags('Admin Media Partner IDs')
@ApiAdminAuth()
@Controller('media-partner-ids/admins')
export class MediaPartnerIdController {
  constructor(private readonly service: MediaPartnerIdService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a partner ID',
    description: 'Unknown fields are rejected.',
  })
  @ApiCreated(
    'The new partner ID; code is saved in upper case',
    partnerIdExample,
  )
  @ApiBadRequest()
  @ApiNotFound('Media partner not found')
  @ApiConflict('This media partner ID already exists')
  create(
    @Token() token: TokenDto,
    @Body(strictBody) dto: CreateMediaPartnerIdDto,
  ) {
    this.requireAdmin(token);
    return this.service.create(dto);
  }

  /** The Partner IDs table: ?page, ?limit, ?search, ?status. */
  @Get()
  @ApiOperation({
    summary: 'The Partner IDs table (paged)',
    description: 'Query: page, limit, search, status.',
  })
  @ApiOk('One page of partner IDs', partnerIdPageExample)
  @ApiBadRequest()
  list(
    @Token() token: TokenDto,
    @Query(new ValidationPipe({ whitelist: true, transform: true }))
    query: ListMediaPartnerIdsQuery,
  ) {
    this.requireAdmin(token);
    return this.service.list(query);
  }

  /** Every code as { _id, code, mediaPartnerId }, for the board form. */
  @Get('options')
  @ApiOperation({
    summary: 'Partner IDs for the board form',
    description: 'Every code as { _id, code, mediaPartnerId }.',
  })
  @ApiOk('Every code, A to Z', partnerIdOptionsExample)
  options(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.service.options();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'One partner ID',
    description: '404 if it does not exist.',
  })
  @ApiParam({ name: 'id', description: 'Partner ID record id' })
  @ApiOk('The partner ID', partnerIdExample)
  @ApiBadRequest("Invalid ObjectId: 'abc' is not a valid MongoDB ObjectId")
  @ApiNotFound('Media partner ID not found')
  getOne(@Token() token: TokenDto, @Param('id', IsObjectIdPipe) id: string) {
    this.requireAdmin(token);
    return this.service.getOne(id);
  }

  /** Edit ID (`code`), assign (`mediaPartnerId`) or unassign (`null`). */
  @Patch(':id')
  @ApiOperation({
    summary: 'Edit, assign or unassign a partner ID',
    description:
      'code edits the ID; mediaPartnerId assigns it to a partner, or null unassigns it.',
  })
  @ApiParam({ name: 'id', description: 'Partner ID record id' })
  @ApiOk('The partner ID after the edit', partnerIdExample)
  @ApiBadRequest("Invalid ObjectId: 'abc' is not a valid MongoDB ObjectId")
  @ApiNotFound('Media partner ID not found')
  @ApiConflict('This media partner ID already exists')
  update(
    @Token() token: TokenDto,
    @Param('id', IsObjectIdPipe) id: string,
    @Body(strictBody) dto: UpdateMediaPartnerIdDto,
  ) {
    this.requireAdmin(token);
    return this.service.update(id, dto);
  }

  /** 409 while boards still use the code. */
  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a partner ID',
    description: '409 while boards still use the code.',
  })
  @ApiParam({ name: 'id', description: 'Partner ID record id' })
  @ApiOk('Deleted', partnerIdDeletedExample)
  @ApiBadRequest("Invalid ObjectId: 'abc' is not a valid MongoDB ObjectId")
  @ApiNotFound('Media partner ID not found')
  @ApiConflict(
    'VAAD-MP-0049 is used by 2 boards. Move them to another partner ID before deleting it.',
  )
  remove(@Token() token: TokenDto, @Param('id', IsObjectIdPipe) id: string) {
    this.requireAdmin(token);
    return this.service.remove(id);
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
