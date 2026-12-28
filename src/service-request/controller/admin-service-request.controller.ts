import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAdminAuth,
  ApiBadRequest,
  ApiNotFound,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  arconDetailsExample,
  quoteDetailsExample,
  serviceEmptyPageExample,
  servicePageExample,
  serviceStatsEmptyExample,
  serviceStatsExample,
} from '../docs/service-request.examples';
import { ServiceRequestFilterDto } from '../dto/service-request.dto';
import { ServiceRequestService } from '../service/service-request.service';

/** The admin Services sidebar page: Service Request. */
@ApiTags('Admin Services')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.SERVICES)
@Controller('services/admins')
export class AdminServiceRequestController {
  constructor(private readonly service: ServiceRequestService) {}

  @Get('stats')
  @ApiOperation({
    summary: 'Service Request cards',
    description:
      'All services, Print, Television, Radio, Digital marketing and ARCON vetting. Each is { value, lastWeekValue, changePercent }: value is how many requests there are, lastWeekValue how many there were 7 days ago, changePercent null when that was 0 (show "--%").',
  })
  @ApiOkExamples('The six cards', {
    some: { summary: 'With requests', value: serviceStatsExample },
    empty: { summary: 'No requests yet', value: serviceStatsEmptyExample },
  })
  getStats(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.service.getStats();
  }

  @Get()
  @ApiOperation({
    summary: 'All services table',
    description:
      'Newest first. search matches name, email, company or brand. Filter by serviceType and a date range (from/to, Lagos days). Show serviceTypeLabel in the Service type pill. An empty first page means "No Service Requests Yet". Eye: GET /services/admins/{serviceRequestId}.',
  })
  @ApiOkExamples('One page of requests', {
    some: { summary: 'With requests', value: servicePageExample },
    empty: { summary: 'No requests yet', value: serviceEmptyPageExample },
  })
  @ApiBadRequest()
  list(@Token() token: TokenDto, @Query() filter: ServiceRequestFilterDto) {
    this.requireAdmin(token);
    return this.service.list(filter);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Service request Details (eye icon)',
    description:
      'Contact Details, then Service Information: quote for Print, Television, Radio and Digital marketing (arcon null), or arcon for ARCON vetting (quote null). Empty fields are null (show "--"). documents holds the ARCON uploads (Uploaded Documents): url is a signed link that works for 1 hour (Download), with name, size in bytes and uploadedAt for the file card; it is empty for quote requests.',
  })
  @ApiParam({ name: 'id', description: 'serviceRequestId from the table' })
  @ApiOkExamples('The request', {
    quote: {
      summary: 'Print, Television, Radio, Digital',
      value: quoteDetailsExample,
    },
    arcon: { summary: 'ARCON vetting', value: arconDetailsExample },
  })
  @ApiNotFound('Service request not found')
  getOne(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.service.getOne(id);
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
