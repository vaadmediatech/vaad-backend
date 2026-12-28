import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAuth,
  ApiBadRequest,
  ApiForbidden,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { UserPageDto } from 'src/notification/dto/user-notification.dto';
import { userActivityPageExample } from 'src/notification/docs/user-notification.examples';
import { UserNotificationService } from 'src/notification/service/user-notification.service';
import {
  activeCampaignsExample,
  invoiceExample,
  outstandingPaymentExample,
  upcomingExpirationExample,
  userStatsEmptyExample,
  userStatsExample,
} from '../docs/user-dashboard.examples';
import { InvoicePdfService } from '../service/invoice-pdf.service';
import { UserDashboardService } from '../service/user-dashboard.service';

/** The customer's Dashboard page. */
@ApiTags('My Dashboard')
@ApiAuth()
@ApiForbidden('Customer access required')
@Controller('dashboard/me')
export class UserDashboardController {
  constructor(
    private readonly service: UserDashboardService,
    private readonly notifications: UserNotificationService,
    private readonly pdf: InvoicePdfService,
  ) {}

  @Get('stats')
  @ApiOperation({
    summary: 'Dashboard cards',
    description:
      'totalBookings: every booking (any status). activeCampaigns: confirmed campaigns underway (Production Ongoing to Monitoring / Compliance). pendingConfirmation: not paid or confirmed yet (PENDING, CHECKING, RESERVED). completed: campaigns that have ended (Expired). All 0 is the empty state.',
  })
  @ApiOkExamples('The four cards', {
    some: { summary: 'With bookings', value: userStatsExample },
    empty: { summary: 'New customer', value: userStatsEmptyExample },
  })
  getStats(@Token() token: TokenDto) {
    return this.service.getStats(this.customerId(token));
  }

  @Get('outstanding-payment')
  @ApiOperation({
    summary: 'Outstanding Payment banner',
    description:
      'The newest unpaid order that can still be paid, or null (hide the banner). dueAt is when it can no longer be paid: the end of the earliest booking start day (Lagos), since a booking cannot start in the past; expiresInHours counts down to it ("Expires in 3hrs"). otherOutstanding is how many more unpaid orders there are. View Invoice: GET /dashboard/me/invoices/{orderId}; pay with POST /orders/{orderId}/pay.',
  })
  @ApiOkExamples('The banner', {
    some: { summary: 'Unpaid booking', value: outstandingPaymentExample },
    none: { summary: 'Nothing to pay', value: { outstandingPayment: null } },
  })
  getOutstandingPayment(@Token() token: TokenDto) {
    return this.service.getOutstandingPayment(this.customerId(token));
  }

  @Get('upcoming-expiration')
  @ApiOperation({
    summary: 'Upcoming Campaign Expiration card',
    description:
      'The campaign ending soonest within the next 7 days, or null (hide the card). Renew Campaign: open GET /bookings/me/{bookingId}/renewal (estimate) and submit with POST /bookings/me/{bookingId}/renewal; renewal has the board, the start date (the day it ends) and its months.',
  })
  @ApiOkExamples('The card', {
    some: { summary: 'Ending in 3 days', value: upcomingExpirationExample },
    none: {
      summary: 'Nothing ending soon',
      value: { upcomingExpiration: null },
    },
  })
  getUpcomingExpiration(@Token() token: TokenDto) {
    return this.service.getUpcomingExpiration(this.customerId(token));
  }

  @Get('active-campaigns')
  @ApiOperation({
    summary: 'Active Campaigns (dashboard and View all)',
    description:
      'Confirmed campaigns underway, newest start first, paged (send limit=2 for the dashboard). progress.step of progress.total is the "4/6"; stages lists all six with state COMPLETED, CURRENT or UPCOMING (colour the bars) and the date each was reached. deploymentLabel is the pill (Live, Monitoring / Compliance, ...). An empty first page is "No Active Campaigns Yet".',
  })
  @ApiOk('One page of campaigns', activeCampaignsExample)
  @ApiBadRequest()
  getActiveCampaigns(@Token() token: TokenDto, @Query() query: UserPageDto) {
    return this.service.getActiveCampaigns(this.customerId(token), query);
  }

  @Get('activities')
  @ApiOperation({
    summary: 'Recent Activity (dashboard and View all)',
    description:
      'What happened on the account, newest first, paged (send limit=4 for the dashboard): booking submitted, payment successful, campaign approved, campaign live or updated, refunds, referral rewards. Reminders are left out (they are in GET /notifications/me). The arrow opens action / entityType + entityId, as on notifications. An empty first page is "No Recent Activity".',
  })
  @ApiOk('One page of activity', userActivityPageExample)
  @ApiBadRequest()
  getActivities(@Token() token: TokenDto, @Query() query: UserPageDto) {
    return this.notifications.activities(this.customerId(token), query);
  }

  @Get('invoices/:orderId')
  @ApiOperation({
    summary: 'View Invoice (Payment Invoice dialog)',
    description:
      'One of the customer\'s orders as an invoice. paymentStatus AWAITING_PAYMENT shows "Payment pending" and the Awaiting Payment pill (PAID, REFUNDED otherwise). Invoice number, booking reference, issued date and expiry date (dueAt, null once paid or no longer payable), Bill to, one line per board (name, durationInMonths, startDate - endDate, amount), subtotal, serviceFee (show when > 0), VAT and total. canPay: show the pay button (POST /orders/{orderId}/pay). bankTransfer holds a Paystack transfer account only for older orders that have one; otherwise null (Paystack checkout offers bank transfer itself). Download Invoice: GET /dashboard/me/invoices/{orderId}/pdf. 404 for another customer\'s order.',
  })
  @ApiParam({
    name: 'orderId',
    description: 'orderId from Outstanding Payment',
  })
  @ApiOk('The invoice', invoiceExample)
  @ApiNotFound('Invoice not found')
  getInvoice(@Token() token: TokenDto, @Param('orderId') orderId: string) {
    return this.service.getInvoice(this.customerId(token), orderId);
  }

  @Get('invoices/:orderId/pdf')
  @ApiOperation({
    summary: 'Download Invoice (PDF)',
    description:
      'The same invoice as GET /dashboard/me/invoices/{orderId}, as an A4 PDF download (Content-Disposition: attachment; filename="<invoiceNumber>.pdf"). Amounts are written as NGN 27,670.00. Fetch it with the Authorization header and save the blob (a plain link cannot send the token). 404 for another customer\'s order.',
  })
  @ApiParam({
    name: 'orderId',
    description: 'orderId from Outstanding Payment',
  })
  @ApiProduces('application/pdf')
  @ApiOkResponse({
    description: 'The invoice PDF',
    content: {
      'application/pdf': { schema: { type: 'string', format: 'binary' } },
    },
  })
  @ApiNotFound('Invoice not found')
  async downloadInvoice(
    @Token() token: TokenDto,
    @Param('orderId') orderId: string,
  ) {
    const invoice = await this.service.getInvoice(
      this.customerId(token),
      orderId,
    );
    const file = await this.pdf.render(invoice);
    return new StreamableFile(file, {
      type: 'application/pdf',
      disposition: `attachment; filename="${this.pdf.fileName(invoice)}"`,
      length: file.length,
    });
  }

  private customerId(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.USER) {
      throw new ForbiddenException('Customer access required');
    }
    return token.identifier;
  }
}
