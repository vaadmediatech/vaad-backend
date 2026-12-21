import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AD_UP_DEPLOYMENT_STATUSES } from 'src/order/enum/order.enum';
import { PaymentStatusEnum } from 'src/order/enum/payment.enum';
import { Booking } from 'src/order/schema/booking.schema';
import { Order } from 'src/order/schema/order.schema';
import { endDateOf, placeOf } from 'src/order/service/booking-pricing';
import { Transaction } from 'src/transaction/schema/transaction.schema';
import { User } from 'src/users/schema/users.schema';
import {
  DEACTIVATION_REASON_LABELS,
  DeactivationReasonEnum,
} from 'src/users/dto/user.dto';
import { CustomerPageDto } from '../dto/customer.dto';

type BoardFields = {
  mediaType?: string;
  productType?: string;
  locationAddress?: string;
  state?: string;
};

/** Paged result, like the other admin tables. */
function page<T>(rows: T[], count: number, { page = 1, limit = 5 }) {
  const totalPages = Math.ceil(count / limit);
  return {
    count,
    limit,
    totalPages,
    currentPage: page,
    nextPage: page < totalPages ? page + 1 : null,
    foundItems: rows,
  };
}

/**
 * The admin Customer Profile page (Manage > Customer Profile on a
 * transaction): the customer's details and totals, their bookings and
 * their payments.
 */
@Injectable()
export class CustomerService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(Order.name) private readonly orders: Model<Order>,
    @InjectModel(Transaction.name)
    private readonly transactions: Model<Transaction>,
  ) {}

  /**
   * Customer Information. Total Spend is what they paid minus refunds
   * (orders whose payment is COMPLETED), like the dashboard's revenue;
   * Active Campaigns are their bookings deployed LIVE.
   */
  async getProfile(id: string) {
    const userId = this.userId(id);
    const user = await this.users
      .findById(userId)
      .select(
        'fullName email phoneNumber status createdAt deactivation deletedAt lastNudge',
      )
      .lean<User & { _id: Types.ObjectId; createdAt?: Date }>()
      .exec();
    if (!user) throw new NotFoundException('Customer not found');

    const [totalBookings, activeCampaigns, [spend]] = await Promise.all([
      this.bookings.countDocuments({ user: String(userId) }).exec(),
      this.bookings
        .countDocuments({
          user: String(userId),
          deploymentStatus: { $in: AD_UP_DEPLOYMENT_STATUSES },
        })
        .exec(),
      this.orders
        .aggregate<{ total: number }>([
          { $match: { userId, status: PaymentStatusEnum.COMPLETED } },
          {
            $group: {
              _id: null,
              total: {
                $sum: {
                  $subtract: [
                    '$totalAmount',
                    { $ifNull: ['$refundedAmount', 0] },
                  ],
                },
              },
            },
          },
        ])
        .exec(),
    ]);

    return {
      customerId: user._id,
      name: user.fullName ?? null,
      email: user.email,
      phoneNumber: user.phoneNumber ?? null,
      status: user.status ?? null,
      dateJoined: user.createdAt ?? null,
      totalBookings,
      totalSpend: spend?.total ?? 0,
      activeCampaigns,
      deactivation: user.deactivation
        ? {
            reason: user.deactivation.reason,
            reasonLabel:
              DEACTIVATION_REASON_LABELS[
                user.deactivation.reason as DeactivationReasonEnum
              ] ?? null,
            note: user.deactivation.note ?? null,
            at: user.deactivation.at,
          }
        : null,
      deletedAt: user.deletedAt ?? null,
      lastNudgedAt: user.lastNudge?.at ?? null,
    };
  }

  /** Booking history: newest first. */
  async getBookings(id: string, query: CustomerPageDto) {
    const userId = await this.existingUser(id);
    const { page: current = 1, limit = 5 } = query;
    // Booking.user is typed as a string id; Mongoose casts it.
    const filter = { user: String(userId) };
    const [rows, count] = await Promise.all([
      this.bookings
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((current - 1) * limit)
        .limit(limit)
        .populate<{
          billboard: (BoardFields & { _id: Types.ObjectId }) | null;
        }>('billboard', 'mediaType productType locationAddress state')
        .lean()
        .exec(),
      this.bookings.countDocuments(filter).exec(),
    ]);

    return page(
      rows.map((booking) => ({
        bookingId: booking._id,
        reference: booking.reference,
        orderId: booking.order ?? null,
        billboard: booking.billboard
          ? {
              id: booking.billboard._id,
              name:
                booking.billboard.productType ||
                booking.billboard.mediaType ||
                null,
              location: placeOf(
                booking.billboard.locationAddress,
                booking.billboard.state,
              ),
            }
          : null,
        startDate: booking.startDate ?? null,
        endDate:
          booking.endDate ??
          (booking.startDate && booking.durationInMonths
            ? endDateOf(booking.startDate, booking.durationInMonths)
            : null),
        amount: booking.amount ?? null,
        bookingStatus: booking.status,
        deploymentStatus: booking.deploymentStatus ?? null,
      })),
      count,
      { page: current, limit },
    );
  }

  /** Payment history: newest first. */
  async getPayments(id: string, query: CustomerPageDto) {
    const userId = await this.existingUser(id);
    const { page: current = 1, limit = 5 } = query;
    const filter = { user: userId };
    const [rows, count] = await Promise.all([
      this.transactions
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((current - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.transactions.countDocuments(filter).exec(),
    ]);

    return page(
      rows.map((tx) => ({
        transactionId: tx._id,
        reference: tx.reference,
        paymentReference: tx.paymentReference,
        orderId: tx.order,
        amount: tx.amount,
        method: tx.method ?? null,
        status: tx.status,
        refundStatus: tx.refundStatus ?? null,
        refundedAmount: tx.refundedAmount ?? 0,
        date: tx.paidAt ?? tx.createdAt,
      })),
      count,
      { page: current, limit },
    );
  }

  private userId(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Customer not found');
    }
    return new Types.ObjectId(id);
  }

  private async existingUser(id: string) {
    const userId = this.userId(id);
    if (!(await this.users.exists({ _id: userId }).exec())) {
      throw new NotFoundException('Customer not found');
    }
    return userId;
  }
}
