import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAuth,
  ApiBadRequest,
  ApiCreated,
  ApiForbidden,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { CUSTOMER_CANCELLATION_REASONS } from 'src/order/enum/order.enum';
import {
  CONFIRMED_CANCEL_BY_SUPPORT,
  RENEWAL_ALREADY_REQUESTED,
  RENEWAL_NEEDS_CONFIRMED,
} from 'src/order/service/order.service';
import {
  userBookingCancelledExample,
  userBookingConfirmedExample,
  userBookingDetailsExample,
  userBookingEmptyListExample,
  userBookingListExample,
  userBookingReportExample,
  userBookingStatsEmptyExample,
  userBookingStatsExample,
  userBookingTrackEmptyExample,
  userBookingTrackExample,
  userPendingRenewalExample,
  userRenewalEstimateExample,
  userRenewalRequestExample,
} from '../docs/user-booking.examples';
import {
  CancelMyBookingDto,
  RenewalPeriodDto,
  UserBookingFilterDto,
} from '../dto/user-booking.dto';
import { UserBookingService } from '../service/user-booking.service';

const BOOKING_PARAM = {
  name: 'id',
  description: 'bookingId from All Bookings',
  example: '6b3f2a1c9e1d4a3b2c1d0f30',
};

/** The customer's My Bookings page. */
@ApiTags('My Bookings')
@ApiAuth()
@ApiForbidden('Customer access required')
@Controller('bookings/me')
export class UserBookingController {
  constructor(private readonly service: UserBookingService) {}

  @Get('stats')
  @ApiOperation({
    summary: 'My Bookings cards',
    description:
      'totalBookings: every booking. pendingConfirmation: not confirmed yet (PENDING, CHECKING, RESERVED). confirmed: CONFIRMED. cancelled: CANCELLED. All 0 is the empty state ("Your Bookings Will Appear Here").',
  })
  @ApiOkExamples('The four cards', {
    some: { summary: 'With bookings', value: userBookingStatsExample },
    empty: { summary: 'No bookings yet', value: userBookingStatsEmptyExample },
  })
  getStats(@Token() token: TokenDto) {
    return this.service.getStats(this.customerId(token));
  }

  @Get()
  @ApiOperation({
    summary: 'All Bookings table',
    description:
      'The customer\'s bookings, newest first, paged. Columns: Product Name (productName), Media Type (mediaType with size underneath), Booking Amount (amount), Expires in (expiresInDays: "3 days to go"; 0 once ended), Payment status (paymentStatus: PAID, AWAITING_PAYMENT, REFUNDED), Booking Status (bookingStatus: PENDING and CHECKING show Pending, then Reserved, Confirmed, Cancelled; the design shows "-" while paymentStatus is AWAITING_PAYMENT), Action eye: GET /bookings/me/{bookingId}. Filter: status, paymentStatus, mediaType, from/to (requested date); search matches booking ID, product, media type, brand and location.',
  })
  @ApiOkExamples('One page of bookings', {
    some: { summary: 'Bookings', value: userBookingListExample },
    empty: {
      summary: 'Your Bookings Will Appear Here',
      value: userBookingEmptyListExample,
    },
  })
  @ApiBadRequest('from must be on or before to')
  list(@Token() token: TokenDto, @Query() filter: UserBookingFilterDto) {
    return this.service.list(this.customerId(token), filter);
  }

