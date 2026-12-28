import { partnerLinksStub, pricingStub } from './pricing-stubs.spec-helper';
import { FileService } from 'src/file/service/file.service';
import { TransactionService } from 'src/transaction/service/transaction.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { ActivityService } from 'src/activity/service/activity.service';
import { ActivityTypeEnum } from 'src/activity/enum/activity.enum';
import { BillboardService } from 'src/billboard/service/billboard.service';
import {
  BookingCancellationReasonEnum,
  CancelledByEnum,
  OrderStatusEnum,
} from '../enum/order.enum';
import { Booking } from '../schema/booking.schema';
import { Order } from '../schema/order.schema';
import { PaymentStatusEnum } from '../enum/payment.enum';
import { CartService } from './cart.service';
import { CONFIRMED_CANCEL_BY_SUPPORT, OrderService } from './order.service';
import { PaymentService } from './payment.service';

const transactions = { start: jest.fn().mockResolvedValue(undefined) };

jest.mock('src/billboard/service/billboard.service', () => ({
  BillboardService: class {},
}));

const bookingId = '507f1f77bcf86cd799439033';
const boardId = new Types.ObjectId('507f1f77bcf86cd799439011');

function build(
  status: OrderStatusEnum | null,
  confirmed: unknown[] = [],
  orderStatus: PaymentStatusEnum = PaymentStatusEnum.COMPLETED,
) {
  const found = status && {
    _id: bookingId,
    status,
    reference: 'ORD-1',
    user: 'user-1',
    order: 'order-1',
    startDate: new Date('2027-01-01T00:00:00+01:00'),
    durationInMonths: 1,
    billboard: { productType: 'Gantry' },
    populated: () => boardId,
  };
  const bookings = {
    findById: jest.fn().mockImplementation(() => {
      const orFail = jest.fn().mockReturnValue({
        exec: found
          ? jest.fn().mockResolvedValue(found)
          : jest
              .fn()
              .mockRejectedValue(new NotFoundException('Booking not found')),
      });
      return {
        populate: jest.fn().mockReturnValue({ orFail }),
        // cancelBooking's status check.
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({ orFail }),
        }),
      };
    }),
    // cancelByCustomer's ownership and status check.
    findOne: jest.fn().mockImplementation(() => ({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          orFail: jest.fn().mockReturnValue({
            exec: found
              ? jest.fn().mockResolvedValue(found)
              : jest
                  .fn()
                  .mockRejectedValue(
                    new NotFoundException('Booking not found'),
                  ),
          }),
        }),
      }),
    })),
    // Confirmed bookings of the board, for the overlap check.
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(confirmed),
        }),
      }),
    }),
    findOneAndUpdate: jest.fn().mockImplementation((_filter, update) => ({
      exec: jest
        .fn()
        .mockResolvedValue({ ...found, ...(update.$set as object) }),
    })),
  };
  const orders = {
    findById: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            brandName: 'Glow beauty',
            status: orderStatus,
          }),
        }),
      }),
    }),
  };
  const activity = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new OrderService(
    orders as unknown as Model<Order>,
    {} as BillboardService,
    {} as PaymentService,
    bookings as unknown as Model<Booking>,
    activity as unknown as ActivityService,
    {} as CartService,
    transactions as unknown as TransactionService,
    {
      toReadableUrls: (urls: string[]) => Promise.resolve(urls),
      toStoredUrls: (urls: string[]) => urls,
    } as unknown as FileService,
    pricingStub(),
    partnerLinksStub(),
  );
  return { service, bookings, activity };
}

