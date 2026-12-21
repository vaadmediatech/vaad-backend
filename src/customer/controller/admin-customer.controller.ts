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
  StreamableFile,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBody,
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
  ApiAdminAuth,
  ApiBadRequest,
  ApiConflict,
  ApiCreatedExamples,
  ApiForbidden,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import {
  DEACTIVATION_REASON_LABELS,
  DeactivationReasonEnum,
} from 'src/users/dto/user.dto';
import {
  customerBookingsExample,
  customerCsvExample,
  customerCustomDeactivatedExample,
  customerDeactivatedExample,
  customerDeletedExample,
  customerListExample,
  customerNudgedCustomExample,
  customerNudgedExample,
  customerNudgedVerifyExample,
  customerNudgeOptionsDeactivatedExample,
  customerNudgeOptionsExample,
  customerNudgeOptionsUnverifiedExample,
  customerNudgeOptionsWaitExample,
  customerPaymentsExample,
  customerProfileDeactivatedExample,
  customerProfileDeletedExample,
  customerProfileExample,
  customerReactivatedUnverifiedExample,
  customerSignupsExample,
  customerStatsExample,
  customerViewExample,
  emptyCustomerListExample,
  emptyCustomerStatsExample,
} from '../docs/customer.examples';
import {
  AdminUpdateCustomerDto,
  CustomerFilterDto,
  CustomerListDto,
  CustomerPageDto,
  DeactivateCustomerDto,
  NudgeCustomerDto,
  SignupChartDto,
} from '../dto/customer.dto';
import { CustomerService } from '../service/customer.service';
import { CustomerAdminService } from '../service/customer-admin.service';

const strictBody = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  transform: true,
});

/** Deactivate Account > Reason for deactivation. CUSTOM needs a note. */
export const DEACTIVATION_REASONS = Object.values(DeactivationReasonEnum).map(
  (value) => ({
    value,
    label: DEACTIVATION_REASON_LABELS[value],
    needsNote: value === DeactivationReasonEnum.CUSTOM,
  }),
);

/** Details and its tables also open deleted customers (from transactions). */
const HISTORY_ID_PARAM = {
  name: 'id',
  description:
    'The customer id (the user _id): customerId from GET /customers/admins, or customer.id on GET /transactions/admins. Deleted customers still open here; admin and media partner ids give 404.',
  example: '6b0d5cf101f96dedc4985bdd',
};

const CUSTOMER_ID_PARAM = {
  name: 'id',
  description:
    'The customer id: customerId from GET /customers/admins (the user _id). Deleted customers give 404 here.',
  example: '6b0d5cf101f96dedc4985bdd',
};

const READ_403 = [
  'Admin access required: signed in, but not as an admin',
  'This account has been deactivated: the admin was deactivated after signing in',
  "Your role does not give access to Customers: the team member's role has no Customers access (Super Admins have it)",
];
const WRITE_403 = [
  ...READ_403,
  'Your role can only view Customers: this change needs MANAGE',
];
const RANGE_ERROR =
  'range must be one of the following values: all, last7days, last30days';
const PAGE_ERRORS = [
  'limit must not be greater than 100',
  'limit must not be less than 1',
  'page must not be less than 1',
];

@ApiTags('Admin Customers')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.CUSTOMERS)
@Controller('customers/admins')
export class AdminCustomerController {
  constructor(
    private readonly service: CustomerService,
    private readonly admin: CustomerAdminService,
  ) {}

  @Get('stats')
  @ApiOperation({
    summary: 'Cards: Total, Active, Inactive, New This Month',
    description:
      'Each card is { value, lastWeekValue, changePercent } ("Compared to last week"; changePercent is null when last week was 0, show "--%"). Deleted customers are not counted.\n\n- totalCustomers: every customer account.\n- activeCustomers: status ACTIVE.\n- inactiveCustomers: the rest (DEACTIVATED, or AWAITING_EMAIL_VERIFICATION: signed up but never verified their email).\n- newThisMonth: joined since the 1st of this month (Lagos); last week\'s figure is the same count as it stood 7 days ago.',
  })
  @ApiOkExamples('The four cards', {
    filled: { summary: 'With customers', value: customerStatsExample },
    empty: { summary: 'No customers yet', value: emptyCustomerStatsExample },
  })
  @ApiForbidden(...READ_403)
  stats(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.admin.getStats();
  }

