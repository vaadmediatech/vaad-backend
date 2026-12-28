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
  ValidationPipe,
} from '@nestjs/common';
import {
  CancelBookingDTO,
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
import {
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiParam,
} from '@nestjs/swagger';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  BOOKING_CANCELLATION_REASONS,
  BookingPeriodEnum,
  OrderStatusEnum,
} from '../enum/order.enum';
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
  deploymentCompleteExample,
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
      'Statuses: PENDING, CHECKING, RESERVED, CONFIRMED, CANCELLED. CANCELLED is final, and a CONFIRMED booking can only be cancelled. Confirming needs the order to be paid (paymentStatus PAID; an Awaiting payment booking gets 400), checks the board is not already confirmed for overlapping dates, and starts the deployment at AWAITING_DEPLOYMENT. 400 for a change that is not allowed, 404 if the booking does not exist.',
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
    'This booking is awaiting payment. It can be confirmed once the customer has paid',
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

  @Get('/bookings/cancellation-reasons')
  @ApiOperation({
    summary: 'Cancel Booking > Reason for cancellation (the dropdown)',
    description:
      'Send value as reason to PATCH /orders/admins/bookings/{id}/cancel. CUSTOM (needsNote) opens the text box: send what is typed as note.',
  })
  @ApiAdminOnly()
  @ApiOk('The reasons', BOOKING_CANCELLATION_REASONS)
  cancellationReasons(@Token() token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
    return BOOKING_CANCELLATION_REASONS;
  }

  @Patch('/bookings/:id/cancel')
  @ApiOperation({
    summary: 'Cancel a booking (Manage > Cancel Booking)',
    description:
      'Body: reason (from GET /orders/admins/bookings/cancellation-reasons) and note (required for CUSTOM, up to 500 characters). Works from any status except CANCELLED, including CONFIRMED. Cancelling is final: the booking leaves deployment and no longer holds the board, so its dates can be booked again. The reason, note, time and admin are saved, show on GET /orders/admins/bookings/{id} as cancellation (cancelledByRole ADMIN; a customer cancelling from My Bookings shows CUSTOMER), and the cancellation is in the activity log. Payments are not refunded here: refund from Transactions (POST /transactions/admins/{id}/refund). Returns the updated booking.',
  })
  @ApiAdminOnly()
  @ApiParam({
    name: 'id',
    description: 'Booking id (bookingId from the table)',
  })
  @ApiBody({
    type: CancelBookingDTO,
    examples: {
      reason: {
        summary: 'A reason from the list',
        value: { reason: 'CUSTOMER_REQUESTED' },
      },
      custom: {
        summary: 'Custom: the typed reason in note',
        value: { reason: 'CUSTOM', note: 'Brand moved the campaign to Q2' },
      },
    },
  })
  @ApiOk('The cancelled booking', {
    ...bookingDocumentExample,
    status: 'CANCELLED',
    cancellationReason: 'CUSTOMER_REQUESTED',
    cancelledAt: '2026-12-21T10:00:00.000Z',
    cancelledBy: '6b0f1c2a9d3e4f5a6b7c8d9e',
  })
  @ApiBadRequest(
    'This booking is already cancelled',
    'Write a reason for cancellation',
    'reason must be one of the following values: CUSTOMER_REQUESTED, BOARD_UNAVAILABLE, PAYMENT_ISSUE, BOOKING_ERROR, CUSTOM',
    'This booking was just changed by someone else. Reload and try again',
  )
  @ApiNotFound('Booking not found')
  cancelBooking(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    payload: CancelBookingDTO,
  ) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.orderService.cancelBooking(id, payload, token?.identifier);
  }

  @Post('/bookings/:id/deployment/complete')
  @ApiOperation({
    summary: 'Campaign deployment tracker: Complete the current stage',
    description:
      "No body. Moves a confirmed booking's campaign one stage on: Production Ongoing > Dispatch to site > Installation Ongoing > Live > Monitoring / Compliance > Expired. The order must be paid (400 while it is awaiting payment). Completing Installation Ongoing makes it Live, which needs at least one campaign image (the tracker's blockedReason says so first). At Live the tracker shows Give report (the Campaign Report page); its Complete calls this route too. Logged in the activity log. Returns the updated deploymentTracker, as GET /orders/admins/bookings/{id} shows it.",
  })
  @ApiAdminOnly()
  @ApiParam({
    name: 'id',
    description: 'Booking id (bookingId from the table)',
  })
  @ApiOk('The tracker after the move', deploymentCompleteExample)
  @ApiBadRequest(
    'Only confirmed bookings can be deployed',
    'This booking is awaiting payment. The campaign can start once the customer has paid',
    'Add at least one campaign image before going live',
    'This campaign has already expired',
    'This campaign was just updated by someone else. Reload and try again',
  )
  @ApiNotFound('Booking not found')
  completeDeploymentStage(@Token() token: TokenDto, @Param('id') id: string) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }

    return this.campaignReportService.completeStage(id);
  }

  @Patch('/bookings/:id/deployment-status')
  @ApiOperation({
    summary: "Move a confirmed booking's campaign to another deployment stage",
    description:
      "Stages: AWAITING_DEPLOYMENT (Production Ongoing), DISPATCH_TO_SITE, INSTALLATION_ONGOING, LIVE, MONITORING (Monitoring / Compliance), COMPLETED (Expired). For the tracker's Complete button use POST .../deployment/complete instead; this route is for corrections. Any stage may be set, so mistakes can be corrected, except that LIVE (Go Live on the Campaign Report) needs at least one campaign image. 400 if the booking is not CONFIRMED or its order is not paid, 404 if it does not exist.",
  })
  @ApiAdminOnly()
  @ApiParam({
    name: 'id',
    description: 'Booking id (bookingId from the table)',
  })
  @ApiOk('The updated booking', bookingDocumentExample)
  @ApiBadRequest(
    'Only confirmed bookings can be deployed',
    'This booking is awaiting payment. The campaign can start once the customer has paid',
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
      'Everything the Campaign Report page shows. Image links are signed and expire after 1 hour; call again for fresh ones.\n\n**Upload image dialog (flow):**\n1. Pick a file: POST /files/uploads, or Import from URL: POST /files/imports/images. Each returns { fileUrl }; show it as the preview.\n2. Done: POST /orders/admins/bookings/{id}/report/images with { images: [fileUrl, ...], note }.\n\n**Top-right button:** read nextAction.\n- GO_LIVE: show Go Live, enabled only when canGoLive (at least one image). It sends PATCH .../deployment-status { deploymentStatus: LIVE }.\n- COMPLETE: show Complete (at Live and at Monitoring / Compliance). It sends POST .../deployment/complete, which moves Live to MONITORING, then MONITORING to COMPLETED (Expired).\n- null: no button (booking not confirmed, or already completed).\n\n**Fields:**\n- campaign.bookingPeriod: startDate and endDate.\n- campaign.bookingDate: when the booking was made.\n- campaign.campaignStatus: the deployment stage (AWAITING_DEPLOYMENT, DISPATCH_TO_SITE, INSTALLATION_ONGOING, LIVE, MONITORING, COMPLETED), or null before confirmation.\n- campaign.boardType: the card label, e.g. Static Billboard - 98 Sheet.\n- campaign.partnerId: the Media Partner ID; campaign.mediaPartnerId: the partner account _id, for its link (null when the code is unassigned or the partner deleted).\n- images: Campaign Images (by the admin), oldest first.\n- partnerImages: Media Partner Campaign Report; empty until partners can upload.\n- images[].note: the Additional Information sent with that upload.',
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
      'The booking with its customer, board (signed photo links; board.partnerId is the Media Partner ID and board.mediaPartnerId the partner\'s account _id for its link to GET /media-partners/admins/{id}/registration, null when the code is unassigned or the partner deleted), the order\'s brand details, artwork (signed links), payment and the order\'s other bookings. 404 if it does not exist.\n\n**Campaign deployment tracker:** deploymentTracker. available false: show "Deployment tracking not available yet" (booking not confirmed). Otherwise stages lists the stages reached, oldest first, each with label, date (when reached; null for campaigns deployed before dates were kept) and state: COMPLETED (show Completed) or CURRENT (show its action button). action: COMPLETE (Complete: POST /orders/admins/bookings/{id}/deployment/complete) or GIVE_REPORT (Give report at Live: open the Campaign Report page). When blockedReason is set (going Live needs a campaign image), disable Complete and show it. While payment.status is AWAITING_PAYMENT or REFUNDED (Pay Later orders not paid yet included), also disable Complete and the CONFIRMED option of the Booking Status dropdown, and show "Awaiting payment": the server refuses both with 400 until the order is paid. Expired is the last stage: no button. A campaign also becomes Expired on its own, within the hour after its end date passes, from whatever stage it is at; stages it skipped are then left out.\n\n**Payment Information card:** payment.status (Payment Status), payment.method (Payment Method: CARD, BANK_TRANSFER, BANK, USSD, MOBILE_MONEY, QR or OTHER) and payment.transactionId (Transaction ID, e.g. TXN-12345678) come from the order\'s Paystack payment: the paid one, else the latest attempt. method and transactionId are null until the customer opens a payment link; method also stays null until Paystack confirms how they paid. Subtotal, VAT and total are on order.',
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