describe('OrderService.updateBookingStatus', () => {
  it.each([
    [OrderStatusEnum.PENDING, OrderStatusEnum.CHECKING],
    [OrderStatusEnum.CHECKING, OrderStatusEnum.RESERVED],
    [OrderStatusEnum.RESERVED, OrderStatusEnum.PENDING],
  ])('moves %s to %s without logging it', async (from, to) => {
    const { service, bookings, activity } = build(from);

    const updated = await service.updateBookingStatus(bookingId, to);

    expect(updated.status).toBe(to);
    expect(bookings.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: bookingId, status: from },
      { $set: { status: to } },
      expect.anything(),
    );
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('confirms a reserved booking and logs it', async () => {
    const { service, activity } = build(OrderStatusEnum.RESERVED);

    await service.updateBookingStatus(bookingId, OrderStatusEnum.CONFIRMED);

    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ActivityTypeEnum.BOOKING_CONFIRMED,
        description: 'Glow beauty - ORD-1',
        status: OrderStatusEnum.CONFIRMED,
      }),
    );
  });

  it.each([PaymentStatusEnum.PENDING, PaymentStatusEnum.REFUNDED])(
    'will not confirm a booking whose order is %s (awaiting payment)',
    async (orderStatus) => {
      const { service, bookings, activity } = build(
        OrderStatusEnum.RESERVED,
        [],
        orderStatus,
      );

      await expect(
        service.updateBookingStatus(bookingId, OrderStatusEnum.CONFIRMED),
      ).rejects.toThrow(
        new BadRequestException(
          'This booking is awaiting payment. It can be confirmed once the customer has paid',
        ),
      );
      expect(bookings.findOneAndUpdate).not.toHaveBeenCalled();
      expect(activity.record).not.toHaveBeenCalled();
    },
  );

  it('assertBookingPaid blocks deployment until the order is paid', async () => {
    const unpaid = build(
      OrderStatusEnum.CONFIRMED,
      [],
      PaymentStatusEnum.PENDING,
    );
    await expect(unpaid.service.assertBookingPaid(bookingId)).rejects.toThrow(
      'This booking is awaiting payment. The campaign can start once the customer has paid',
    );
    const paid = build(OrderStatusEnum.CONFIRMED);
    await expect(paid.service.assertBookingPaid(bookingId)).resolves.toBe(
      undefined,
    );
  });

  it('still lets an unpaid booking move between other statuses', async () => {
    const { service } = build(
      OrderStatusEnum.PENDING,
      [],
      PaymentStatusEnum.PENDING,
    );
    await expect(
      service.updateBookingStatus(bookingId, OrderStatusEnum.RESERVED),
    ).resolves.toMatchObject({ status: OrderStatusEnum.RESERVED });
  });

  it('will not confirm over another confirmed booking of the board', async () => {
    const { service, bookings } = build(OrderStatusEnum.RESERVED, [
      {
        billboard: boardId,
        startDate: new Date('2026-12-15T00:00:00+01:00'),
        endDate: new Date('2027-01-15T00:00:00+01:00'),
      },
    ]);

    await expect(
      service.updateBookingStatus(bookingId, OrderStatusEnum.CONFIRMED),
    ).rejects.toThrow('Gantry is already booked until 2027-01-15');
    expect(bookings.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('cancels a confirmed booking, takes it out of deployment, logs it', async () => {
    const { service, bookings, activity } = build(OrderStatusEnum.CONFIRMED);

    await service.updateBookingStatus(bookingId, OrderStatusEnum.CANCELLED);

    expect(bookings.findOneAndUpdate).toHaveBeenCalledWith(
      expect.anything(),
      {
        $set: { status: OrderStatusEnum.CANCELLED },
        $unset: { deploymentStatus: 1 },
      },
      expect.anything(),
    );
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({ type: ActivityTypeEnum.BOOKING_CANCELLED }),
    );
  });

  it('only lets a confirmed booking be cancelled', async () => {
    const { service } = build(OrderStatusEnum.CONFIRMED);

    await expect(
      service.updateBookingStatus(bookingId, OrderStatusEnum.RESERVED),
    ).rejects.toThrow('Confirmed bookings can only be cancelled');
  });

  it('never changes a cancelled booking', async () => {
    const { service } = build(OrderStatusEnum.CANCELLED);

    await expect(
      service.updateBookingStatus(bookingId, OrderStatusEnum.PENDING),
    ).rejects.toThrow(BadRequestException);
  });

  it('does nothing when the status is unchanged', async () => {
    const { service, bookings } = build(OrderStatusEnum.CHECKING);

    await service.updateBookingStatus(bookingId, OrderStatusEnum.CHECKING);

    expect(bookings.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('says when another admin changed it first', async () => {
    const { service, bookings } = build(OrderStatusEnum.PENDING);
    bookings.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    await expect(
      service.updateBookingStatus(bookingId, OrderStatusEnum.CHECKING),
    ).rejects.toThrow('just changed by someone else');
  });

  it('404s for a missing or malformed id', async () => {
    const { service } = build(null);

    await expect(
      service.updateBookingStatus(bookingId, OrderStatusEnum.CHECKING),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.updateBookingStatus('nope', OrderStatusEnum.CHECKING),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('OrderService.cancelBooking', () => {
  const adminId = '507f1f77bcf86cd799439099';

  it('cancels with the reason, note and admin, and logs it', async () => {
    const { service, bookings, activity } = build(OrderStatusEnum.CONFIRMED);

    const updated = await service.cancelBooking(
      bookingId,
      {
        reason: BookingCancellationReasonEnum.CUSTOM,
        note: '  Brand moved the campaign  ',
      },
      adminId,
    );

    expect(updated.status).toBe(OrderStatusEnum.CANCELLED);
    const [filter, update] = bookings.findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({
      _id: bookingId,
      status: OrderStatusEnum.CONFIRMED,
    });
    expect(update.$set).toEqual({
      status: OrderStatusEnum.CANCELLED,
      cancellationReason: BookingCancellationReasonEnum.CUSTOM,
      cancellationNote: 'Brand moved the campaign',
      cancelledAt: expect.any(Date),
      cancelledBy: new Types.ObjectId(adminId),
      cancelledByRole: CancelledByEnum.ADMIN,
    });
    expect(update.$unset).toEqual({ deploymentStatus: 1 });
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({ type: ActivityTypeEnum.BOOKING_CANCELLED }),
    );
  });

  it('leaves the note out when none is sent', async () => {
    const { service, bookings } = build(OrderStatusEnum.PENDING);

    await service.cancelBooking(bookingId, {
      reason: BookingCancellationReasonEnum.BOARD_UNAVAILABLE,
    });

    const [, update] = bookings.findOneAndUpdate.mock.calls[0];
    expect(update.$set).not.toHaveProperty('cancellationNote');
    expect(update.$set).not.toHaveProperty('cancelledBy');
  });

  it('refuses a booking that is already cancelled', async () => {
    const { service, bookings } = build(OrderStatusEnum.CANCELLED);

    await expect(
      service.cancelBooking(bookingId, {
        reason: BookingCancellationReasonEnum.BOOKING_ERROR,
      }),
    ).rejects.toThrow('This booking is already cancelled');
    expect(bookings.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('404s for a missing or malformed id', async () => {
    const { service } = build(null);
    const dto = { reason: BookingCancellationReasonEnum.PAYMENT_ISSUE };

    await expect(service.cancelBooking(bookingId, dto)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.cancelBooking('nope', dto)).rejects.toThrow(
      NotFoundException,
    );
  });
});

describe('OrderService.cancelByCustomer', () => {
  it.each([
    OrderStatusEnum.PENDING,
    OrderStatusEnum.CHECKING,
    OrderStatusEnum.RESERVED,
  ])("cancels the customer's own %s booking", async (status) => {
    const { service, bookings, activity } = build(status);

    const updated = await service.cancelByCustomer(bookingId, 'user-1', {
      reason: BookingCancellationReasonEnum.CUSTOM,
      note: '  Dates changed  ',
    });

    expect(bookings.findOne).toHaveBeenCalledWith({
      _id: bookingId,
      user: 'user-1',
    });
    expect(updated.status).toBe(OrderStatusEnum.CANCELLED);
    const [, update] = bookings.findOneAndUpdate.mock.calls[0];
    expect(update.$set).toEqual({
      status: OrderStatusEnum.CANCELLED,
      cancellationReason: BookingCancellationReasonEnum.CUSTOM,
      cancellationNote: 'Dates changed',
      cancelledAt: expect.any(Date),
      cancelledByRole: CancelledByEnum.CUSTOMER,
    });
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({ type: ActivityTypeEnum.BOOKING_CANCELLED }),
    );
  });

  it('refuses a confirmed booking', async () => {
    const { service, bookings } = build(OrderStatusEnum.CONFIRMED);
    await expect(service.cancelByCustomer(bookingId, 'user-1')).rejects.toThrow(
      CONFIRMED_CANCEL_BY_SUPPORT,
    );
    expect(bookings.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('refuses a cancelled booking', async () => {
    const { service } = build(OrderStatusEnum.CANCELLED);
    await expect(service.cancelByCustomer(bookingId, 'user-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it("404s for another customer's booking or a bad id", async () => {
    const { service } = build(null);
    await expect(service.cancelByCustomer(bookingId, 'user-2')).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.cancelByCustomer('nope', 'user-1')).rejects.toThrow(
      NotFoundException,
    );
  });
});