  @Get('signups')
  @ApiOperation({
    summary: 'Sign up Rate chart',
    description:
      'Sign-ups per day of this week or month, or per month of this year (Lagos time). Every day or month is listed, with 0 where there were none. Customers deleted since still count.',
  })
  @ApiOk('The chart points', customerSignupsExample)
  @ApiBadRequest(
    'period must be one of the following values: week, month, year',
  )
  @ApiForbidden(...READ_403)
  signups(@Token() token: TokenDto, @Query() dto: SignupChartDto) {
    this.requireAdmin(token);
    return this.admin.getSignups(dto.period);
  }

  @Get('reasons')
  @ApiOperation({
    summary: 'Reasons for deactivation (dropdown)',
    description:
      'Send value as reason to PATCH /customers/admins/{id}/deactivate. CUSTOM (needsNote) opens the text box: send what is typed as note.',
  })
  @ApiOk('The reasons', DEACTIVATION_REASONS)
  @ApiForbidden(...READ_403)
  reasons(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return DEACTIVATION_REASONS;
  }

  @Get()
  @ApiOperation({
    summary: 'The Customers table (paged)',
    description:
      'Newest first. Columns: name (Customer Name, null if never set), email, phoneNumber, totalBookings (every booking, any status), dateJoined, status (ACTIVE shows Active, DEACTIVATED shows Deactivated, AWAITING_EMAIL_VERIFICATION is a customer who has not verified their email yet). Eye: GET /customers/admins/{customerId}. Search: name, email or phone. Filter: status, and date joined (range, or from/to). Deleted customers are not listed. count 0 with no filters is the empty state.',
  })
  @ApiOkExamples('One page of customers', {
    filled: { summary: 'A page', value: customerListExample },
    empty: { summary: 'No customers yet', value: emptyCustomerListExample },
  })
  @ApiBadRequest(
    'from must be on or before to',
    'status must be one of the following values: ACTIVE, DEACTIVATED, AWAITING_EMAIL_VERIFICATION',
    RANGE_ERROR,
    ...PAGE_ERRORS,
  )
  @ApiForbidden(...READ_403)
  list(@Token() token: TokenDto, @Query() dto: CustomerListDto) {
    this.requireAdmin(token);
    return this.admin.list(dto);
  }

