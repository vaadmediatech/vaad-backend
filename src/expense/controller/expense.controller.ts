import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiPayloadTooLargeResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAdminAuth,
  ApiBadRequest,
  ApiCreated,
  ApiNotFound,
  ApiOk,
  ApiOkExamples,
} from '@app/util/swagger/api-docs.decorators';
import { FileService, MAX_RECEIPT_BYTES } from 'src/file/service/file.service';
import {
  expenseDetailsExample,
  expensePageExample,
  expenseStatsEmptyExample,
  expenseStatsExample,
  receiptUploadExample,
} from '../docs/expense.examples';
import { CreateExpenseDto, ExpenseFilterDto } from '../dto/expense.dto';
import { ExpenseService } from '../service/expense.service';

@ApiTags('Admin Expenses')
@ApiAdminAuth()
@AdminSection(AdminSectionEnum.TRANSACTIONS)
@Controller('expenses/admins')
export class ExpenseController {
  constructor(
    private readonly service: ExpenseService,
    private readonly fileService: FileService,
  ) {}

  @Get('stats')
  @ApiOperation({
    summary: 'Expenses page cards',
    description:
      'Total Expenses (naira) and Total transaction (how many expenses are recorded). Each is { value, lastWeekValue, changePercent }; changePercent is null when last week was 0. Deleted expenses are left out.',
  })
  @ApiOkExamples('The two cards', {
    some: { summary: 'With expenses', value: expenseStatsExample },
    empty: { summary: 'No expenses yet', value: expenseStatsEmptyExample },
  })
  getStats(@Token() token: TokenDto) {
    this.requireAdmin(token);
    return this.service.getStats();
  }

  @Get()
  @ApiOperation({
    summary: 'All Expenses table',
    description:
      'Newest payment date first. search matches Expense ID, title, vendor or payment reference. Filter by paymentMethod, mediaPartnerId and a date range (range preset, or from/to as Lagos days). An empty page means "No expenses recorded yet".',
  })
  @ApiOk('One page of expenses', expensePageExample)
  @ApiBadRequest()
  list(@Token() token: TokenDto, @Query() filter: ExpenseFilterDto) {
    this.requireAdmin(token);
    return this.service.list(filter);
  }

  @Post('receipts')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_RECEIPT_BYTES + 1 } }),
  )
  @ApiOperation({
    summary: 'Upload Receipt / Proof of Payment',
    description:
      'Upload before pressing Done, then send fileUrl as receiptUrl in POST /expenses/admins. PDF, JPG or PNG, 5 MB at most; the file contents must match the type. name, size and uploadedAt fill the file card.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiCreated('The stored file', receiptUploadExample)
  @ApiPayloadTooLargeResponse({
    description: 'Over 5 MB',
    schema: {
      example: {
        statusCode: 413,
        message: 'File too large',
        error: 'Payload Too Large',
      },
    },
  })
  @ApiBadRequest(
    'Choose a file to upload',
    'Upload a PDF, JPG or PNG file',
    'The file must be 5 MB or smaller',
  )
  async uploadReceipt(
    @Token() token: TokenDto,
    @UploadedFile()
    file: { buffer?: Buffer; originalname?: string; size?: number },
  ) {
    this.requireAdmin(token);
    const stored = await this.fileService.uploadReceipt(file);
    return {
      fileUrl: stored.url,
      name: stored.name ?? null,
      size: stored.size ?? null,
      contentType: stored.contentType,
      uploadedAt: (stored as { createdAt?: Date }).createdAt ?? null,
    };
  }

  @Post()
  @ApiOperation({
    summary: 'Record an Expense (Done)',
    description:
      'Paid To: send mediaPartnerId (from GET /media-partners/admins/options) or vendorName. transactionDate is YYYY-MM-DD, not in the future. receiptUrl is optional and must come from POST /expenses/admins/receipts. Returns the saved expense.',
  })
  @ApiCreated('The saved expense', expenseDetailsExample)
  @ApiBadRequest(
    'Choose who the expense was paid to',
    'Transaction date cannot be in the future',
    'Upload the receipt with POST /expenses/admins/receipts first',
  )
  @ApiNotFound('Media partner not found')
  create(@Token() token: TokenDto, @Body() body: CreateExpenseDto) {
    this.requireAdmin(token);
    return this.service.create(body, token.identifier);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'One expense (eye icon)',
    description:
      'Everything recorded, with receipt.url as a link that works for 1 hour (for Preview).',
  })
  @ApiParam({ name: 'id', description: 'expenseId from the table' })
  @ApiOk('The expense', expenseDetailsExample)
  @ApiNotFound('Expense not found')
  getOne(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.service.getOne(id);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete an expense (bin icon)',
    description:
      'Removes it from the table and the cards. The record is kept for the books.',
  })
  @ApiParam({ name: 'id', description: 'expenseId from the table' })
  @ApiOk('Deleted', { deleted: true })
  @ApiNotFound('Expense not found')
  remove(@Token() token: TokenDto, @Param('id') id: string) {
    this.requireAdmin(token);
    return this.service.remove(id);
  }

  private requireAdmin(token: TokenDto) {
    if (token?.data?.role !== RolesEnum.ADMIN) {
      throw new ForbiddenException('Admin access required');
    }
  }
}
