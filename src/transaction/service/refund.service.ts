import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { Model, Types } from 'mongoose';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import {
  DeploymentStatusEnum,
  OPEN_BOOKING_STATUSES,
  OrderStatusEnum,
} from 'src/order/enum/order.enum';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import { RefundDto } from '../dto/transaction.dto';
import {
  RefundStatusEnum,
  TransactionRefundStatusEnum,
  TransactionStatusEnum,
} from '../enum/transaction.enum';
import {
  Refund,
  Transaction,
  TransactionDocument,
} from '../schema/transaction.schema';

/** The part of Paystack's refund object (API and webhook) we use. */
export interface PaystackRefund {
  id?: number;
  status?: string;
  transaction_reference?: string;
  /** In kobo; the webhook sends it as a string. */
  amount?: number | string;
}

/** Naira rounded to kobo, so repeated partial refunds add up exactly. */
const money = (value: number) => Math.round(value * 100) / 100;

/** Paystack refund status → ours; anything else is still in progress. */
export function refundOutcomeOf(status?: string): RefundStatusEnum {
  if (status === 'processed') return RefundStatusEnum.PROCESSED;
  if (status === 'failed') return RefundStatusEnum.FAILED;
  return RefundStatusEnum.PENDING;
}

/** The transaction's refund badge from its refunds. */
export function refundStatusOf(transaction: {
  amount: number;
  refundedAmount?: number;
  refunds?: Pick<Refund, 'status'>[];
}): TransactionRefundStatusEnum | null {
  if (transaction.refunds?.some((r) => r.status === RefundStatusEnum.PENDING)) {
    return TransactionRefundStatusEnum.REFUND_PENDING;
  }
  const refunded = transaction.refundedAmount ?? 0;
  if (refunded <= 0) return null;
  return refunded >= transaction.amount
    ? TransactionRefundStatusEnum.REFUNDED
    : TransactionRefundStatusEnum.PARTIALLY_REFUNDED;
}

/** What is left to refund. */
export function refundableOf(transaction: {
  amount: number;
  refundedAmount?: number;
}) {
  return Math.max(
    0,
    money(transaction.amount - (transaction.refundedAmount ?? 0)),
  );
}

/**
 * Initiate Refund on the transaction details page. Paystack refunds take
 * time: a refund starts PENDING and is settled by Paystack's webhook (or
 * by checking it). Only one refund per payment runs at a time.
 * Refunding everything that is left cancels the order's bookings.
 */
@Injectable()
export class RefundService {
  private readonly logger = new Logger(RefundService.name);

  constructor(
    @InjectModel(Transaction.name)
    private readonly transactions: Model<Transaction>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    private readonly activityService: ActivityService,
    private readonly configService: ConfigService,
  ) {}

