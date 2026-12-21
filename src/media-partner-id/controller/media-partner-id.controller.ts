import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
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
  DeleteMediaPartnerIdQuery,
  ListMediaPartnerIdsQuery,
  MediaPartnerIdOptionsQuery,
  UpdateMediaPartnerIdDto,
} from '../dto/create-media-partner-id.dto';
import { MediaPartnerIdService } from '../service/media-partner-id.service';
import {
  ApiAdminAuth,
  ApiOk,
  ApiOkExamples,
  ApiCreated,
  ApiBadRequest,
  ApiNotFound,
  ApiConflict,
} from '@app/util/swagger/api-docs.decorators';
import {
  partnerIdDeletedExample,
  partnerIdReassignedExample,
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
@AdminSection(AdminSectionEnum.BOARDS)
@Controller('media-partner-ids/admins')
export class MediaPartnerIdController {
  constructor(private readonly service: MediaPartnerIdService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a partner ID',
    description:
      'The Create Media Partner ID dialog. Body: code (required), mediaPartnerId (optional: the partner from "Assign to existing media partner"; list them with GET /media-partners/admins/options). The code is trimmed and saved in upper case. Unknown fields are rejected. Also used by "+ Create ID" in the Delete dialog\'s dropdown.',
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
    description:
      'Query: page, limit, search (code, partner email, name or business name), status (ASSIGNED or UNASSIGNED). Each row has partner (null when unassigned; show partner.email in the email column) and boardCount (No of associated boards). count 0 means the empty state.',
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
    summary: 'Partner IDs for dropdowns',
    description:
      'Codes as { _id, code, mediaPartnerId }, A to Z. For the board form, and for "Reassign billboards to" in the Delete dialog: pass exclude=<the ID being deleted> and search=<typed text>.',
  })
  @ApiOk('Matching codes, A to Z', partnerIdOptionsExample)
  @ApiBadRequest('exclude must be a mongodb id')
  options(
    @Token() token: TokenDto,
    @Query(new ValidationPipe({ whitelist: true, transform: true }))
    query: MediaPartnerIdOptionsQuery,
  ) {
    this.requireAdmin(token);
    return this.service.options(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'One partner ID',
    description:
      'For the Unassign and Delete dialogs: code (ID), partner.businessName (Current Partner) and boardCount (Associated Billboards). "View partner details" uses partner._id with GET /media-partners/admins/{id}. 404 if it does not exist.',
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
      'Edit ID: { code } (boards using the old code are moved to the new one). Assign to partner: { mediaPartnerId }. Unassign ID: { mediaPartnerId: null } (the ID and its boards stay; only the partner link is removed).',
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

  /** Delete ID, or "Delete & Reassign" with ?reassignTo. */
  @Delete(':id')
  @ApiOperation({
    summary: 'Delete a partner ID (Delete & Reassign)',
    description:
      'An ID no board uses is deleted straight away. When boards use it (boardCount > 0 from GET /media-partner-ids/admins/{id}), pass ?reassignTo=<another Partner ID record id>: the boards move to that code and this ID is deleted together, or nothing changes. Without reassignTo that is a 409.',
  })
  @ApiParam({ name: 'id', description: 'Partner ID record id' })
  @ApiOkExamples('Deleted', {
    unused: { summary: 'No boards used it', value: partnerIdDeletedExample },
    reassigned: {
      summary: 'Boards moved with ?reassignTo',
      value: partnerIdReassignedExample,
    },
  })
  @ApiBadRequest(
    "Invalid ObjectId: 'abc' is not a valid MongoDB ObjectId",
    'reassignTo must be a mongodb id',
    'Choose a different partner ID to move the billboards to',
  )
  @ApiNotFound(
    'Media partner ID not found',
    'The partner ID to move billboards to was not found',
  )
  @ApiConflict(
    'VAAD-MP-0024 is used by 12 boards. Choose another partner ID to move them to (reassignTo).',
  )
  remove(
    @Token() token: TokenDto,
    @Param('id', IsObjectIdPipe) id: string,
    @Query(new ValidationPipe({ whitelist: true }))
    query: DeleteMediaPartnerIdQuery,
  ) {
    this.requireAdmin(token);
    return this.service.remove(id, query.reassignTo);
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