  @Get('export')
  @ApiOperation({
    summary: 'Export CSV (Export Customer List > Download)',
    description:
      "A CSV with Customer ID, First Name, Last Name, Email Address, Phone Number, Total Bookings, Total Spend (naira paid minus refunds), Account Status and Date Joined (Lagos day). Up to 10,000 rows, newest first; deleted customers are left out.\n\n- Customer: All Customers sends no search; Customers matching current filters sends the table's search (and filters).\n- Date joined: range=all, last7days or last30days; Custom sends from and to (YYYY-MM-DD).\n- Account status: status=ACTIVE or DEACTIVATED (leave out for all).\n\nCells that start with +, -, = or @ (such as phone numbers) begin with an apostrophe, so spreadsheet apps show them as text and do not run them as formulas.",
  })
  @ApiProduces('text/csv')
  @ApiOkResponse({
    description:
      'The CSV file. Headers: Content-Type text/csv; charset=utf-8, and Content-Disposition attachment; filename="customers-YYYYMMDD.csv" (the Lagos date of the download). An empty result is the header row only.',
    headers: {
      'Content-Disposition': {
        description: 'attachment; filename="customers-20261221.csv"',
        schema: { type: 'string' },
      },
    },
    content: {
      'text/csv': { schema: { type: 'string' }, example: customerCsvExample },
    },
  })
  @ApiBadRequest(
    'from must be on or before to',
    'status must be one of the following values: ACTIVE, DEACTIVATED, AWAITING_EMAIL_VERIFICATION',
    RANGE_ERROR,
  )
  @ApiForbidden(...READ_403)
  async export(@Token() token: TokenDto, @Query() dto: CustomerFilterDto) {
    this.requireAdmin(token);
    const csv = await this.admin.exportCsv(dto);
    return new StreamableFile(Buffer.from(csv.content, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${csv.filename}"`,
    });
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Manage > Edit details',
    description:
      'Send only what changed: fullName, email, phoneNumber. Unknown fields are rejected. A new email must not be used by another account (409); it is saved in lower case, and the customer logs in with it from then on. Returns the customer.',
  })
  @ApiParam(CUSTOMER_ID_PARAM)
  @ApiBody({
    type: AdminUpdateCustomerDto,
    examples: {
      all: {
        summary: 'Save changes with every field',
        value: {
          fullName: 'John Shawn',
          email: 'johnshawn@example.com',
          phoneNumber: '+2348084743645',
        },
      },
      name: { summary: 'Only the name', value: { fullName: 'John Shawn' } },
    },
  })
  @ApiOk('The customer after the edit', customerViewExample)
  @ApiBadRequest(
    'email must be an email',
    'phoneNumber must be a phone number, like +2348084743645',
    'fullName must not be blank',
    'property status should not exist',
  )
  @ApiNotFound('Customer not found')
  @ApiConflict('Another account already uses this email')
  @ApiForbidden(...WRITE_403)
  update(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body(strictBody) dto: AdminUpdateCustomerDto,
  ) {
    this.requireAdmin(token);
    return this.admin.update(id, dto, token.identifier);
  }

  @Patch(':id/deactivate')
  @ApiOperation({
    summary: 'Manage > Deactivate Account',
    description:
      'Body: reason (from GET /customers/admins/reasons) and note (required for CUSTOM). The customer is logged out everywhere and cannot log in ("This account has been deactivated") until an admin activates the account again. Bookings and payment history are kept. The customer gets an email with the reason. Returns the customer with status DEACTIVATED.',
  })
  @ApiParam(CUSTOMER_ID_PARAM)
  @ApiBody({
    type: DeactivateCustomerDto,
    examples: {
      preset: {
        summary: 'A reason from the list',
        value: { reason: 'POLICY_VIOLATION' },
      },
      custom: {
        summary: 'Custom: the typed reason in note',
        value: { reason: 'CUSTOM', note: 'Duplicate account' },
      },
    },
  })
  @ApiOkExamples('The customer, now deactivated', {
    preset: {
      summary: 'A reason from the list',
      value: customerDeactivatedExample,
    },
    custom: { summary: 'Custom', value: customerCustomDeactivatedExample },
  })
  @ApiBadRequest(
    'This account is already deactivated',
    'Write a reason for deactivation',
    'reason must be one of the following values: CUSTOMER_REQUESTED, POLICY_VIOLATION, INACTIVE_ACCOUNT, CUSTOM',
  )
  @ApiNotFound('Customer not found')
  @ApiForbidden(...WRITE_403)
  deactivate(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body(strictBody) dto: DeactivateCustomerDto,
  ) {
    this.requireAdmin(token);
    return this.admin.deactivate(id, dto, token.identifier);
  }

  @Patch(':id/reactivate')
  @ApiOperation({
    summary: 'Manage > Activate Account',
    description:
      'For a deactivated customer. The account goes back to how it was: ACTIVE, or AWAITING_EMAIL_VERIFICATION if they had never verified their email. The customer gets an email saying they can log in again. No body.',
  })
  @ApiParam(CUSTOMER_ID_PARAM)
  @ApiOkExamples('The customer after activation', {
    active: { summary: 'Was active before', value: customerViewExample },
    unverified: {
      summary: 'Had never verified their email',
      value: customerReactivatedUnverifiedExample,
    },
  })
  @ApiBadRequest('This account is not deactivated')
  @ApiNotFound('Customer not found')
  @ApiForbidden(...WRITE_403)
  reactivate(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.admin.reactivate(id, token.identifier);
  }

  @Get(':id/nudge')
  @ApiOperation({
    summary: 'Manage > Nudge Customer (open the modal)',
    description:
      'What to show before sending. canNudge is false while the account is deactivated or for 24 hours after the last nudge (cannotNudgeReason says which; nextNudgeAt is when the next one is allowed). Each reason has available and unavailableReason: grey out the ones that do not fit this customer. suggested is the reason to preselect: VERIFY_EMAIL for a customer who has not verified their email, COMPLETE_PAYMENT when they have unpaid bookings (unpaidBookings), else BOOK_BILLBOARD. CUSTOM (needsMessage) opens the message box. lastNudge and nudgeCount show the history.',
  })
  @ApiParam(CUSTOMER_ID_PARAM)
  @ApiOkExamples('The nudge options', {
    active: {
      summary: 'Active, with unpaid bookings',
      value: customerNudgeOptionsExample,
    },
    unverified: {
      summary: 'Has not verified their email',
      value: customerNudgeOptionsUnverifiedExample,
    },
    wait: {
      summary: 'Nudged in the last 24 hours',
      value: customerNudgeOptionsWaitExample,
    },
    deactivated: {
      summary: 'Deactivated (activate first)',
      value: customerNudgeOptionsDeactivatedExample,
    },
  })
  @ApiNotFound('Customer not found')
  @ApiForbidden(...READ_403)
  nudgeOptions(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.admin.nudgeOptions(id);
  }

  @Post(':id/nudge')
  @ApiOperation({
    summary: 'Manage > Nudge Customer (send)',
    description:
      'Emails the customer once. Body: reason and an optional message (required for CUSTOM, up to 500 characters), shown in the email as a note from the VAAD team. Unknown fields are rejected.\n\n- VERIFY_EMAIL: only for a customer who has not verified their email. Sends a new verify link (24 hours) to {FRONTEND_USER_BASEURL}/auth/verify-email; earlier links stop working.\n- COMPLETE_PAYMENT: only when they have unpaid bookings (PENDING, CHECKING or RESERVED). Lists up to 5 by reference, with a Pay now button to {FRONTEND_USER_BASEURL}/bookings.\n- BOOK_BILLBOARD: a Browse billboards button to {FRONTEND_USER_BASEURL}/billboards. Not for unverified customers (they cannot log in yet).\n- CUSTOM: the message only.\n\nOne nudge per customer every 24 hours, whatever the reason (Watch Board nudges are counted separately). Not for deactivated or deleted customers. Recorded in the activity log as Customer nudged. Returns when the next nudge is allowed.',
  })
  @ApiParam(CUSTOMER_ID_PARAM)
  @ApiBody({
    type: NudgeCustomerDto,
    examples: {
      payment: {
        summary: 'Finish paying, with a note',
        value: {
          reason: 'COMPLETE_PAYMENT',
          message: 'Your Lekki board is still held for you until Friday.',
        },
      },
      verify: { summary: 'Verify email', value: { reason: 'VERIFY_EMAIL' } },
      book: {
        summary: 'Book a billboard',
        value: { reason: 'BOOK_BILLBOARD' },
      },
      custom: {
        summary: 'Custom message',
        value: {
          reason: 'CUSTOM',
          message:
            'We have new LED boards on Admiralty Way. Reply if you want a quote.',
        },
      },
    },
  })
  @ApiCreatedExamples('The email is on its way', {
    payment: { summary: 'Finish paying', value: customerNudgedExample },
    verify: { summary: 'Verify email', value: customerNudgedVerifyExample },
    custom: { summary: 'Custom message', value: customerNudgedCustomExample },
  })
  @ApiBadRequest(
    'This customer was nudged in the last 24 hours',
    'Activate this account before nudging the customer',
    'This customer has already verified their email',
    'This customer has not verified their email yet. Nudge them to verify it first',
    'This customer has no unpaid bookings',
    'Write a message for the customer',
    'message must be shorter than or equal to 500 characters',
    'reason must be one of the following values: VERIFY_EMAIL, COMPLETE_PAYMENT, BOOK_BILLBOARD, CUSTOM',
    'This customer was just nudged or changed by someone else. Reload and try again',
  )
  @ApiNotFound('Customer not found')
  @ApiForbidden(...WRITE_403)
  nudge(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body(strictBody) dto: NudgeCustomerDto,
  ) {
    this.requireAdmin(token);
    return this.admin.nudge(id, dto, token.identifier);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Manage > Delete Customer',
    description:
      'Removes the customer from the admin pages and logs them out; they cannot log in again. Refused with 409 while they have an unpaid or confirmed booking that has not ended. Their bookings and payments stay on the bookings and transactions pages, and GET /customers/admins/{id} still opens (with deletedAt set) from there. No body.',
  })
  @ApiParam(CUSTOMER_ID_PARAM)
  @ApiOk('Deleted', customerDeletedExample)
  @ApiNotFound('Customer not found')
  @ApiConflict(
    'This customer has active or upcoming bookings. Cancel them or wait until they end before deleting the customer.',
  )
  @ApiForbidden(...WRITE_403)
  remove(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.admin.remove(id, token.identifier);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Details: Customer Information',
    description:
      'The details page: the left card (name, status) and Customer Information. Open it from the eye on the Customers table (customerId) or Manage > Customer Profile on a transaction (customer.id). deactivation is set while the account is deactivated (reason, reasonLabel, note, at); deletedAt is set for deleted customers, who can still be opened from their transactions. lastNudgedAt is when an admin last used Nudge Customer (null if never).\n\n- name: null if the customer has not set one.\n- dateJoined: when they signed up.\n- totalBookings: every booking, any status.\n- totalSpend: what they paid minus refunds, in naira (orders whose payment is COMPLETED; fully refunded orders count 0). Payments made before the transactions module are included.\n- activeCampaigns: bookings deployed LIVE now.\n\nThe two tables load separately: GET .../bookings and GET .../payments.',
  })
  @ApiParam(HISTORY_ID_PARAM)
  @ApiOkExamples('The customer and their totals', {
    active: { summary: 'Active', value: customerProfileExample },
    deactivated: {
      summary: 'Deactivated (Manage shows Activate Account)',
      value: customerProfileDeactivatedExample,
    },
    deleted: {
      summary: 'Deleted (opened from a transaction)',
      value: customerProfileDeletedExample,
    },
  })
  @ApiNotFound('Customer not found')
  @ApiForbidden(...READ_403)
  getProfile(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.service.getProfile(id);
  }

  @Get(':id/bookings')
  @ApiOperation({
    summary: 'Details: Booking history',
    description:
      'Newest first, 5 a page by default (the Show dropdown sets limit).\n\n- Booking ID: reference.\n- Billboard: billboard.name (null if the board was deleted).\n- Campaign Period: startDate to endDate (endDate worked out from durationInMonths if not saved).\n- Status: show deploymentStatus once set (AWAITING_DEPLOYMENT, DISPATCH_TO_SITE, INSTALLATION_ONGOING, LIVE, MONITORING, COMPLETED), else bookingStatus (PENDING, CHECKING, RESERVED, CONFIRMED, CANCELLED).\n- Eye: GET /orders/admins/bookings/{bookingId}.',
  })
  @ApiParam(HISTORY_ID_PARAM)
  @ApiOk('One page of bookings', customerBookingsExample)
  @ApiBadRequest(
    'limit must not be less than 1',
    'limit must not be greater than 100',
    'page must be an integer number',
  )
  @ApiNotFound('Customer not found')
  @ApiForbidden(...READ_403)
  getBookings(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Query() query: CustomerPageDto,
  ) {
    this.requireAdmin(token);
    return this.service.getBookings(id, query);
  }

  @Get(':id/payments')
  @ApiOperation({
    summary: 'Details: Payment history',
    description:
      'Newest first, 5 a page by default (the Show dropdown sets limit). Only Paystack payments made since the transactions module was added are listed.\n\n- Transaction ID: reference.\n- Amount: naira.\n- Date: when it was paid, else when the payment link was made.\n- Status: PAID, PENDING or FAILED. When refundStatus is set (REFUND_PENDING, PARTIALLY_REFUNDED, REFUNDED) show that instead of Paid.\n- Eye: GET /transactions/admins/{transactionId}.',
  })
  @ApiParam(HISTORY_ID_PARAM)
  @ApiOk('One page of payments', customerPaymentsExample)
  @ApiBadRequest(
    'limit must not be less than 1',
    'limit must not be greater than 100',
    'page must be an integer number',
  )
  @ApiNotFound('Customer not found')
  @ApiForbidden(...READ_403)
  getPayments(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Query() query: CustomerPageDto,
  ) {
    this.requireAdmin(token);
    return this.service.getPayments(id, query);
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