  async initiate(id: string, { amount, reason }: RefundDto, adminId?: string) {
    const secretKey = this.secretKey();
    const transaction = await this.find(id);

    if (transaction.status !== TransactionStatusEnum.PAID) {
      throw new BadRequestException('Only paid transactions can be refunded');
    }
    if (
      transaction.refunds?.some((r) => r.status === RefundStatusEnum.PENDING)
    ) {
      throw new BadRequestException(
        'A refund for this payment is already in progress',
      );
    }
    const refundable = refundableOf(transaction);
    if (refundable <= 0) {
      throw new BadRequestException(
        'This payment has already been fully refunded',
      );
    }
    const value = money(amount ?? refundable);
    if (value > refundable) {
      throw new BadRequestException(
        `You can refund at most ₦${refundable.toLocaleString('en-NG')}`,
      );
    }
    const completed = await this.bookings
      .exists({
        order: transaction.order.toString(),
        deploymentStatus: DeploymentStatusEnum.COMPLETED,
      })
      .exec();
    if (completed) {
      throw new BadRequestException(
        'Payments for completed campaigns cannot be refunded',
      );
    }

    // Claim the refund first, so two admins cannot refund the same money.
    const refundId = new Types.ObjectId();
    const claimed = await this.transactions
      .findOneAndUpdate(
        {
          _id: transaction._id,
          status: TransactionStatusEnum.PAID,
          refundedAmount: transaction.refundedAmount
            ? transaction.refundedAmount
            : { $in: [0, null] },
          'refunds.status': { $ne: RefundStatusEnum.PENDING },
        },
        {
          $push: {
            refunds: {
              _id: refundId,
              amount: value,
              reason: reason?.trim() || undefined,
              status: RefundStatusEnum.PENDING,
              initiatedBy:
                adminId && Types.ObjectId.isValid(adminId)
                  ? new Types.ObjectId(adminId)
                  : undefined,
            },
          },
          $set: { refundStatus: TransactionRefundStatusEnum.REFUND_PENDING },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!claimed) {
      throw new BadRequestException(
        'This payment was just changed by someone else. Reload and try again',
      );
    }

    let refund: PaystackRefund;
    try {
      const { data } = await axios.post<{
        status: boolean;
        data?: PaystackRefund;
      }>(
        'https://api.paystack.co/refund',
        {
          transaction: transaction.paymentReference,
          amount: Math.round(value * 100),
          ...(reason?.trim() ? { merchant_note: reason.trim() } : {}),
        },
        { headers: { Authorization: `Bearer ${secretKey}` }, timeout: 15000 },
      );
      if (!data.status || !data.data)
        throw new Error('Invalid refund response');
      refund = data.data;
    } catch (error) {
      const rejected =
        axios.isAxiosError(error) && error.response?.status === 400
          ? (error.response.data as { message?: string } | undefined)?.message
          : undefined;
      this.logger.error(
        `Refund of ${transaction.paymentReference} failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      await this.settle(
        transaction._id,
        refundId,
        RefundStatusEnum.FAILED,
        rejected ?? 'Paystack could not be reached',
      );
      if (rejected) throw new BadRequestException(rejected);
      throw new BadGatewayException(
        'Unable to send the refund to Paystack. Please try again',
      );
    }

    await this.transactions
      .updateOne(
        { _id: transaction._id, 'refunds._id': refundId },
        { $set: { 'refunds.$.paystackId': refund.id } },
      )
      .exec();

    // Everything left is going back: the campaign is off.
    if (value >= refundable) {
      await this.cancelBookings(transaction.order, transaction.user);
    }

    const outcome = refundOutcomeOf(refund.status);
    if (outcome !== RefundStatusEnum.PENDING) {
      await this.settle(transaction._id, refundId, outcome);
    }
    return this.find(id);
  }

  /**
   * Check Refund Status: asks Paystack about the refund in progress, for
   * when the webhook has not arrived (e.g. no public URL in development).
   */
  async check(id: string) {
    const secretKey = this.secretKey();
    const transaction = await this.find(id);
    const pending = transaction.refunds?.find(
      (r) => r.status === RefundStatusEnum.PENDING,
    );
    if (!pending) return transaction;
    if (!pending.paystackId) {
      throw new BadRequestException(
        'This refund has not reached Paystack yet. Try again shortly',
      );
    }

    let refund: PaystackRefund;
    try {
      const { data } = await axios.get<{
        status: boolean;
        data?: PaystackRefund;
      }>(`https://api.paystack.co/refund/${pending.paystackId}`, {
        headers: { Authorization: `Bearer ${secretKey}` },
        timeout: 15000,
      });
      if (!data.status || !data.data)
        throw new Error('Invalid refund response');
      refund = data.data;
    } catch (error) {
      this.logger.error(
        error instanceof Error ? error.message : String(error),
        error instanceof Error ? error.stack : undefined,
      );
      throw new BadGatewayException(
        'Unable to check the refund with Paystack. Please try again',
      );
    }

    const outcome = refundOutcomeOf(refund.status);
    if (outcome !== RefundStatusEnum.PENDING) {
      await this.settle(transaction._id, pending._id, outcome);
    }
    return this.find(id);
  }

  /** Paystack's refund.processed / refund.failed webhook events. */
  async handleWebhook(event: string, data: PaystackRefund) {
    const outcome =
      event === 'refund.processed'
        ? RefundStatusEnum.PROCESSED
        : event === 'refund.failed'
          ? RefundStatusEnum.FAILED
          : null;
    if (!outcome || !data.transaction_reference) return;

    const transaction = await this.transactions
      .findOne({ paymentReference: data.transaction_reference })
      .exec();
    const pending = transaction?.refunds?.find(
      (r) =>
        r.status === RefundStatusEnum.PENDING &&
        (!r.paystackId || !data.id || r.paystackId === data.id),
    );
    if (!transaction || !pending) {
      this.logger.warn(
        `Paystack ${event} for ${data.transaction_reference} matches no pending refund`,
      );
      return;
    }
    await this.settle(transaction._id, pending._id, outcome);
  }

