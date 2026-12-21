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
import {
  ApiBody,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiParam,
} from '@nestjs/swagger';
import {
  CreateAdminBillboardDto,
  PaginationFilter,
  SearchBillboardFilter,
} from '../dto/billboard.dto';
import { BillboardService } from '../service/billboard.service';
import {
  UpdateAdminBillboardDto,
  UpdatePartnerBillboardDto,
} from '../dto/update-billboard.dto';
import { FavoriteBillboardService } from './../service/favorite-billboard.service';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAuth,
  ApiAdminOnly,
  ApiOk,
  ApiOkExamples,
  ApiCreated,
  ApiBadRequest,
  ApiNotFound,
  ApiConflict,
} from '@app/util/swagger/api-docs.decorators';
import {
  boardSearchPageExample,
  deletedBoardExample,
  partnerBoardCreateBody,
  partnerBoardLaterBody,
  NEW_UPLOAD,
  PHOTO,
  pendingBoardExample,
  presentedBoardExample,
  storedBoardExample,
} from '../docs/billboard.examples';

const strict = { whitelist: true, forbidNonWhitelisted: true, transform: true };
const strictBody = new ValidationPipe(strict);

/** The create rules shared with POST /billboards/admins. */
const CREATE_ERRORS = [
  'property approvalStatus should not exist (any field not in the body schema)',
  'Product Name must belong to the selected Media Type.',
  'availableDate is required for LATER',
  'Select a valid future availability date.',
  'Unknown state "Lagoss". Use a state from /billboards/assets.',
  'City "Ikeja" does not belong to Abuja. When changing the state, send a city from that state too.',
  'landmark must be one of the landmarks from /billboards/assets',
];

const FORM_HELP =
  'Dropdown values (mediaType with its productTypes, landmarks, states with their cities, illumination, format) come from GET /billboards/assets. Photos: upload first with POST /files/uploads/many, show its previewUrls on the form, and send its fileUrls in photos (up to 5). The response returns photos as signed links that work for 1 hour. availableDate is needed only for availability LATER, as a timestamp with a timezone. width and height are in feet.';

const NOT_YOURS = 'This board does not belong to your account.';
const CODE_NOT_YOURS = 'This media partner ID is not assigned to your account.';

/** Validates a body against the DTO for the caller's role. */
function validateAs<T>(dto: new () => T, body: unknown): Promise<T> {
  return new ValidationPipe(strict).transform(body, {
    type: 'body',
    metatype: dto,
  }) as Promise<T>;
}

@ApiTags('Media Partner Billboards')
@ApiAuth()
@AdminSection(AdminSectionEnum.BOARDS)
@Controller('billboards/media-partners')
export class MediaPartnerBillboardController {
  constructor(
    private readonly billboardService: BillboardService,
    private readonly favoriteBillboardService: FavoriteBillboardService,
  ) {}

  @Post('/admins')
  @ApiOperation({
    summary: 'Add a board as an admin (old route)',
    description:
      'Admin only. Same body, rules and result as POST /billboards/admins, which new code should use. partnerId can be any existing Partner ID. The board is saved as Approved. ' +
      FORM_HELP,
  })
  @ApiAdminOnly()
  @ApiBody({
    type: CreateAdminBillboardDto,
    examples: {
      now: { summary: 'Available now', value: partnerBoardCreateBody },
    },
  })
  @ApiCreated('The saved board (approvalStatus Approved)', storedBoardExample)
  @ApiBadRequest(...CREATE_ERRORS)
  @ApiNotFound('Media partner ID not found')
  async adminCreateBillboard(
    @Token() token: TokenDto,
    @Body(strictBody) payload: CreateAdminBillboardDto,
  ) {
    this.requireRole(token, RolesEnum.ADMIN);
    return this.billboardService.withReadablePhotos(
      await this.billboardService.createAdminBillboard(payload),
    );
  }

