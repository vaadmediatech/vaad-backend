import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { Model, PipelineStage, Types } from 'mongoose';
import { TIME_ZONE } from 'src/order/service/booking-pricing';
import {
  TransactionRefundStatusEnum,
  TransactionStatusEnum,
} from 'src/transaction/enum/transaction.enum';
import { Transaction } from 'src/transaction/schema/transaction.schema';
import { UserTransactionFilterDto } from '../dto/user-account.dto';
import { UserDashboardService } from './user-dashboard.service';

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const lagosDayStart = (date: string) =>
  DateTime.fromISO(date, { zone: TIME_ZONE }).startOf('day');

/** The Status pill: a paid transaction refunded in full shows Refunded. */
export enum UserTransactionStatusEnum {
  PAID = 'PAID',
  PENDING = 'PENDING',
  FAILED = 'FAILED',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  REFUNDED = 'REFUNDED',
}

type Board = {
  _id: Types.ObjectId;
  mediaType?: string;
  productType?: string;
};

type Row = {
  _id: Types.ObjectId;
  reference: string;
  paymentReference: string;
  amount: number;
  status: TransactionStatusEnum;
  method?: string;
  paidAt?: Date;
  refundedAmount?: number;
  refundStatus?: TransactionRefundStatusEnum;
  createdAt: Date;
  order?: { _id: Types.ObjectId; bookingRef?: string; brandName?: string };
  boards: Board[];
};

/** "Static board" or "Digital board", as under the board name. */
export function boardKindOf(board?: Board | null) {
  if (!board) return null;
  return /led|digital|screen/i.test(
    `${board.mediaType ?? ''} ${board.productType ?? ''}`,
  )
    ? 'Digital board'
    : 'Static board';
}

export function displayStatusOf(row: {
  status: TransactionStatusEnum;
  refundStatus?: TransactionRefundStatusEnum | null;
}) {
  if (row.status === TransactionStatusEnum.PAID) {
    if (row.refundStatus === TransactionRefundStatusEnum.REFUNDED) {
      return UserTransactionStatusEnum.REFUNDED;
    }
    if (row.refundStatus === TransactionRefundStatusEnum.PARTIALLY_REFUNDED) {
      return UserTransactionStatusEnum.PARTIALLY_REFUNDED;
    }
    return UserTransactionStatusEnum.PAID;
  }
  return row.status as unknown as UserTransactionStatusEnum;
}

/** The customer's Transaction page: the two cards and Transaction History. */
@Injectable()
export class UserTransactionService {
  constructor(
    @InjectModel(Transaction.name)
    private readonly transactions: Model<Transaction>,
    private readonly dashboard: UserDashboardService,
  ) {}

  /**
   * Total Paid: what the customer has paid (paid transactions), with what
   * was refunded of it. Outstanding: unpaid orders that can still be paid,
   * as on the dashboard\'s Outstanding Payment.
   */
  async getStats(userId: string, now = new Date()) {
    const user = this.id(userId);
    const [[paid], payable] = await Promise.all([
      this.transactions
        .aggregate<{ total: number; refunded: number; count: number }>([
          { $match: { user, status: TransactionStatusEnum.PAID } },
          {
            $group: {
              _id: null,
              total: { $sum: '$amount' },
              refunded: { $sum: { $ifNull: ['$refundedAmount', 0] } },
              count: { $sum: 1 },
            },
          },
        ])
        .exec(),
      this.dashboard.payableOrders(user, now),
    ]);
    return {
      totalPaid: paid?.total ?? 0,
      paidTransactions: paid?.count ?? 0,
      totalRefunded: paid?.refunded ?? 0,
      outstanding: payable.reduce(
        (sum, row) => sum + (row.order.totalAmount ?? 0),
        0,
      ),
      outstandingOrders: payable.length,
    };
  }

  /** Transaction History: newest first, paged, with Search and Filter. */
  async list(userId: string, filter: UserTransactionFilterDto) {
    const { page = 1, limit = 10 } = filter;
    const match: Record<string, unknown> = { user: this.id(userId) };
    match.status = filter.status ?? { $ne: TransactionStatusEnum.FAILED };

    const joined: Record<string, unknown> = {};
    if (filter.from || filter.to) {
      if (filter.from && filter.to && filter.from > filter.to) {
        throw new BadRequestException('from must be on or before to');
      }
      joined.date = {
        ...(filter.from ? { $gte: lagosDayStart(filter.from).toJSDate() } : {}),
        ...(filter.to
          ? { $lt: lagosDayStart(filter.to).plus({ days: 1 }).toJSDate() }
          : {}),
      };
    }
    const search = filter.search?.trim();
    if (search) {
      const pattern = { $regex: escapeRegex(search), $options: 'i' };
      joined.$or = [
        { reference: pattern },
        { paymentReference: pattern },
        { 'order.bookingRef': pattern },
        { 'order.brandName': pattern },
        { 'boards.productType': pattern },
        { 'boards.mediaType': pattern },
      ];
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
      { $addFields: { date: { $ifNull: ['$paidAt', '$createdAt'] } } },
      {
        $lookup: {
          from: 'orders',
          localField: 'order',
          foreignField: '_id',
          as: 'order',
          pipeline: [{ $project: { bookingRef: 1, brandName: 1 } }],
        },
      },
      { $unwind: { path: '$order', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'bookings',
          localField: 'order._id',
          foreignField: 'order',
          as: 'bookingRows',
          pipeline: [{ $project: { billboard: 1 } }],
        },
      },
      {
        $lookup: {
          from: 'billboards',
          localField: 'bookingRows.billboard',
          foreignField: '_id',
          as: 'boards',
          pipeline: [{ $project: { mediaType: 1, productType: 1 } }],
        },
      },
      { $match: joined },
      { $sort: { date: -1, _id: -1 } },
      {
        $facet: {
          rows: [{ $skip: (page - 1) * limit }, { $limit: limit }],
          total: [{ $count: 'count' }],
        },
      },
    ];
    const [{ rows, total }] = await this.transactions
      .aggregate<{ rows: Row[]; total: { count: number }[] }>(pipeline)
      .exec();
    const count = total[0]?.count ?? 0;
    const totalPages = Math.ceil(count / limit);

    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: rows.map((row) => {
        const [board] = row.boards;
        return {
          transactionId: row._id,
          reference: row.reference,
          paymentReference: row.paymentReference,
          orderId: row.order?._id ?? null,
          bookingRef: row.order?.bookingRef ?? null,
          brandName: row.order?.brandName ?? null,
          board: board
            ? {
                billboardId: board._id,
                name: board.productType || board.mediaType || 'Billboard',
                kind: boardKindOf(board),
              }
            : null,
          otherBoards: Math.max(0, row.boards.length - 1),
          date: row.paidAt ?? row.createdAt,
          amount: row.amount,
          method: row.method ?? null,
          status: displayStatusOf(row),
          refundedAmount: row.refundedAmount ?? 0,
        };
      }),
    };
  }

  private id(userId: string) {
    if (!Types.ObjectId.isValid(userId)) {
      throw new NotFoundException('Customer not found');
    }
    return new Types.ObjectId(userId);
  }
}