  /**
   * Ends a pending refund. Processed money is added to the transaction
   * and the order once (the PENDING match makes repeats do nothing); a
   * full refund marks the order REFUNDED.
   */
  private async settle(
    transactionId: Types.ObjectId,
    refundId: Types.ObjectId,
    outcome: RefundStatusEnum.PROCESSED | RefundStatusEnum.FAILED,
    failureReason?: string,
  ) {
    const current = await this.transactions.findById(transactionId).exec();
    const refund = current?.refunds?.find((r) => r._id.equals(refundId));
    if (!current || !refund || refund.status !== RefundStatusEnum.PENDING) {
      return;
    }

    const processed = outcome === RefundStatusEnum.PROCESSED;
    const updated = await this.transactions
      .findOneAndUpdate(
        {
          _id: transactionId,
          refunds: {
            $elemMatch: { _id: refundId, status: RefundStatusEnum.PENDING },
          },
        },
        {
          $set: {
            'refunds.$.status': outcome,
            ...(processed
              ? { 'refunds.$.processedAt': new Date() }
              : { 'refunds.$.failureReason': failureReason }),
          },
          ...(processed ? { $inc: { refundedAmount: refund.amount } } : {}),
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) return;

    const refundStatus = refundStatusOf(updated);
    await this.transactions
      .updateOne(
        { _id: transactionId },
        refundStatus
          ? { $set: { refundStatus } }
          : { $unset: { refundStatus: 1 } },
      )
      .exec();
    if (!processed) return;

    const fully = refundStatus === TransactionRefundStatusEnum.REFUNDED;
    const order = await this.orders
      .findByIdAndUpdate(
        updated.order,
        {
          $inc: { refundedAmount: refund.amount },
          ...(fully ? { $set: { status: PaymentStatusEnum.REFUNDED } } : {}),
        },
        { returnDocument: 'after' },
      )
      .select('brandName')
      .lean()
      .exec();
    await this.activityService.record({
      type: ActivityTypeEnum.PAYMENT_REFUNDED,
      description: [order?.brandName, updated.reference]
        .filter(Boolean)
        .join(' - '),
      status: refundStatus ?? undefined,
      entityType: ActivityEntityEnum.ORDER,
      entityId: updated.order,
      actor: updated.user,
    });
  }

  /** Cancels the order's open bookings, freeing their boards. */
  private async cancelBookings(
    orderId: Types.ObjectId,
    userId: Types.ObjectId,
  ) {
    const open = await this.bookings
      .find({
        order: orderId.toString(),
        status: { $in: OPEN_BOOKING_STATUSES },
      })
      .select('reference')
      .lean()
      .exec();
    if (!open.length) return;

    await this.bookings
      .updateMany(
        {
          _id: { $in: open.map((b) => b._id) },
          status: { $in: OPEN_BOOKING_STATUSES },
        },
        {
          $set: { status: OrderStatusEnum.CANCELLED },
          $unset: { deploymentStatus: 1 },
        },
      )
      .exec();

    const order = await this.orders
      .findById(orderId)
      .select('brandName')
      .lean()
      .exec();
    for (const booking of open) {
      await this.activityService.record({
        type: ActivityTypeEnum.BOOKING_CANCELLED,
        description: [order?.brandName, booking.reference]
          .filter(Boolean)
          .join(' - '),
        status: OrderStatusEnum.CANCELLED,
        entityType: ActivityEntityEnum.BOOKING,
        entityId: booking._id,
        actor: userId,
      });
    }
  }

  private async find(id: string): Promise<TransactionDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Transaction not found');
    }
    const transaction = await this.transactions.findById(id).exec();
    if (!transaction) throw new NotFoundException('Transaction not found');
    return transaction;
  }

  private secretKey() {
    const key = this.configService.get<string>('PAYSTACK_SECRET_KEY');
    if (!key) {
      throw new ServiceUnavailableException(
        'Payment service is not configured',
      );
    }
    return key;
  }
}
