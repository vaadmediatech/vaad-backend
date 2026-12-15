import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { Model, Types } from 'mongoose';
import { FileService } from 'src/file/service/file.service';
import { MediaPartner } from 'src/media-partner/schema/media-partner.schema';
import { TIME_ZONE } from 'src/order/service/booking-pricing';
import { TransactionRangeEnum } from 'src/transaction/dto/transaction.dto';
import { metric } from 'src/transaction/service/admin-transaction.service';
import { CreateExpenseDto, ExpenseFilterDto } from '../dto/expense.dto';
import { Expense } from '../schema/expense.schema';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Start of a Lagos day given as YYYY-MM-DD. */
const lagosDay = (date: string) =>
  DateTime.fromISO(date, { zone: TIME_ZONE }).startOf('day');

type ExpenseRow = Expense & { _id: Types.ObjectId; createdAt: Date };

/** The admin Expenses page: cards, table, Record an Expense and delete. */
@Injectable()
export class ExpenseService {
  constructor(
    @InjectModel(Expense.name) private readonly expenses: Model<Expense>,
    @InjectModel(MediaPartner.name)
    private readonly partners: Model<MediaPartner>,
    private readonly fileService: FileService,
  ) {}

  /**
   * Total Expenses (naira) and Total transaction (how many expenses),
   * each now and as it stood 7 days ago (by when they were recorded).
   */
  async getStats(now = new Date()) {
    const weekAgo = new Date(now.getTime() - WEEK_MS);
    const totals = async (before?: Date) => {
      const [row] = await this.expenses
        .aggregate<{ amount: number; count: number }>([
          {
            $match: {
              deletedAt: null,
              ...(before ? { createdAt: { $lte: before } } : {}),
            },
          },
          {
            $group: {
              _id: null,
              amount: { $sum: '$amount' },
              count: { $sum: 1 },
            },
          },
        ])
        .exec();
      return { amount: row?.amount ?? 0, count: row?.count ?? 0 };
    };
    const [current, lastWeek] = await Promise.all([totals(), totals(weekAgo)]);
    return {
      totalExpenses: metric(current.amount, lastWeek.amount),
      totalTransactions: metric(current.count, lastWeek.count),
    };
  }

