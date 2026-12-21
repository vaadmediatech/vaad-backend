import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAdminAuth,
  ApiBadRequest,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
  ApiPaymentErrors,
} from '@app/util/swagger/api-docs.decorators';
import {
  refundExamples,
  transactionDetailsExample,
  transactionPageExample,
  transactionStatsExample,
} from '../docs/transaction.examples';
import {
  RefundDto,
  TransactionFilterDto,
  TransactionListDto,
} from '../dto/transaction.dto';
import { AdminTransactionService } from '../service/admin-transaction.service';
import { RefundService } from '../service/refund.service';

@ApiTags('Admin Transactions')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.TRANSACTIONS)
@Controller('transactions/admins')
export class AdminTransactionController {
  constructor(
    private readonly service: AdminTransactionService,
    private readonly refundService: RefundService,
  ) {}

  @Get('stats')
  @ApiOperation({
    summary: 'Transactions page cards',
    description:
      'Total Revenue (paid transactions minus processed refunds, naira), Successful, Pending and Failed payments. Each is { value, lastWeekValue, changePercent }, changePercent null when last week was 0.',
  })
  @ApiOk('The four cards', transactionStatsExample)
  getStats(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.service.getStats();
  }

  @Get()
  @ApiOperation({
    summary: 'All Transactions table',
    description:
      'Newest first. search matches Transaction ID, payment reference, customer name or email. Filter: status, method, and a date range (range preset, or from/to). method is null until Paystack says how the customer paid. date is when it was paid, else when the link was made. refundStatus is null, REFUND_PENDING, PARTIALLY_REFUNDED or REFUNDED.',
  })
  @ApiOk('One page of transactions', transactionPageExample)
  @ApiBadRequest()
  list(@Token() token: TokenDto, @Query() filter: TransactionListDto) {
    this.requireAdmin(token);
    return this.service.list(filter);
  }

  @Get('export')
  @ApiOperation({
    summary: 'Export CSV (Export Transactions > Download)',
    description:
      'Downloads a CSV with Transaction ID, Customer Name, Booking ID, Amount, Payment Method, Payment Reference, Payment Status and Transaction Date (Lagos time). Date range: range=all|last7days|last30days, or from/to for Custom; status and method as in the dialog; search too. Up to 10,000 rows, newest first. Several bookings in one payment are joined with "; ".',
  })
  @ApiProduces('text/csv')
  @ApiOkResponse({
    description: 'The CSV file (Content-Disposition: attachment)',
    content: {
      'text/csv': {
        schema: { type: 'string' },
        example:
          'Transaction ID,Customer Name,Booking ID,Amount,Payment Method,Payment Reference,Payment Status,Transaction Date\r\nTXN-8K2M4Q1Z,Ada Obi,ORD-DW16KXX7D7ABGO,352500,Card,INV-37I55TK54MD2BZ,Paid,2026-12-15 10:42\r\n',
      },
    },
  })
  @ApiBadRequest()
  async export(
    @Token() token: TokenDto,
    @Query() filter: TransactionFilterDto,
  ) {
    this.requireAdmin(token);
    const csv = await this.service.exportCsv(filter);
    return new StreamableFile(Buffer.from(csv.content, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${csv.filename}"`,
    });
  }

  @Post(':id/refund')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Initiate Refund (Manage menu)',
    description:
      'Sends a refund to Paystack. Omit amount for a full refund, or send part of what is left (refundableAmount on the details). Refunding everything left cancels the order\u2019s bookings, freeing the boards. Paystack refunds take time: the refund starts PENDING (refundStatus REFUND_PENDING) and becomes PROCESSED or FAILED by webhook, or with POST /transactions/admins/{id}/refund/check. Returns the transaction details. Only PAID transactions; one refund at a time; not once a campaign is COMPLETED.',
  })
  @ApiParam({ name: 'id', description: 'transactionId from the table' })
  @ApiOkExamples('The transaction details after the refund', refundExamples)
  @ApiBadRequest(
    'Only paid transactions can be refunded',
    'A refund for this payment is already in progress',
    'This payment has already been fully refunded',
    'You can refund at most ₦176,250',
    'Payments for completed campaigns cannot be refunded',
    'This payment was just changed by someone else. Reload and try again',
  )
  @ApiNotFound('Transaction not found')
  @ApiPaymentErrors()
  async refund(
    @Token() token: TokenDto,
    @Param('id') id: string,
    @Body() body: RefundDto,
  ) {
    this.requireAdmin(token);
    await this.refundService.initiate(id, body, token.identifier);
    return this.service.getOne(id);
  }

  @Post(':id/refund/check')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Check a pending refund with Paystack',
    description:
      'Asks Paystack whether the refund in progress has gone through, and updates it. Use it when the webhook cannot reach the server (e.g. local development). Does nothing when no refund is pending. Returns the transaction details.',
  })
  @ApiParam({ name: 'id', description: 'transactionId from the table' })
  @ApiOkExamples('The transaction details', refundExamples)
  @ApiBadRequest('This refund has not reached Paystack yet. Try again shortly')
  @ApiNotFound('Transaction not found')
  @ApiPaymentErrors()
  async checkRefund(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    await this.refundService.check(id);
    return this.service.getOne(id);
  }

  // Keep last: ':id' would otherwise catch /stats and /export.
  @Get(':id')
  @ApiOperation({
    summary: 'Transaction details (eye icon)',
    description:
      'Customer Information, Transaction Details and Associated Booking. Use it for the receipt too. customer.id opens Customer Profile (GET /customers/admins/{customer.id}). canRefund enables Initiate Refund; refundableAmount is the most that can still be refunded; refunds lists every refund with its status.',
  })
  @ApiParam({ name: 'id', description: 'transactionId from the table' })
  @ApiOk('The transaction', transactionDetailsExample)
  @ApiNotFound('Transaction not found')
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
