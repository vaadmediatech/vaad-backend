import { Injectable, NotFoundException } from '@nestjs/common';
import { DeploymentStatusEnum } from 'src/order/enum/order.enum';
import { InjectModel } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { Model, PipelineStage, Types } from 'mongoose';
import { TIME_ZONE, placeOf } from 'src/order/service/booking-pricing';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import { User } from 'src/users/schema/users.schema';
import {
  TransactionFilterDto,
  TransactionListDto,
  TransactionRangeEnum,
} from '../dto/transaction.dto';
import {
  PaymentMethodEnum,
  RefundStatusEnum,
  TransactionRefundStatusEnum,
  TransactionStatusEnum,
} from '../enum/transaction.enum';
import { Transaction } from '../schema/transaction.schema';
import { refundableOf } from './refund.service';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** The most rows one CSV export holds. */
export const MAX_EXPORT_ROWS = 10_000;

/** A card's figure now and 7 days ago, like the other admin pages. */
export function metric(value: number, lastWeekValue: number) {
  return {
    value,
    lastWeekValue,
    changePercent:
      lastWeekValue > 0
        ? Number((((value - lastWeekValue) / lastWeekValue) * 100).toFixed(1))
        : null,
  };
}

/** Escapes a CSV cell, and stops spreadsheet apps running it as a formula. */
export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const METHOD_LABELS: Record<PaymentMethodEnum, string> = {
  [PaymentMethodEnum.CARD]: 'Card',
  [PaymentMethodEnum.BANK_TRANSFER]: 'Bank Transfer',
  [PaymentMethodEnum.BANK]: 'Bank',
  [PaymentMethodEnum.USSD]: 'USSD',
  [PaymentMethodEnum.MOBILE_MONEY]: 'Mobile Money',
  [PaymentMethodEnum.QR]: 'QR',
  [PaymentMethodEnum.OTHER]: 'Other',
};

const STATUS_LABELS: Record<TransactionStatusEnum, string> = {
  [TransactionStatusEnum.PAID]: 'Paid',
  [TransactionStatusEnum.PENDING]: 'Pending',
  [TransactionStatusEnum.FAILED]: 'Failed',
};

const REFUND_LABELS: Record<TransactionRefundStatusEnum, string> = {
  [TransactionRefundStatusEnum.REFUND_PENDING]: 'Paid (refund pending)',
  [TransactionRefundStatusEnum.PARTIALLY_REFUNDED]: 'Partially refunded',
  [TransactionRefundStatusEnum.REFUNDED]: 'Refunded',
};

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Row = Transaction & {
  _id: Types.ObjectId;
  createdAt: Date;
  customer?: { _id: Types.ObjectId; fullName?: string; email?: string };
  bookingRefs?: string[];
};

