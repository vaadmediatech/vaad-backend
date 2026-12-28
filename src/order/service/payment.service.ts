import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import {
  LOCAL_FRONTEND_ORIGINS,
  parseCorsOrigins,
} from '@app/util/general/function/cors-origins.function';
import { EnvTypeEnum } from '@app/util/env/env.enum';
import type { OrderBankAccount } from '../schema/order.schema';

/** Where Paystack sends the customer after paying or cancelling. */
export interface PaymentUrls {
  redirect_url?: string;
  cancel_url?: string;
}

interface PaystackInitialization {
  status: boolean;
  data?: { authorization_url: string; reference: string };
}

interface PaystackBankTransfer {
  status: boolean;
  data?: {
    reference: string;
    status: string;
    account_name: string;
    account_number: string;
    bank: { name: string };
    account_expires_at: string;
  };
}

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);
  constructor(private readonly configService: ConfigService) {}

  async initializePayment(
    email: string,
    totalAmount: number,
    reference: string,
    { redirect_url, cancel_url }: PaymentUrls = {},
  ) {
    const { amount, secretKey } = this.paymentParameters(email, totalAmount);
    const callbackUrl =
      this.frontendUrl(redirect_url, 'redirect_url') ??
      this.configService.get<string>('PAYSTACK_CALLBACK_URL');
    const cancelUrl = this.frontendUrl(cancel_url, 'cancel_url');

    try {
      const { data } = await axios.post<PaystackInitialization>(
        'https://api.paystack.co/transaction/initialize',
        {
          email,
          amount,
          currency: 'NGN',
          reference,
          callback_url: callbackUrl,
          // Paystack's checkout sends the customer here on Cancel.
          ...(cancelUrl && { metadata: { cancel_action: cancelUrl } }),
        },
        {
          headers: { Authorization: `Bearer ${secretKey}` },
          timeout: 15000,
        },
      );
      if (
        !data.status ||
        !data.data?.authorization_url ||
        data.data.reference !== reference
      ) {
        const error = new Error('Invalid initialization response');
        this.logger.error(
          error instanceof Error ? error.message : String(error),
          error instanceof Error ? error.stack : undefined,
        );
        throw error;
      }
      return data.data.authorization_url;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response) {
        this.logger.error(error.response.data);
      }
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );
      throw new BadGatewayException(
        'Unable to initialize payment. Please try again later',
      );
    }
  }

  async initializeBankTransfer(
    email: string,
    totalAmount: number,
    reference: string,
  ): Promise<OrderBankAccount> {
    const { amount, secretKey } = this.paymentParameters(email, totalAmount);
    try {
      const { data } = await axios.post<PaystackBankTransfer>(
        'https://api.paystack.co/charge',
        {
          email,
          amount,
          currency: 'NGN',
          reference,
          bank_transfer: { account_expires_at: null },
        },
        { headers: { Authorization: `Bearer ${secretKey}` }, timeout: 15000 },
      );
      const transfer = data.data;
      const expiresAt = new Date(transfer?.account_expires_at ?? '');
      if (
        !data.status ||
        transfer?.status !== 'pending_bank_transfer' ||
        transfer.reference !== reference ||
        !transfer.bank?.name ||
        !transfer.account_name ||
        !transfer.account_number ||
        !Number.isFinite(expiresAt.getTime()) ||
        expiresAt.getTime() <= Date.now()
      ) {
        const error = new Error('Invalid bank transfer response');
        this.logger.error(
          error instanceof Error ? error.message : String(error),
          error instanceof Error ? error.stack : undefined,
        );
        throw error;
      }
      return {
        reference: transfer.reference,
        bankName: transfer.bank.name,
        accountName: transfer.account_name,
        accountNumber: transfer.account_number,
        expiresAt,
      };
    } catch (error) {
      if (axios.isAxiosError(error) && error.response) {
        this.logger.error(error.response.data);
      }
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );

      throw new BadGatewayException(
        'Unable to create a bank transfer account. Please try again later',
      );
    }
  }

  /**
   * A redirect or cancel URL from the frontend. Only pages on our own
   * frontends (the CORS origins) are accepted, so a payment link can't send
   * customers to another site.
   */
  private frontendUrl(value: string | undefined, field: string) {
    if (!value) return undefined;
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new BadRequestException(`${field} must be a valid URL`);
    }
    if (!this.frontendOrigins().includes(url.origin)) {
      throw new BadRequestException(`${field} must be a page on our website`);
    }
    return url.toString();
  }

  /** The same origins main.ts allows for CORS. */
  private frontendOrigins() {
    const origins = parseCorsOrigins(
      this.configService.get<string>('CORS_ALLOWED_ORIGINS'),
    );
    if (origins.length || process.env['NODE_ENV'] === EnvTypeEnum.Production) {
      return origins;
    }
    return LOCAL_FRONTEND_ORIGINS;
  }

  private paymentParameters(email: string, totalAmount: number) {
    const amount = Math.round(totalAmount * 100);
    if (!email || !Number.isSafeInteger(amount) || amount <= 0) {
      const error = new BadRequestException(
        'A customer email and positive payment amount are required',
      );
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }
    const secretKey = this.configService.get<string>('PAYSTACK_SECRET_KEY');
    if (!secretKey) {
      const error = new ServiceUnavailableException(
        'Payment service is not configured',
      );
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }

    return { amount, secretKey };
  }
}
