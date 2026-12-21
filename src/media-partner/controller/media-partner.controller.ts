import { AdminSection, AnyAdmin } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import { Controller, ForbiddenException, Get, Param } from '@nestjs/common';
import { IsObjectIdPipe } from '@nestjs/mongoose';
import { MediaPartnerService } from '../service/media-partner.service';
import { ApiOperation, ApiTags, ApiParam } from '@nestjs/swagger';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAuth,
  ApiAdminOnly,
  ApiOk,
  ApiBadRequest,
  ApiNotFound,
} from '@app/util/swagger/api-docs.decorators';
import {
  partnerDetailsExample,
  partnerIdsExample,
  partnerOptionsExample,
} from '../docs/media-partner.examples';

@ApiTags('Media Partner')
@ApiAuth()
@AdminSection(AdminSectionEnum.MEDIA_PARTNERS)
@Controller('media-partners')
export class MediaPartnerController {
  constructor(
    private readonly mediaPartnerService: MediaPartnerService,
    private readonly billboardService: BillboardService,
  ) {}

  @Get('ids')
  @AnyAdmin()
  @ApiOperation({
    summary: 'Every partner ID in use',
    description: 'Returns { ids }.',
  })
  @ApiOk('Codes from partners and boards, without repeats', partnerIdsExample)
  async getIds() {
    return {
      ids: Array.from(
        new Set([
          ...(await this.mediaPartnerService.getPartnerIds()),
          ...(await this.billboardService.getPartnerIds()),
        ]),
      ),
    };
  }

  /** Every partner as { _id, email, fullName, businessName, status }. */
  @Get('admins/options')
  @AnyAdmin()
  @ApiOperation({
    summary: 'Partners for dropdowns',
    description:
      'Every partner as { _id, email, fullName, businessName, status, verificationStatus }. Admin only. status is the account (ACTIVE once the email is verified, SUSPENDED when an admin suspended it); verificationStatus is the registration review (NOT_SUBMITTED, PENDING, APPROVED, REJECTED). Partners from before self sign-up have no verificationStatus and count as APPROVED.',
  })
  @ApiAdminOnly()
  @ApiOk('Partners that are not deleted, by email', partnerOptionsExample)
  options(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.mediaPartnerService.options();
  }

  /** One partner's profile, for "View partner details". */
  @Get('admins/:id')
  @ApiOperation({
    summary: "One partner's profile",
    description:
      'For "View partner details". Admin only. verificationStatus is the registration review (missing for partners from before self sign-up: they count as APPROVED). Used by the Partner IDs page dialog. For the full Review Application / Details page (documents, contacts, Partner ID, status, Manage buttons) use GET /media-partners/admins/{id}/registration, and GET /media-partners/admins/{id}/boards for Associated boards.',
  })
  @ApiAdminOnly()
  @ApiParam({ name: 'id', description: 'Partner id' })
  @ApiOk('The partner', partnerDetailsExample)
  @ApiBadRequest("Invalid ObjectId: 'abc' is not a valid MongoDB ObjectId")
  @ApiNotFound('Media partner not found')
  details(@Token() token: TokenDto, @Param('id', IsObjectIdPipe) id: string) {
    this.requireAdmin(token);
    return this.mediaPartnerService.getDetails(id);
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
