import { AdminSection } from 'src/admin/admin-context';
import { AdminSectionEnum } from 'src/admin/enum/admin-access.enum';
import {
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Token } from '@app/util';
import type { TokenDto } from '@app/util/auth/dto/token.dto';
import { RolesEnum } from '@app/util/auth/enum/roles.enum';
import {
  ApiAuth,
  ApiBadRequest,
  ApiNotFound,
  ApiOkExamples,
  ApiPaymentErrors,
} from '@app/util/swagger/api-docs.decorators';
import { ForbiddenResponse } from '../docs/forbidden';
import { verifyExamples } from '../docs/transaction.examples';
import { VerifyPaymentDto } from '../dto/transaction.dto';
import { TransactionService } from '../service/transaction.service';

@ApiTags('Payments')
@AdminSection(AdminSectionEnum.TRANSACTIONS)
@Controller('payments')
export class PaymentController {
  constructor(private readonly transactionService: TransactionService) {}

  @Get('verify')
  @ApiAuth()
  @ApiOperation({
    summary: 'Check a payment after Paystack sends the customer back',
    description:
      'Call this from the payment callback page with the reference Paystack adds to the URL (?reference=...). It asks Paystack how the payment went and settles it: PAID marks the order paid. Safe to call more than once. status PENDING means Paystack is still waiting; check again in a few seconds. status FAILED means declined, abandoned or the amount did not match; the customer can pay again with POST /orders/{orderId}/pay. amount is in naira; message is the Paystack gateway response. Customers can only check their own payments; admins can check any.',
  })
  @ApiOkExamples('How the payment went', verifyExamples)
  @ApiBadRequest()
  @ForbiddenResponse()
  @ApiNotFound('Transaction not found')
  @ApiPaymentErrors()
  verify(@Query() { reference }: VerifyPaymentDto, @Token() token: TokenDto) {
    return this.transactionService.verify(
      reference,
      token.identifier,
      token?.data?.role === RolesEnum.ADMIN,
    );
  }

  /** Paystack's webhook. Hidden from Swagger: only Paystack calls it. */
  @Post('webhook')
  @HttpCode(200)
  @ApiExcludeEndpoint()
  webhook(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-paystack-signature') signature?: string,
  ) {
    return this.transactionService.handleWebhook(req.rawBody, signature);
  }
}
