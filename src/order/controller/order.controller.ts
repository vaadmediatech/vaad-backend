import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { OrderService } from '../service/order.service';
import {
  BookingSummaryDTO,
  CreateOrderPaymentDTO,
  PaymentUrlsDTO,
} from '../dto/order.dto';
import { ApiOperation, ApiTags, ApiParam } from '@nestjs/swagger';
import {
  ApiAuth,
  ApiOk,
  ApiCreatedExamples,
  ApiBadRequest,
  ApiNotFound,
  ApiPaymentErrors,
} from '@app/util/swagger/api-docs.decorators';
import {
  bookingSummaryExample,
  orderExample,
  payLaterOrdersExample,
  payNowOrderExample,
  resumePaymentExample,
} from '../docs/order.examples';

@ApiTags('Orders')
@ApiAuth()
@Controller('orders')
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Get('/pay-later')
  @ApiOperation({
    summary: 'My saved Pay Later orders',
    description:
      'Returns { orders }. documents are signed links that work for 1 hour.',
  })
  @ApiOk(
    'Newest first. bookings[].billboard is the board id here.',
    payLaterOrdersExample,
  )
  async getPayLaterOrders(@Token() { identifier }: TokenDto) {
    return { orders: await this.orderService.getPayLaterOrders(identifier) };
  }

  /**
   * Booking Summary page: lines, subtotal, service fee, VAT and total for
   * the boards sent (the cart's items, or the one board from Book Now).
   */
  @Post('/summary')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Booking Summary page',
    description:
      'Prices the boards sent (from the cart, or one board from Book Now) without saving anything. Returns { count, items: [{ billboardId, name, mediaType, location, photo, startDate, endDate, durationInMonths, pricePerMonth, amount }], subtotal, serviceFee, serviceFeePaidBy, absorbedServiceFee, vat, total }. subtotal = sum of pricePerMonth x durationInMonths; serviceFee = the checkout fee set on Settings > Payment & Checkout Fees (a percentage of subtotal, capped at the maximum fee if set, or a fixed amount; 0 when the fee is off or the platform absorbs it: serviceFeePaidBy PLATFORM, absorbedServiceFee shows it); vat = 7.5% of subtotal; total = subtotal + serviceFee + vat. Show the Service fee row only when serviceFee > 0. 400 if a board is repeated, not bookable, has no or a past start date, or is already confirmed for overlapping dates. 404 if a board does not exist.',
  })
  @ApiOk('Prices only; nothing is saved', bookingSummaryExample)
  @ApiBadRequest(
    'Each board can only be booked once',
    '98 Sheet: This board is not available yet',
    'Pick a start date for 98 Sheet',
    '98 Sheet: start date cannot be in the past',
    '98 Sheet is already booked until 2027-07-31. Pick a later start date',
  )
  @ApiNotFound('Billboard not found')
  getBookingSummary(@Body() { orderItems }: BookingSummaryDTO) {
    return this.orderService.getBookingSummary(orderItems);
  }

  @Get('/:id')
  @ApiOperation({
    summary: 'One of my orders',
    description:
      "With its bookings and their boards. documents are signed links that work for 1 hour. 404 if it is not the signed-in customer's.",
  })
  @ApiParam({
    name: 'id',
    description: 'Order id (_id from booking or Pay Later)',
  })
  @ApiOk(
    'The order; bookings[].billboard has mediaType, productType, locationAddress, city, state',
    orderExample,
  )
  @ApiBadRequest('Invalid order ID')
  @ApiNotFound('Order not found')
  getOrderById(@Param('id') id: string, @Token() { identifier }: TokenDto) {
    return this.orderService.getOrderById(id, identifier);
  }

  /**
   * Resume & Pay for a saved Pay Later booking: checks the boards are still
   * free for its dates, then returns a fresh Paystack paymentLink.
   */
  @Post('/:id/pay')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Resume & Pay for a Pay Later order',
    description:
      'Re-checks that the boards are still free, then returns { paymentLink, paymentReference } for Paystack and saves a PENDING transaction (an older unpaid link for this order is marked FAILED). Send redirect_url (where Paystack returns the customer after paying) and cancel_url (where Cancel on the checkout page goes); both must be pages on our frontends, else 400. After paying, call GET /payments/verify?reference=<paymentReference>. 400 if already paid or a booking can no longer be paid (confirmed elsewhere or cancelled). 404 if not found. 503 if Paystack keys are not set.',
  })
  @ApiParam({ name: 'id', description: 'Order id of a saved Pay Later order' })
  @ApiOk('Send the customer to paymentLink', resumePaymentExample)
  @ApiBadRequest(
    'This booking is already paid',
    'This booking can no longer be paid',
    ...[
      '98 Sheet: This board is not available yet',
      'Pick a start date for 98 Sheet',
      '98 Sheet: start date cannot be in the past',
      '98 Sheet is already booked until 2027-07-31. Pick a later start date',
    ],
  )
  @ApiNotFound('Order not found')
  @ApiPaymentErrors()
  resumePayment(
    @Param('id') id: string,
    @Body() urls: PaymentUrlsDTO,
    @Token() { identifier, data }: TokenDto,
  ) {
    return this.orderService.resumePayment(id, identifier, data.email, urls);
  }

  @Post('/initiate-payments')
  @ApiOperation({
    summary: 'Book: save the order (Pay Later or Pay Now)',
    description:
      'Runs the same checks as /orders/summary, saves the order and one booking per board (status PENDING), and removes those boards from the cart. Pay Now also returns paymentLink and paymentReference and saves a PENDING transaction; send redirect_url and cancel_url so Paystack knows where to send the customer after paying or cancelling (pages on our frontends, else 400; Pay Later ignores them). A Pay Later booking stays Awaiting payment: the team cannot confirm it or start its campaign until it is paid with POST /orders/{id}/pay. After paying, call GET /payments/verify?reference=<paymentReference>. totalAmount = subtotal + serviceFee (the checkout fee, as on /orders/summary; kept with the order, so later fee changes do not alter it) + vat (7.5% of subtotal). Returns the order with subtotal, serviceFee, vat, totalAmount and its bookings; documents are signed links that work for 1 hour.',
  })
  @ApiCreatedExamples(
    'The saved order. Pay Now also has paymentLink: send the customer there.',
    {
      payLater: { summary: 'paymentType PAY_LATER', value: orderExample },
      payNow: {
        summary: 'paymentType CONFIRMED (pay now)',
        value: payNowOrderExample,
      },
    },
  )
  @ApiBadRequest(
    'Each board can only be booked once',
    '98 Sheet: This board is not available yet',
    'Pick a start date for 98 Sheet',
    '98 Sheet: start date cannot be in the past',
    '98 Sheet is already booked until 2027-07-31. Pick a later start date',
    'You must accept the terms and conditions',
  )
  @ApiNotFound('Billboard not found')
  @ApiPaymentErrors()
  initiateOrderPayment(
    @Body() createOrderDto: CreateOrderPaymentDTO,
    @Token() { identifier, data }: TokenDto,
  ) {
    return this.orderService.initiateOrderPayment(
      identifier,
      createOrderDto,
      data.email,
    );
  }
}
