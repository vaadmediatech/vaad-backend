import { partnerLinksStub, pricingStub } from './pricing-stubs.spec-helper';
import { FileService } from 'src/file/service/file.service';
import { TransactionService } from 'src/transaction/service/transaction.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { ActivityService } from 'src/activity/service/activity.service';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { OrderStatusEnum } from '../enum/order.enum';
import { PaymentStatusEnum, PaymentType } from '../enum/payment.enum';
import { Booking } from '../schema/booking.schema';
import { Order } from '../schema/order.schema';
import { CartService } from './cart.service';
import { OrderService } from './order.service';
import { PaymentService } from './payment.service';

const transactions = { start: jest.fn().mockResolvedValue(undefined) };
beforeEach(() => transactions.start.mockClear());

jest.mock('src/billboard/service/billboard.service', () => ({
  BillboardService: class {},
}));

const orderId = '507f1f77bcf86cd799439099';
const boardId = new Types.ObjectId('507f1f77bcf86cd799439011');
const DAY = 24 * 60 * 60 * 1000;

function build({
  order = {} as Record<string, unknown> | null,
  bookings = [
    {
      billboard: boardId,
      status: OrderStatusEnum.PENDING,
      durationInMonths: 1,
      startDate: new Date(Date.now() + 7 * DAY),
    },
  ] as Record<string, unknown>[],
} = {}) {
  const saved =
    order &&
    Object.assign(
      {
        _id: new Types.ObjectId(orderId),
        reference: 'INV-1',
        totalAmount: 658_000,
        paymentType: PaymentType.PAY_LATER,
        status: PaymentStatusEnum.PENDING,
        save: jest.fn().mockResolvedValue(undefined),
      },
      order,
    );
  const orders = {
    findOne: jest.fn().mockReturnValue({
      orFail: jest.fn().mockReturnValue({
        exec: saved
          ? jest.fn().mockResolvedValue(saved)
          : jest
              .fn()
              .mockRejectedValue(new NotFoundException('Order not found')),
      }),
    }),
  };
  const bookingModel = {
    find: jest.fn().mockReturnValue({
      lean: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(bookings),
      }),
    }),
  };
  const payments = {
    initializePayment: jest
      .fn()
      .mockResolvedValue('https://checkout.paystack.com/resume'),
  };
  const service = new OrderService(
    orders as unknown as Model<Order>,
    {} as BillboardService,
    payments as unknown as PaymentService,
    bookingModel as unknown as Model<Booking>,
    {} as ActivityService,
    {} as CartService,
    transactions as unknown as TransactionService,
    {
      toReadableUrls: (urls: string[]) => Promise.resolve(urls),
      toStoredUrls: (urls: string[]) => urls,
    } as unknown as FileService,
    pricingStub(),
    partnerLinksStub(),
  );
  const summary = jest
    .spyOn(service, 'getBookingSummary')
    .mockResolvedValue({} as never);
  return { service, orders, payments, summary, saved };
}

describe('OrderService.resumePayment', () => {
  it('re-checks the boards and makes a link with a fresh reference', async () => {
    const { service, orders, payments, summary, saved } = build();

    const result = await service.resumePayment(
      orderId,
      'user-1',
      'user@example.com',
    );

    expect(orders.findOne).toHaveBeenCalledWith({
      _id: orderId,
      userId: 'user-1',
    });
    expect(summary).toHaveBeenCalledWith([
      expect.objectContaining({
        billboardId: boardId.toString(),
        durationInMonths: 1,
      }),
    ]);
    expect(result.paymentReference).toMatch(/^INV-1-[a-z0-9]+$/);
    expect(payments.initializePayment).toHaveBeenCalledWith(
      'user@example.com',
      658_000,
      result.paymentReference,
      {},
    );
    expect(result.paymentLink).toBe('https://checkout.paystack.com/resume');
    expect(saved?.save).toHaveBeenCalled();
    expect(transactions.start).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 658_000,
        paymentReference: result.paymentReference,
      }),
    );
  });

  it('does not charge when a board was taken meanwhile', async () => {
    const { service, payments, summary } = build();
    summary.mockRejectedValue(
      new BadRequestException('Gantry is already booked until 2027-02-01'),
    );

    await expect(
      service.resumePayment(orderId, 'user-1', 'user@example.com'),
    ).rejects.toThrow('already booked');
    expect(payments.initializePayment).not.toHaveBeenCalled();
  });

  it('refuses a booking that is already paid', async () => {
    const { service, payments } = build({
      order: { status: PaymentStatusEnum.COMPLETED },
    });

    await expect(
      service.resumePayment(orderId, 'user-1', 'user@example.com'),
    ).rejects.toThrow('This booking is already paid');
    expect(payments.initializePayment).not.toHaveBeenCalled();
  });

  it('refuses a booking that was cancelled', async () => {
    const { service } = build({
      bookings: [
        {
          billboard: boardId,
          status: OrderStatusEnum.CANCELLED,
          durationInMonths: 1,
          startDate: new Date(),
        },
      ],
    });

    await expect(
      service.resumePayment(orderId, 'user-1', 'user@example.com'),
    ).rejects.toThrow('This booking can no longer be paid');
  });

  it("404s for someone else's order or a malformed id", async () => {
    const { service } = build({ order: null });

    await expect(
      service.resumePayment(orderId, 'someone-else', 'x@example.com'),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.resumePayment('nope', 'user-1', 'x@example.com'),
    ).rejects.toThrow(NotFoundException);
  });
});