  @Post('/partners')
  @ApiOperation({
    summary: 'Add a board (media partner)',
    description:
      "Media partner only: send the partner's access token. partnerId must be one of the partner's own Partner IDs, listed in partnerCodes from GET /media-partners/me/registration (any case; it is saved in upper case). The board is always saved as Pending and shows on the admin Boards page for review; customers see it only once an admin approves it (PATCH /billboards/admins/{id} with approvalStatus Approved). approvalStatus and any other field not in the schema are rejected with 400. " +
      FORM_HELP,
  })
  @ApiBody({
    type: CreateAdminBillboardDto,
    examples: {
      now: { summary: 'Available now', value: partnerBoardCreateBody },
      later: { summary: 'Available from a date', value: partnerBoardLaterBody },
    },
  })
  @ApiForbiddenResponse({
    description: `One of:\n- Media partner access required (an admin or customer token)\n- ${CODE_NOT_YOURS} (partnerId belongs to another partner or to no one)`,
    schema: {
      example: { message: CODE_NOT_YOURS, error: 'Forbidden', statusCode: 403 },
    },
  })
  @ApiCreated('The saved board (approvalStatus Pending)', pendingBoardExample)
  @ApiBadRequest(...CREATE_ERRORS)
  @ApiNotFound('Media partner ID not found (partnerId does not exist)')
  async partnerCreateBillboard(
    @Token() token: TokenDto,
    @Body(strictBody) payload: CreateAdminBillboardDto,
  ) {
    this.requireRole(token, RolesEnum.MEDIA_PARTNER);
    return this.billboardService.withReadablePhotos(
      await this.billboardService.createPartnerBillboard(
        payload,
        token.identifier,
      ),
    );
  }

  @Patch('/:id')
  @ApiOperation({
    summary: 'Edit a board (the partner who owns it, or an admin)',
    description:
      'Send only the fields that changed. Every field is optional and follows the create rules (a new state needs a city from it, a new mediaType a matching productType).\n\n' +
      '**Photos:** send the full list: the photos kept, as GET returned them (signed links are fine), plus fileUrls of new uploads. The response returns them signed for 1 hour; the database keeps the plain links.\n\n' +
      '**Media partner:** only boards under their own Partner IDs. partnerId can move the board to another of their own IDs only. approvalStatus is rejected (400). Any change sends the board back to Pending, so it leaves the marketplace until an admin approves it again. A body with no fields changes nothing.\n\n' +
      '**Admin:** any board, with the body of PATCH /billboards/admins/{id} (new admin code should use that route). The approval status is kept unless approvalStatus is sent.\n\n' +
      'Customers get 403.',
  })
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiBody({
    type: UpdatePartnerBillboardDto,
    examples: {
      price: { summary: 'Change the price', value: { price: 300000 } },
      location: {
        summary: 'Move to another state',
        value: {
          state: 'FCT',
          city: 'Garki',
          locationAddress: 'Ahmadu Bello Way',
        },
      },
      later: {
        summary: 'Available from a date',
        value: {
          availability: 'LATER',
          availableDate: '2027-01-15T00:00:00+01:00',
        },
      },
      photos: {
        summary: 'Keep a photo (as shown) and add a new upload',
        value: { photos: [PHOTO, NEW_UPLOAD] },
      },
    },
  })
  @ApiForbiddenResponse({
    description: `One of:\n- Media partner access required (a customer token)\n- ${NOT_YOURS} (the board is under another partner's ID)\n- ${CODE_NOT_YOURS} (the new partnerId is not theirs)`,
    schema: {
      example: { message: NOT_YOURS, error: 'Forbidden', statusCode: 403 },
    },
  })
  @ApiOkExamples('The board after the edit', {
    partner: {
      summary: "A partner's edit: back to Pending",
      value: { ...pendingBoardExample, price: 300000 },
    },
    admin: {
      summary: "An admin's edit: status kept",
      value: { ...storedBoardExample, price: 300000 },
    },
  })
  @ApiBadRequest(
    'property approvalStatus should not exist (a partner sent it, or any unknown field)',
    'Product Name must belong to the selected Media Type.',
    'City "Ikeja" does not belong to Abuja. When changing the state, send a city from that state too.',
    'Select a valid future availability date.',
  )
  @ApiNotFound('Billboard not found', 'Media partner ID not found')
  async updateBillboard(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() body: Record<string, unknown>,
  ) {
    if (token?.data?.role === RolesEnum.ADMIN) {
      const dto = await validateAs(UpdateAdminBillboardDto, body);
      return this.billboardService.withReadablePhotos(
        await this.billboardService.updateAdminBillboard(id, dto),
      );
    }
    this.requireRole(token, RolesEnum.MEDIA_PARTNER);
    const dto = await validateAs(UpdatePartnerBillboardDto, body);
    return this.billboardService.withReadablePhotos(
      await this.billboardService.updatePartnerBillboard(
        id,
        dto,
        token.identifier,
      ),
    );
  }

