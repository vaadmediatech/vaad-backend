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
  ApiOk,
} from '@app/util/swagger/api-docs.decorators';
import {
  customerBookingsExample,
  customerPaymentsExample,
  customerProfileExample,
} from '../docs/customer.examples';
import { CustomerPageDto } from '../dto/customer.dto';
import { CustomerService } from '../service/customer.service';

@ApiTags('Admin Customers')
@ApiAdminAuth()
@Controller('customers/admins')
export class AdminCustomerController {
  constructor(private readonly service: CustomerService) {}

  @Get(':id')
  @ApiOperation({
    summary: 'Customer Profile: Customer Information',
    description:
      'The top card of the Customer Profile page. Open it from Manage > Customer Profile on a transaction (customer.id).\n\n- name: null if the customer has not set one.\n- dateJoined: when they signed up.\n- totalBookings: every booking, any status.\n- totalSpend: what they paid minus refunds, in naira (orders whose payment is COMPLETED; fully refunded orders count 0). Payments made before the transactions module are included.\n- activeCampaigns: bookings deployed LIVE now.\n\nThe two tables load separately: GET .../bookings and GET .../payments.',
  })
  @ApiParam({
    name: 'id',
    description:
      'The customer id: the user _id (users collection), the same as userId on orders and user on bookings and transactions. Get it from customer.id on GET /transactions/admins or /transactions/admins/{id}. Admin and media partner ids give 404.',
    example: '6b0d5cf101f96dedc4985bdd',
  })
  @ApiOk('The customer and their totals', customerProfileExample)
  @ApiNotFound('Customer not found')
  getProfile(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.service.getProfile(id);
  }

  @Get(':id/bookings')
  @ApiOperation({
    summary: 'Customer Profile: Booking history',
    description:
      'Newest first, 5 a page by default (the Show dropdown sets limit).\n\n- Booking ID: reference.\n- Billboard: billboard.name (null if the board was deleted).\n- Campaign Period: startDate to endDate (endDate worked out from durationInMonths if not saved).\n- Status: show deploymentStatus once set (AWAITING_DEPLOYMENT, DISPATCH_TO_SITE, INSTALLATION_ONGOING, LIVE, COMPLETED), else bookingStatus (PENDING, CHECKING, RESERVED, CONFIRMED, CANCELLED).\n- Eye: GET /orders/admins/bookings/{bookingId}.',
  })
  @ApiParam({
    name: 'id',
    description:
      'The customer id: the user _id (users collection), the same as userId on orders and user on bookings and transactions. Get it from customer.id on GET /transactions/admins or /transactions/admins/{id}. Admin and media partner ids give 404.',
    example: '6b0d5cf101f96dedc4985bdd',
  })
  @ApiOk('One page of bookings', customerBookingsExample)
  @ApiBadRequest(
    'limit must not be less than 1',
    'limit must not be greater than 100',
    'page must be an integer number',
  )
  @ApiNotFound('Customer not found')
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
    summary: 'Customer Profile: Payment history',
    description:
      'Newest first, 5 a page by default (the Show dropdown sets limit). Only Paystack payments made since the transactions module was added are listed.\n\n- Transaction ID: reference.\n- Amount: naira.\n- Date: when it was paid, else when the payment link was made.\n- Status: PAID, PENDING or FAILED. When refundStatus is set (REFUND_PENDING, PARTIALLY_REFUNDED, REFUNDED) show that instead of Paid.\n- Eye: GET /transactions/admins/{transactionId}.',
  })
  @ApiParam({
    name: 'id',
    description:
      'The customer id: the user _id (users collection), the same as userId on orders and user on bookings and transactions. Get it from customer.id on GET /transactions/admins or /transactions/admins/{id}. Admin and media partner ids give 404.',
    example: '6b0d5cf101f96dedc4985bdd',
  })
  @ApiOk('One page of payments', customerPaymentsExample)
  @ApiBadRequest(
    'limit must not be less than 1',
    'limit must not be greater than 100',
    'page must be an integer number',
  )
  @ApiNotFound('Customer not found')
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