/** The admin Transactions page: cards, table, details and CSV export. */
@Injectable()
export class AdminTransactionService {
  constructor(
    @InjectModel(Transaction.name)
    private readonly transactions: Model<Transaction>,
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  /**
   * The four cards, each now and as it stood 7 days ago. Revenue is paid
   * money minus processed refunds. Last week's pending and failed counts
   * use each transaction's current status.
   */
  async getStats(now = new Date()) {
    const weekAgo = new Date(now.getTime() - WEEK_MS);
    const revenue = async (before?: Date) => {
      const [row] = await this.transactions
        .aggregate<{ total: number }>([
          {
            $match: {
              status: TransactionStatusEnum.PAID,
              ...(before ? { paidAt: { $lte: before } } : {}),
            },
          },
          {
            $project: {
              net: {
                $subtract: [
                  '$amount',
                  {
                    $sum: {
                      $map: {
                        input: {
                          $filter: {
                            input: { $ifNull: ['$refunds', []] },
                            as: 'refund',
                            cond: {
                              $and: [
                                {
                                  $eq: [
                                    '$$refund.status',
                                    RefundStatusEnum.PROCESSED,
                                  ],
                                },
                                ...(before
                                  ? [{ $lte: ['$$refund.processedAt', before] }]
                                  : []),
                              ],
                            },
                          },
                        },
                        as: 'refund',
                        in: '$$refund.amount',
                      },
                    },
                  },
                ],
              },
            },
          },
          { $group: { _id: null, total: { $sum: '$net' } } },
        ])
        .exec();
      return row?.total ?? 0;
    };
    const count = (status: TransactionStatusEnum, before?: Date) =>
      this.transactions
        .countDocuments({
          status,
          ...(before
            ? status === TransactionStatusEnum.PAID
              ? { paidAt: { $lte: before } }
              : { createdAt: { $lte: before } }
            : {}),
        })
        .exec();

    const [
      totalRevenue,
      totalRevenueLast,
      paid,
      paidLast,
      pending,
      pendingLast,
      failed,
      failedLast,
    ] = await Promise.all([
      revenue(),
      revenue(weekAgo),
      count(TransactionStatusEnum.PAID),
      count(TransactionStatusEnum.PAID, weekAgo),
      count(TransactionStatusEnum.PENDING),
      count(TransactionStatusEnum.PENDING, weekAgo),
      count(TransactionStatusEnum.FAILED),
      count(TransactionStatusEnum.FAILED, weekAgo),
    ]);

    return {
      totalRevenue: metric(totalRevenue, totalRevenueLast),
      successfulPayments: metric(paid, paidLast),
      pendingPayments: metric(pending, pendingLast),
      failedPayments: metric(failed, failedLast),
    };
  }

  /** All Transactions: newest first, paged like the other tables. */
  async list(filter: TransactionListDto, now = new Date()) {
    const { page = 1, limit = 10 } = filter;
    const [result] = await this.transactions
      .aggregate<{ rows: Row[]; total: { count: number }[] }>([
        ...this.filterStages(filter, now),
        {
          $facet: {
            rows: [{ $skip: (page - 1) * limit }, { $limit: limit }],
            total: [{ $count: 'count' }],
          },
        },
      ])
      .exec();

    const count = result?.total[0]?.count ?? 0;
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: (result?.rows ?? []).map((row) => ({
        transactionId: row._id,
        reference: row.reference,
        paymentReference: row.paymentReference,
        customer: row.customer
          ? {
              id: row.customer._id,
              name: row.customer.fullName ?? null,
              email: row.customer.email ?? null,
            }
          : null,
        amount: row.amount,
        method: row.method ?? null,
        status: row.status,
        refundStatus: row.refundStatus ?? null,
        refundedAmount: row.refundedAmount ?? 0,
        date: row.paidAt ?? row.createdAt,
        createdAt: row.createdAt,
      })),
    };
  }

  /** The eye icon: the transaction, its customer and its bookings. */
  async getOne(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Transaction not found');
    }
    const transaction = await this.transactions.findById(id).lean().exec();
    if (!transaction) throw new NotFoundException('Transaction not found');

    const [user, order, bookings] = await Promise.all([
      this.users
        .findById(transaction.user)
        .select('fullName email phoneNumber')
        .lean()
        .exec(),
      this.orders
        .findById(transaction.order)
        .select('reference bookingRef brandName paymentType')
        .lean()
        .exec(),
      this.bookings
        .find({ order: transaction.order.toString() })
        .sort({ createdAt: 1, _id: 1 })
        .populate('billboard', 'mediaType productType locationAddress state')
        .lean()
        .exec(),
    ]);

