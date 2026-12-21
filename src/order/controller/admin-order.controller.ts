import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  Controller,
  DefaultValuePipe,
  ForbiddenException,
  Body,
  Get,
  Param,
  ParseEnumPipe,
  Patch,
  Post,
  Delete,
  Query,
} from '@nestjs/common';
import {
  UpdateBookingStatusDTO,
  UpdateDeploymentStatusDTO,
} from '../dto/order.dto';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { OrderService } from '../service/order.service';
import { AdminBookingService } from '../service/admin-booking.service';
import { CampaignReportService } from '../service/campaign-report.service';
import { AddCampaignImagesDto } from '../dto/campaign-report.dto';
import {
  AdminBookingFilterDto,
  BookingChartFilterDto,
} from '../dto/admin-booking.dto';
import { ApiOperation, ApiQuery, ApiTags, ApiParam } from '@nestjs/swagger';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import { BookingPeriodEnum, OrderStatusEnum } from '../enum/order.enum';
import {
  ApiAuth,
  ApiAdminOnly,
  ApiOk,
  ApiBadRequest,
  ApiNotFound,
  ApiCreated,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import {
  bookingChartExample,
  bookingDetailsExample,
  bookingDocumentExample,
  bookingTableExample,
  bookingTotalsExample,
  weeklyComparisonExample,
  campaignReportExample,
  campaignReportStates,
} from '../docs/order.examples';

@ApiTags('Admin Orders')
@ApiAuth()
@AdminSection(AdminSectionEnum.BOOKINGS_ORDERS)
@Controller('orders/admins')
export class AdminOrderController {
  constructor(
    private readonly orderService: OrderService,
    private readonly adminBookingService: AdminBookingService,
    private readonly campaignReportService: CampaignReportService,
  ) {}

  @Get('/bookings')
  @ApiOperation({
    summary: 'The All Bookings & Orders table',
    description:
      'Newest first. tab: new (default) or renewed (the customer had booked the board before). search matches the booking ID, customer name or email, and brand name. Filters: status (booking status), paymentStatus (PAID, AWAITING_PAYMENT or REFUNDED), mediaType, from/to (booking date). Paged like other lists: { count, limit, totalPages, nextPage, currentPage, foundItems }.',
  })
  @ApiAdminOnly()
  @ApiOk('One page of the table', bookingTableExample)
  @ApiBadRequest()
  getBookings(
    @Token() token: TokenDto,
    @Query() filter: AdminBookingFilterDto,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.adminBookingService.list(filter);
  }

  @Get('/bookings/chart')
  @ApiOperation({
    summary: 'The Bookings chart: bookings made per day or month',
    description:
      'period=week: each day of this week (Monday first); month (default): each day of this month; year: each month of this year. Lagos time. Every day or month is listed, with count 0 where there were none. Returns { period, timezone, from, to, total, points: [{ date, count }] }.',
  })
  @ApiAdminOnly()
  @ApiOk('One point per day (week, month) or month (year)', bookingChartExample)
  @ApiBadRequest()
  getBookingChart(
    @Token() token: TokenDto,
    @Query() { period }: BookingChartFilterDto,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.adminBookingService.getChart(period);
  }

  @Patch('/bookings/:id/status')
  @ApiOperation({
    summary: "Change a booking's status (the Booking Status dropdown)",
    description:
      'Statuses: PENDING, CHECKING, RESERVED, CONFIRMED, CANCELLED. CANCELLED is final, and a CONFIRMED booking can only be cancelled. Confirming checks the board is not already confirmed for overlapping dates, and starts the deployment at AWAITING_DEPLOYMENT. 400 for a change that is not allowed, 404 if the booking does not exist.',
  })
  @ApiAdminOnly()
  @ApiParam({
    name: 'id',
    description: 'Booking id (bookingId from the table)',
  })
  @ApiOk('The updated booking', bookingDocumentExample)
  @ApiBadRequest(
    'Cancelled bookings cannot be changed',
    'Confirmed bookings can only be cancelled',
    '98 Sheet is already booked until 2027-07-31. Pick a later start date',
    'This booking was just changed by someone else. Reload and try again',
  )
  @ApiNotFound('Booking not found')
  updateBookingStatus(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() { status }: UpdateBookingStatusDTO,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.orderService.updateBookingStatus(id, status);
  }

  @Patch('/bookings/:id/deployment-status')
  @ApiOperation({
    summary: "Move a confirmed booking's campaign to another deployment stage",
    description:
      'Stages: AWAITING_DEPLOYMENT, DISPATCH_TO_SITE, INSTALLATION_ONGOING, LIVE, COMPLETED. Any stage may be set, so mistakes can be corrected, except that LIVE (Go Live on the Campaign Report) needs at least one campaign image. 400 if the booking is not CONFIRMED, 404 if it does not exist.',
  })
  @ApiAdminOnly()
  @ApiParam({
    name: 'id',
    description: 'Booking id (bookingId from the table)',
  })
  @ApiOk('The updated booking', bookingDocumentExample)
  @ApiBadRequest(
    'Only confirmed bookings can be deployed',
    'Add at least one campaign image before going live',
    'Invalid booking id',
  )
  @ApiNotFound('Booking not found')
  updateDeploymentStatus(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() { deploymentStatus }: UpdateDeploymentStatusDTO,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.campaignReportService.updateDeploymentStatus(
      id,
      deploymentStatus,
    );
  }

  @Get('/bookings/totals')
  @ApiQuery({
    name: 'period',
    enum: BookingPeriodEnum,
    required: false,
    description: 'Grouping period. Defaults to week.',
  })
  @ApiOperation({
    summary: 'Get total bookings grouped by week, month, or year',
    description:
      'Groups all bookings by creation date in Africa/Lagos, sorted oldest first. Weeks start Monday. Returns { period, timezone, groups: [{ start, total }] }. Only periods containing bookings are returned; start is an ISO date identifying the period boundary.',
  })
  @ApiAdminOnly()
  @ApiOk('Booking totals', bookingTotalsExample)
  @ApiBadRequest()
  getBookingTotals(
    @Token() token: TokenDto,
    @Query(
      'period',
      new DefaultValuePipe(BookingPeriodEnum.WEEK),
      new ParseEnumPipe(BookingPeriodEnum),
    )
    period: BookingPeriodEnum = BookingPeriodEnum.WEEK,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.orderService.getBookingTotals(period);
  }

  @Get('/bookings/weekly-comparison')
  @ApiQuery({ name: 'status', enum: OrderStatusEnum, required: false })
  @ApiOperation({
    summary:
      'Compare booking counts for this week so far and the previous full week',
    description:
      'Counts bookings by creation date, optionally filtered by booking status. Weeks start Monday in Africa/Lagos. Period ends are exclusive. Percentage change is null when only the previous total is zero.',
  })
  @ApiAdminOnly()
  @ApiOk('Weekly comparison', weeklyComparisonExample)
  @ApiBadRequest()
  getWeeklyBookingComparison(
    @Token() token: TokenDto,
    @Query('status', new ParseEnumPipe(OrderStatusEnum, { optional: true }))
    status?: OrderStatusEnum,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.orderService.getWeeklyBookingComparison(status);
  }

  @Get('/bookings/:id/report')
  @ApiOperation({
    summary: 'Campaign Report',
    description:
      'Everything the Campaign Report page shows. Image links are signed and expire after 1 hour; call again for fresh ones.\n\n**Upload image dialog (flow):**\n1. Pick a file: POST /files/uploads, or Import from URL: POST /files/imports/images. Each returns { fileUrl }; show it as the preview.\n2. Done: POST /orders/admins/bookings/{id}/report/images with { images: [fileUrl, ...], note }.\n\n**Top-right button:** read nextAction.\n- GO_LIVE: show Go Live, enabled only when canGoLive (at least one image). It sends PATCH .../deployment-status { deploymentStatus: LIVE }.\n- COMPLETE: show Complete. It sends PATCH .../deployment-status { deploymentStatus: COMPLETED }.\n- null: no button (booking not confirmed, or already completed).\n\n**Fields:**\n- campaign.bookingPeriod: startDate and endDate.\n- campaign.bookingDate: when the booking was made.\n- campaign.campaignStatus: the deployment stage (AWAITING_DEPLOYMENT, DISPATCH_TO_SITE, INSTALLATION_ONGOING, LIVE, COMPLETED), or null before confirmation.\n- campaign.boardType: the card label, e.g. Static Billboard - 98 Sheet.\n- images: Campaign Images (by the admin), oldest first.\n- partnerImages: Media Partner Campaign Report; empty until partners can upload.\n- images[].note: the Additional Information sent with that upload.',
  })
  @ApiAdminOnly()
  @ApiParam({ name: 'id', description: 'Booking id' })
  @ApiOkExamples(
    'The report. Pick an example to see each button state.',
    campaignReportStates,
  )
  @ApiNotFound('Booking not found')
  getCampaignReport(@Token() token: TokenDto, @Param('id') id: string) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.campaignReportService.getReport(id);
  }

  @Post('/bookings/:id/report/images')
  @ApiOperation({
    summary: 'Add campaign images (Upload image > Done)',
    description:
      'Upload each photo first with POST /files/uploads, or import a link with POST /files/imports/images, then send the returned fileUrl values here with the note. Up to 10 per call and 50 per campaign. Confirmed bookings only. Returns the updated report.',
  })
  @ApiAdminOnly()
  @ApiParam({ name: 'id', description: 'Booking id' })
  @ApiCreated('The updated report', campaignReportExample)
  @ApiBadRequest(
    'Campaign images can only be added to confirmed bookings',
    'Upload each image with /files/uploads or /files/imports/images first',
    'A campaign report can have at most 50 images',
  )
  @ApiNotFound('Booking not found')
  addCampaignImages(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() dto: AddCampaignImagesDto,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.campaignReportService.addImages(id, token.identifier, dto);
  }

  @Delete('/bookings/:id/report/images/:imageId')
  @ApiOperation({
    summary: 'Remove a campaign image',
    description:
      "Removes one of the admin's images (not a partner's) and deletes the stored file once nothing else uses it. Returns the updated report.",
  })
  @ApiAdminOnly()
  @ApiParam({ name: 'id', description: 'Booking id' })
  @ApiParam({ name: 'imageId', description: 'images[].id from the report' })
  @ApiOk('The updated report', campaignReportExample)
  @ApiNotFound('Campaign image not found', 'Booking not found')
  removeCampaignImage(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Param('imageId') imageId: string,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.campaignReportService.removeImage(id, imageId);
  }

  // Keep last: '/bookings/:id' would otherwise catch /bookings/chart etc.
  @Get('/bookings/:id')
  @ApiOperation({
    summary: 'One booking, for the eye icon',
    description:
      "The booking with its customer, board (signed photo links), the order's brand details, artwork (signed links), payment and the order's other bookings. 404 if it does not exist.",
  })
  @ApiAdminOnly()
  @ApiParam({
    name: 'id',
    description: 'Booking id (bookingId from the table)',
  })
  @ApiOk(
    'Photo and artwork links are signed and expire after 1 hour',
    bookingDetailsExample,
  )
  @ApiNotFound('Booking not found')
  getBooking(@Token() token: TokenDto, @Param('id') id: string) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.adminBookingService.getOne(id);
  }
}