  /** All Expenses: newest payment date first, paged. */
  async list(filter: ExpenseFilterDto, now = new Date()) {
    const { page = 1, limit = 10 } = filter;
    const match = this.match(filter, now);
    const [rows, count] = await Promise.all([
      this.expenses
        .find(match)
        .sort({ transactionDate: -1, createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<ExpenseRow[]>()
        .exec(),
      this.expenses.countDocuments(match).exec(),
    ]);
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: rows.map((row) => ({
        expenseId: row._id,
        reference: row.reference,
        title: row.title,
        vendor: { id: row.mediaPartner ?? null, name: row.vendorName },
        amount: row.amount,
        date: row.transactionDate,
        paymentMethod: row.paymentMethod,
        hasReceipt: !!row.receiptUrl,
      })),
    };
  }

  /** One expense, with a viewable link to its receipt. */
  async getOne(id: string) {
    const expense = await this.find(id);
    const receipt = expense.receiptUrl
      ? await this.fileService.findStored(expense.receiptUrl)
      : null;
    const [receiptLink] = expense.receiptUrl
      ? await this.fileService.toReadableUrls([expense.receiptUrl])
      : [null];

    return {
      expenseId: expense._id,
      reference: expense.reference,
      title: expense.title,
      vendor: { id: expense.mediaPartner ?? null, name: expense.vendorName },
      amount: expense.amount,
      date: expense.transactionDate,
      paymentMethod: expense.paymentMethod,
      paymentReference: expense.paymentReference ?? null,
      description: expense.description ?? null,
      receipt: expense.receiptUrl
        ? {
            url: receiptLink,
            name: receipt?.name ?? null,
            size: receipt?.size ?? null,
            contentType: receipt?.contentType ?? null,
            uploadedAt: receipt?.createdAt ?? null,
          }
        : null,
      recordedBy: expense.recordedBy ?? null,
      createdAt: expense.createdAt,
    };
  }

  /** Record an Expense (Done). */
  async create(dto: CreateExpenseDto, adminId?: string) {
    let vendorName = dto.vendorName?.trim();
    let mediaPartner: Types.ObjectId | undefined;
    if (dto.mediaPartnerId) {
      const partner = await this.partners
        .findOne({ _id: dto.mediaPartnerId, deletedAt: null })
        .select('businessName fullName email')
        .lean()
        .exec();
      if (!partner) throw new NotFoundException('Media partner not found');
      mediaPartner = partner._id;
      vendorName = partner.businessName || partner.fullName || partner.email;
    }
    if (!vendorName) {
      throw new BadRequestException('Choose who the expense was paid to');
    }

    const day = lagosDay(dto.transactionDate);
    if (!day.isValid) {
      throw new BadRequestException('transactionDate must be YYYY-MM-DD');
    }
    if (day > DateTime.now().setZone(TIME_ZONE).startOf('day')) {
      throw new BadRequestException('Transaction date cannot be in the future');
    }

    if (dto.receiptUrl && !this.fileService.isStoredUrl(dto.receiptUrl)) {
      throw new BadRequestException(
        'Upload the receipt with POST /expenses/admins/receipts first',
      );
    }

    const created = await this.expenses.create({
      title: dto.title.trim(),
      mediaPartner,
      vendorName,
      transactionDate: day.toJSDate(),
      paymentMethod: dto.paymentMethod,
      amount: Math.round(dto.amount * 100) / 100,
      paymentReference: dto.paymentReference?.trim() || undefined,
      description: dto.description?.trim() || undefined,
      receiptUrl: dto.receiptUrl,
      recordedBy:
        adminId && Types.ObjectId.isValid(adminId)
          ? new Types.ObjectId(adminId)
          : undefined,
    });
    return this.getOne(String(created._id));
  }

  /** The bin icon. The record is kept for the books but hidden everywhere. */
  async remove(id: string) {
    await this.find(id);
    await this.expenses
      .updateOne(
        { _id: id, deletedAt: null },
        { $set: { deletedAt: new Date() } },
      )
      .exec();
    return { deleted: true };
  }

  private async find(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Expense not found');
    }
    const expense = await this.expenses
      .findOne({ _id: id, deletedAt: null })
      .lean<ExpenseRow>()
      .exec();
    if (!expense) throw new NotFoundException('Expense not found');
    return expense;
  }

  private match(filter: ExpenseFilterDto, now: Date) {
    const match: Record<string, unknown> = { deletedAt: null };
    if (filter.paymentMethod) match.paymentMethod = filter.paymentMethod;
    if (filter.mediaPartnerId) {
      match.mediaPartner = new Types.ObjectId(filter.mediaPartnerId);
    }

    const today = DateTime.fromJSDate(now).setZone(TIME_ZONE).startOf('day');
    if (filter.range === TransactionRangeEnum.LAST_7_DAYS) {
      match.transactionDate = { $gte: today.minus({ days: 6 }).toJSDate() };
    } else if (filter.range === TransactionRangeEnum.LAST_30_DAYS) {
      match.transactionDate = { $gte: today.minus({ days: 29 }).toJSDate() };
    } else if (
      filter.range !== TransactionRangeEnum.ALL &&
      (filter.from || filter.to)
    ) {
      match.transactionDate = {
        ...(filter.from ? { $gte: lagosDay(filter.from).toJSDate() } : {}),
        ...(filter.to
          ? { $lt: lagosDay(filter.to).plus({ days: 1 }).toJSDate() }
          : {}),
      };
    }

    const search = filter.search?.trim();
    if (search) {
      const pattern = { $regex: escapeRegex(search), $options: 'i' };
      match.$or = [
        { reference: pattern },
        { title: pattern },
        { vendorName: pattern },
        { paymentReference: pattern },
      ];
    }
    return match;
  }
}
