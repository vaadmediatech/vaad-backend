import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  Controller,
  ForbiddenException,
  Get,
  ParseEnumPipe,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { PaginationFilter } from 'src/billboard/dto/billboard.dto';
import { DeploymentStatusEnum } from 'src/order/enum/order.enum';
import { ActivityFilterDto } from 'src/activity/dto/activity-filter.dto';
import { ActivityService } from 'src/activity/service/activity.service';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import { DashboardService } from '../service/dashboard.service';
import {
  ApiAdminAuth,
  ApiOk,
  ApiBadRequest,
} from '@app/util/swagger/api-docs.decorators';
import {
  activitiesExample,
  attentionExample,
  bookingOverviewExample,
  bookingStatsExample,
  deploymentsExample,
  summaryExample,
} from '../docs/dashboard.examples';

@ApiTags('Admin Dashboard')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.DASHBOARD)
@Controller('dashboard/admins')
export class AdminDashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly activityService: ActivityService,
  ) {}

  @Get('summary')
  @ApiOperation({
    summary: 'Dashboard top cards, each compared to seven days ago',
    description:
      'Returns totalBillboards, activeCampaigns (bookings deployed LIVE), pendingBookings and revenue (sum of totalAmount minus refunds over orders with COMPLETED payment). Each is { value, lastWeekValue, changePercent }; changePercent is null when last week was 0.',
  })
  @ApiOk(
    'Each card: value now, value 7 days ago, change in percent (null when last week was 0)',
    summaryExample,
  )
  getSummary(@Token() token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.dashboardService.getSummary();
  }

  @Get('bookings/stats')
  @ApiOperation({
    summary: 'Bookings & Orders page cards, each compared to seven days ago',
    description:
      'Returns totalBookings (every booking, any status), pendingBookings (status PENDING), liveCampaigns (bookings deployed LIVE) and totalRevenue (sum of totalAmount minus refunds over orders with COMPLETED payment). Each is { value, lastWeekValue, changePercent }; changePercent is null when last week was 0.',
  })
  @ApiOk('Same card shape as /dashboard/admins/summary', bookingStatsExample)
  getBookingStats(@Token() token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.dashboardService.getBookingStats();
  }

  @Get('booking-overview')
  @ApiOperation({
    summary: 'Booking overview card: all bookings split by status',
    description:
      'Returns { total, confirmed, pending, other } over all bookings. other is every status besides CONFIRMED and PENDING (today, CANCELLED), so confirmed + pending + other = total.',
  })
  @ApiOk(
    'Bookings by status; other = checking, reserved and cancelled',
    bookingOverviewExample,
  )
  getBookingOverview(@Token() token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.dashboardService.getBookingOverview();
  }

  @Get('attention')
  @ApiOperation({
    summary: 'Needs your attention card: things waiting on an admin',
    description:
      'Returns { totalItems, items: [{ type, count }] }, largest count first, leaving out types with nothing waiting. Types: PENDING_BOOKINGS (bookings PENDING), PAYMENTS_AWAITING_VERIFICATION (PAY_LATER orders whose payment is PENDING), BOARD_APPROVALS (billboards with approvalStatus Pending). totalItems is the number of rows.',
  })
  @ApiOk('Only rows with a count above 0, largest first', attentionExample)
  getAttention(@Token() token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.dashboardService.getAttention();
  }

  @Get('deployments')
  @ApiQuery({
    name: 'deploymentStatus',
    enum: DeploymentStatusEnum,
    required: false,
    description: 'Only this stage. Without it, every stage but COMPLETED.',
  })
  @ApiOperation({
    summary: 'Campaign deployment card: bookings being deployed',
    description:
      'Paginated, most recently changed first; pass limit=6 for the card and page through for View all. Each row: { bookingId, reference, campaignName (order brandName), location (board city, else address), state, deploymentStatus, progress (0-100), updatedAt }.',
  })
  @ApiOk('One page of bookings in deployment', deploymentsExample)
  @ApiBadRequest()
  getDeployments(
    @Token() token: TokenDto,
    @Query() pg: PaginationFilter,
    @Query(
      'deploymentStatus',
      new ParseEnumPipe(DeploymentStatusEnum, { optional: true }),
    )
    deploymentStatus?: DeploymentStatusEnum,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.dashboardService.getDeployments(
      { page: pg.page, limit: pg.limit },
      deploymentStatus,
    );
  }

  @Get('activities')
  @ApiOperation({
    summary: 'Activity History table',
    description:
      'Paginated, newest first. category is the tab (leave out for All activity); search matches either description line; type, status and from/to (to exclusive) are the Filter options. Each row: { id, type, category, title, description, subDescription, status, entityType, entityId, createdAt }. entityType + entityId say what the eye icon opens: an Order, Booking or Billboard.',
  })
  @ApiOk('One page of activity', activitiesExample)
  @ApiBadRequest()
  getActivities(@Token() token: TokenDto, @Query() filter: ActivityFilterDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.activityService.list(filter);
  }
}