  @Get('cancellation-reasons')
  @ApiOperation({
    summary: 'Cancel Booking > Reason for cancellation (the dropdown)',
    description:
      'Send value as reason to PATCH /bookings/me/{id}/cancel. CUSTOM (needsNote) opens the text box: send what is typed as note.',
  })
  @ApiOk('The reasons', CUSTOMER_CANCELLATION_REASONS)
  cancellationReasons(@Token() token: TokenDto) {
    this.customerId(token);
    return this.service.cancellationReasons();
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Booking Details',
    description:
      'Header: reference and the bookingStatus pill; the banner follows bookingStatus (PENDING/CHECKING: request submitted, RESERVED: on reserve, CONFIRMED: confirmed, CANCELLED: cancelled).\n\n- Booking Information: Booking ID (reference), Payment Status (paymentStatus), Date Requested (requestedAt), Campaign Status (campaign.label: Not Live, Live, Expired, Cancelled), Campaign Start / Ends (campaign.startDate / endDate; show "Not started yet" and "--" while campaign.status is NOT_LIVE; liveAt and endedAt are when it actually went live and ended).\n- Cancellation Information (only when cancelled): cancellation.cancelledAt, cancelledBy (ADMIN shows Admin, CUSTOMER shows You), reasonLabel (the written reason, else the reason chosen; null shows "---").\n- Brand Information: brand.brandName, industry, campaignObjective, artworks (signed Preview links for 1 hour, with name and size in bytes), additionalInfo (null shows N/A).\n- Billboard Information: billboard.productName, mediaType, location; View Board opens GET /billboards/{billboard.billboardId}.\n- Payment Information: payment.subtotal, discount, serviceFee (show when > 0), vat, totalAmount, status, method, transactionId.\n\nManage menu: show or disable each item with actions: Track Campaign (canTrack: GET /bookings/me/{id}/tracker), Campaign Report (canViewReport, from Live on: GET /bookings/me/{id}/report), Renew Campaign (canRenew: opens GET /bookings/me/{id}/renewal, then POST /bookings/me/{id}/renewal; renewWith has the board, start date and months), View Board (canViewBoard), Cancel Booking (canCancel: PATCH /bookings/me/{id}/cancel). canPay: unpaid and still payable (POST /orders/{payment.orderId}/pay; invoice at GET /dashboard/me/invoices/{payment.orderId}). 404 for another customer\'s booking.',
  })
  @ApiParam(BOOKING_PARAM)
  @ApiOkExamples('The booking', {
    pending: { summary: 'Pending', value: userBookingDetailsExample },
    confirmed: {
      summary: 'Confirmed and live',
      value: userBookingConfirmedExample,
    },
    cancelled: { summary: 'Cancelled', value: userBookingCancelledExample },
  })
  @ApiNotFound('Booking not found')
  getOne(@Token() token: TokenDto, @Param('id') id: string) {
    return this.service.getOne(this.customerId(token), id);
  }

  @Get(':id/tracker')
  @ApiOperation({
    summary: 'Manage > Track Campaign',
    description:
      'Campaign deployment tracker: the six stages (Production Ongoing, Dispatch to site, Installation Ongoing, Live, Monitoring / Compliance, Expired). Each row: state COMPLETED (tick and the Completed chip), CURRENT (the coloured dot) or UPCOMING (greyed); date is when it was reached, expectedDate the planned date to show on greyed rows (the campaign start for stages up to Monitoring, the end date for Expired). progress.step of progress.total. available false (stages empty) is "Deployment tracking not available yet" (not confirmed, or production not started). canViewReport turns the View report button on (from Live on: GET /bookings/me/{id}/report). canRenew shows Renew Campaign: open GET /bookings/me/{id}/renewal (estimate) and submit with POST /bookings/me/{id}/renewal; renewWith has the board, start date and months.',
  })
  @ApiParam(BOOKING_PARAM)
  @ApiOkExamples('The tracker', {
    live: { summary: 'Live', value: userBookingTrackExample },
    notYet: {
      summary: 'Deployment tracking not available yet',
      value: userBookingTrackEmptyExample,
    },
  })
  @ApiNotFound('Booking not found')
  track(@Token() token: TokenDto, @Param('id') id: string) {
    return this.service.track(this.customerId(token), id);
  }

  @Get(':id/report')
  @ApiOperation({
    summary: 'Manage > Campaign Report',
    description:
      'Campaign Images: the photos the VAAD team took of the live board, oldest first. Each: url (show it; signed, 1 hour), downloadUrl (the download button: saves the file as {reference}-{n}.jpg; also 1 hour), label (the tag on the photo, e.g. "Digital Billboard - Static"), caption (the team\'s note, else "Your campaign is now live. Here are the latest images from the billboard locations."). available is true from Live on; images is empty until the team adds photos. campaign holds the booking period, booking date, stage, board type and location.',
  })
  @ApiParam(BOOKING_PARAM)
  @ApiOk('The report', userBookingReportExample)
  @ApiNotFound('Booking not found')
  report(@Token() token: TokenDto, @Param('id') id: string) {
    return this.service.report(this.customerId(token), id);
  }

  @Patch(':id/cancel')
  @ApiOperation({
    summary: 'Manage > Cancel Booking',
    description:
      "Cancels the customer's booking while it is not confirmed yet (PENDING, CHECKING, RESERVED; actions.canCancel). Body: reason (value from GET /bookings/me/cancellation-reasons) and note (required for CUSTOM: what was typed, up to 500 characters). Final: the board is freed for those dates, the VAAD team is notified, and Cancellation Information shows Cancelled By: You. A paid order is not refunded automatically: the team handles the refund. A confirmed booking cannot be cancelled here (400; contact support). Returns the updated details.",
  })
  @ApiParam(BOOKING_PARAM)
  @ApiOk('The cancelled booking', {
    ...userBookingCancelledExample,
    cancellation: {
      cancelledAt: '2026-11-01T10:00:00.000Z',
      cancelledBy: 'CUSTOMER',
      reason: 'TIMELINE_CHANGED',
      reasonLabel: 'The campaign timeline has changed',
      note: null,
    },
  })
  @ApiBadRequest(
    'This booking is already cancelled',
    CONFIRMED_CANCEL_BY_SUPPORT,
    'Select a reason for cancellation',
    'Write a reason for cancellation',
    'note must be shorter than or equal to 500 characters',
  )
  @ApiNotFound('Booking not found')
  cancel(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() body: CancelMyBookingDto,
  ) {
    return this.service.cancel(this.customerId(token), id, body);
  }

  @Get(':id/renewal')
  @ApiOperation({
    summary: 'Renew Campaign page (card and Renewal Cost Estimate)',
    description:
      'For a confirmed campaign (actions.canRenew). Send durationInMonths as picked in Select Renewal Period (periodOptions: 1, 2, 3, 6 Months; Custom: any whole number up to maxDurationInMonths) and refetch when it changes. board: the card (photo, name, mediaType and size, pricePerMonth); expiresInDays: the "Expires in 14 days" pill; currentEndDate. renewal: the new dates (from the day the campaign ends, or today if it has ended). estimate: Campaign Rate (pricePerMonth), Renewal Duration, Estimated Subtotal (subtotal), serviceFee and vat (today\'s checkout fee and 7.5% VAT), Estimated Total (total). An estimate: the team confirms availability and cost. pendingRenewal: a renewal already asked for (then canSubmit is false; show it instead of the form).',
  })
  @ApiParam(BOOKING_PARAM)
  @ApiOkExamples('The renewal page', {
    form: { summary: '1 month', value: userRenewalEstimateExample },
    requested: {
      summary: 'Already requested',
      value: {
        ...userRenewalEstimateExample,
        pendingRenewal: userPendingRenewalExample,
        canSubmit: false,
      },
    },
  })
  @ApiBadRequest(
    RENEWAL_NEEDS_CONFIRMED,
    'durationInMonths must be a whole number of months',
    'durationInMonths must not be greater than 24',
  )
  @ApiNotFound('Booking not found', 'Billboard not found')
  renewalEstimate(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Query() query: RenewalPeriodDto,
  ) {
    return this.service.renewalEstimate(
      this.customerId(token),
      id,
      query.durationInMonths,
    );
  }

  @Post(':id/renewal')
  @ApiOperation({
    summary: 'Renew Campaign > Submit Renewal Request',
    description:
      'Books the same board again for durationInMonths from renewal.startDate, as a Pay Later order with this campaign\'s brand details and artwork. The new booking is PENDING and marked as a renewal (the admin Renewed Campaigns tab): the team checks availability with the media partner and confirms the dates and cost; the customer then pays with POST /orders/{orderId}/pay (it shows in Outstanding Payment and as Awaiting payment), after which it can be confirmed. Show "Renewal Request Submitted!" with Current End Date (currentEndDate) and Requested Duration (durationInMonths). 400 if the campaign is not confirmed, a renewal is already open, or the board is already booked for those dates.',
  })
  @ApiParam(BOOKING_PARAM)
  @ApiCreated('The renewal request', userRenewalRequestExample)
  @ApiBadRequest(
    RENEWAL_NEEDS_CONFIRMED,
    RENEWAL_ALREADY_REQUESTED,
    'Unipole is already booked until 2027-03-05. Pick a later start date',
    'Unipole: This board is not open for booking',
  )
  @ApiNotFound('Booking not found', 'Billboard not found')
  requestRenewal(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() body: RenewalPeriodDto,
  ) {
    return this.service.requestRenewal(
      this.customerId(token),
      token.data.email,
      id,
      body.durationInMonths,
    );
  }

  private customerId(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.USER) {
      throw new ForbiddenException('Customer access required');
    }
    return token.identifier;
  }
}