    return {
      transactionId: transaction._id,
      reference: transaction.reference,
      paymentReference: transaction.paymentReference,
      amount: transaction.amount,
      currency: transaction.currency,
      method: transaction.method ?? null,
      status: transaction.status,
      paidAt: transaction.paidAt ?? null,
      createdAt: transaction.createdAt,
      message: transaction.gatewayResponse ?? null,
      refundStatus: transaction.refundStatus ?? null,
      refundedAmount: transaction.refundedAmount ?? 0,
      refundableAmount:
        transaction.status === TransactionStatusEnum.PAID
          ? refundableOf(transaction)
          : 0,
      canRefund:
        transaction.status === TransactionStatusEnum.PAID &&
        refundableOf(transaction) > 0 &&
        !transaction.refunds?.some(
          (r) => r.status === RefundStatusEnum.PENDING,
        ) &&
        !bookings.some(
          (b) => b.deploymentStatus === DeploymentStatusEnum.COMPLETED,
        ),
      refunds: (transaction.refunds ?? []).map((refund) => ({
        refundId: refund._id,
        amount: refund.amount,
        reason: refund.reason ?? null,
        status: refund.status,
        message: refund.failureReason ?? null,
        createdAt: refund.createdAt ?? null,
        processedAt: refund.processedAt ?? null,
      })),
      customer: user
        ? {
            id: user._id,
            name: user.fullName ?? null,
            email: user.email ?? null,
            phoneNumber: user.phoneNumber ?? null,
          }
        : null,
      order: order
        ? {
            id: order._id,
            reference: order.reference ?? null,
            bookingRef: order.bookingRef ?? null,
            brandName: order.brandName ?? null,
            paymentType: order.paymentType ?? null,
          }
        : null,
      bookings: bookings.map((booking) => {
        const board = booking.billboard as unknown as {
          _id: Types.ObjectId;
          mediaType?: string;
          productType?: string;
          locationAddress?: string;
          state?: string;
        } | null;
        return {
          bookingId: booking._id,
          reference: booking.reference,
          board: board?.productType || board?.mediaType || null,
          location: board ? placeOf(board.locationAddress, board.state) : null,
          startDate: booking.startDate ?? null,
          amount: booking.amount ?? null,
          bookingStatus: booking.status,
        };
      }),
    };
  }

  /**
   * Export CSV: the columns from the design, newest first, with the same
   * filters as the table. Starts with a BOM so Excel reads ₦ and names.
   */
  async exportCsv(filter: TransactionFilterDto, now = new Date()) {
    const rows = await this.transactions
      .aggregate<Row>([
        ...this.filterStages(filter, now),
        { $limit: MAX_EXPORT_ROWS },
        {
          $lookup: {
            from: this.bookings.collection.name,
            let: { order: '$order' },
            pipeline: [
              { $match: { $expr: { $eq: ['$order', '$$order'] } } },
              { $sort: { createdAt: 1, _id: 1 } },
              { $project: { reference: 1 } },
            ],
            as: 'bookingDocs',
          },
        },
        { $addFields: { bookingRefs: '$bookingDocs.reference' } },
      ])
      .exec();

    const header = [
      'Transaction ID',
      'Customer Name',
      'Booking ID',
      'Amount',
      'Payment Method',
      'Payment Reference',
      'Payment Status',
      'Transaction Date',
    ];
    const lines = rows.map((row) =>
      [
        row.reference,
        row.customer?.fullName ?? '',
        (row.bookingRefs ?? []).join('; '),
        row.amount,
        row.method ? METHOD_LABELS[row.method] : '',
        row.paymentReference,
        row.refundStatus
          ? REFUND_LABELS[row.refundStatus]
          : STATUS_LABELS[row.status],
        DateTime.fromJSDate(row.paidAt ?? row.createdAt)
          .setZone(TIME_ZONE)
          .toFormat('yyyy-MM-dd HH:mm'),
      ]
        .map(csvCell)
        .join(','),
    );

    return {
      filename: `transactions-${DateTime.fromJSDate(now).setZone(TIME_ZONE).toISODate()}.csv`,
      content: `\uFEFF${[header.join(','), ...lines].join('\r\n')}\r\n`,
      rows: rows.length,
    };
  }

  /** Match, join the customer, search and sort, for the table and CSV. */
  private filterStages(
    filter: TransactionFilterDto,
    now: Date,
  ): PipelineStage[] {
    const match: Record<string, unknown> = {};
    if (filter.status) match.status = filter.status;
    if (filter.method) match.method = filter.method;

    const created = this.dateRange(filter, now);
    if (created) match.createdAt = created;

    const stages: PipelineStage[] = [
      { $match: match },
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $lookup: {
          from: this.users.collection.name,
          localField: 'user',
          foreignField: '_id',
          as: 'customer',
          pipeline: [{ $project: { fullName: 1, email: 1 } }],
        },
      },
      { $unwind: { path: '$customer', preserveNullAndEmptyArrays: true } },
    ];

    const search = filter.search?.trim();
    if (search) {
      const pattern = { $regex: escapeRegex(search), $options: 'i' };
      stages.push({
        $match: {
          $or: [
            { reference: pattern },
            { paymentReference: pattern },
            { 'customer.fullName': pattern },
            { 'customer.email': pattern },
          ],
        },
      });
    }
    return stages;
  }

  /** Whole Lagos days; a preset range wins over from/to. */
  private dateRange(filter: TransactionFilterDto, now: Date) {
    const today = DateTime.fromJSDate(now).setZone(TIME_ZONE).startOf('day');
    if (filter.range === TransactionRangeEnum.LAST_7_DAYS) {
      return { $gte: today.minus({ days: 6 }).toJSDate() };
    }
    if (filter.range === TransactionRangeEnum.LAST_30_DAYS) {
      return { $gte: today.minus({ days: 29 }).toJSDate() };
    }
    if (filter.range === TransactionRangeEnum.ALL) return null;
    if (!filter.from && !filter.to) return null;

    const day = (date: string) =>
      DateTime.fromISO(date, { zone: TIME_ZONE }).startOf('day');
    return {
      ...(filter.from ? { $gte: day(filter.from).toJSDate() } : {}),
      ...(filter.to
        ? { $lt: day(filter.to).plus({ days: 1 }).toJSDate() }
        : {}),
    };
  }
}