  @Delete('/:id')
  @ApiOperation({
    summary: 'Delete a board (the partner who owns it, or an admin)',
    description:
      'Permanently deletes the board, its photos, and its cart and favourite entries. Media partners can delete only boards under their own Partner IDs; customers get 403. Refused with 409 while the board has an unpaid or confirmed booking that has not ended.',
  })
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiForbiddenResponse({
    description: `One of:\n- Media partner access required (a customer token)\n- ${NOT_YOURS}`,
    schema: {
      example: { message: NOT_YOURS, error: 'Forbidden', statusCode: 403 },
    },
  })
  @ApiOk('Deleted', deletedBoardExample)
  @ApiNotFound('Billboard not found')
  @ApiConflict(
    'This board has an active or upcoming booking, so it can’t be deleted. Cancel the booking or wait until it ends.',
  )
  deleteBillboard(@Token() token: TokenDto, @Param('id') id: string) {
    if (token?.data?.role === RolesEnum.ADMIN) {
      return this.billboardService.deleteBillboard(id);
    }
    this.requireRole(token, RolesEnum.MEDIA_PARTNER);
    return this.billboardService.deletePartnerBillboard(id, token.identifier);
  }

  @Get('/search')
  @ApiOperation({
    summary: "Search boards (a partner's own, or all for admins)",
    description:
      "**Media partner:** only boards under their own Partner IDs, in every approval status (Pending, Approved, Changes Requested, Declined), so check approvalStatus on each board. After an admin reviews a board, reviewNote holds their note and reviewedAt the time: show it on Changes Requested (edit the board to send it back for review) and Declined boards. partnerId narrows to one of their IDs (their codes are in partnerCodes from GET /media-partners/me/registration); another partner's ID is a 403. A partner with no Partner ID yet gets an empty page.\n\n" +
      '**Admin:** every board in every status; partnerId filters by any Partner ID.\n\n' +
      'Customers get 403: they search with GET /billboards/search, which shows approved boards only. Photos on every board are signed links that work for 1 hour (the bucket is private); refetch after that rather than caching them.',
  })
  @ApiForbiddenResponse({
    description: `One of:\n- Media partner access required (a customer token)\n- ${CODE_NOT_YOURS} (partnerId is another partner's)`,
    schema: {
      example: {
        message: 'Media partner access required',
        error: 'Forbidden',
        statusCode: 403,
      },
    },
  })
  @ApiOk('One page of boards', boardSearchPageExample)
  @ApiBadRequest()
  async searchBillboards(
    @Query() payload: SearchBillboardFilter,
    @Query() pg: PaginationFilter,
    @Token() token: TokenDto,
  ) {
    if (token?.data?.role === RolesEnum.ADMIN) {
      return this.billboardService.searchBillboards(payload, pg);
    }
    this.requireRole(token, RolesEnum.MEDIA_PARTNER);

    const codes = await this.billboardService.partnerCodes(token.identifier);
    const query = { ...payload };
    if (query.partnerId !== undefined) {
      const code = query.partnerId.trim().toUpperCase();
      if (!codes.includes(code)) throw new ForbiddenException(CODE_NOT_YOURS);
      query.partnerId = code;
    }
    return this.billboardService.searchBillboards(query, pg, undefined, {
      partnerCodes: codes,
    });
  }

  @Get('/:id')
  @ApiOperation({
    summary: 'One board with pricing (the partner who owns it, or an admin)',
    description:
      'The board as the board details page shows it: price with any discount, photos as signed links, status and whether it can be booked, in any approval status. Media partners can open only boards under their own Partner IDs. Customers get 403: they use GET /billboards/{id}.',
  })
  @ApiParam({ name: 'id', description: 'Board id' })
  @ApiForbiddenResponse({
    description: `One of:\n- Media partner access required (a customer token)\n- ${NOT_YOURS}`,
    schema: {
      example: { message: NOT_YOURS, error: 'Forbidden', statusCode: 403 },
    },
  })
  @ApiOk('The board with pricing and booking state', presentedBoardExample)
  @ApiNotFound('Billboard not found')
  oneBillboard(@Token() token: TokenDto, @Param('id') id: string) {
    if (token?.data?.role === RolesEnum.ADMIN) {
      return this.billboardService.getOneBillboardWithPricing(id);
    }
    this.requireRole(token, RolesEnum.MEDIA_PARTNER);
    return this.billboardService.getPartnerBillboardWithPricing(
      id,
      token.identifier,
    );
  }

  private requireRole(token: TokenDto, role: RolesEnum) {
    if (token?.data?.role !== role) {
      throw new ForbiddenException(
        role === RolesEnum.ADMIN
          ? 'Admin access required'
          : 'Media partner access required',
      );
    }
  }
}
