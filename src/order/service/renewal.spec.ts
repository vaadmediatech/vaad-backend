import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { BillBoardApprovalEnum } from 'src/billboard/enum/billboard.enum';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { ActivityService } from 'src/activity/service/activity.service';
import { FileService } from 'src/file/service/file.service';
import { TransactionService } from 'src/transaction/service/transaction.service';
import { OrderStatusEnum } from '../enum/order.enum';
import { PaymentType } from '../enum/payment.enum';
import { Booking } from '../schema/booking.schema';
import { Order } from '../schema/order.schema';
import { CartService } from './cart.service';
import {
  OrderService,
  RENEWAL_ALREADY_REQUESTED,
  RENEWAL_NEEDS_CONFIRMED,
} from './order.service';
import { PaymentService } from './payment.service';
import { partnerLinksStub, pricingStub } from './pricing-stubs.spec-helper';

jest.mock('src/billboard/service/billboard.service', () => ({
  BillboardService: class {},
}));

const NOW = new Date('2026-12-01T10:00:00.000Z');
const userId = String(new Types.ObjectId());
const bookingId = new Types.ObjectId();
const boardId = new Types.ObjectId();

const chain = (value: unknown) => {
  const q: Record<string, jest.Mock> = {};
  for (const name of ['select', 'populate', 'lean', 'sort']) {
    q[name] = jest.fn(() => q);
  }
  q.exec = jest.fn(() => Promise.resolve(value));
  return q;
};

function source(overrides: Record<string, unknown> = {}) {
  return {
    _id: bookingId,
    reference: 'ORD-00124',
    status: OrderStatusEnum.CONFIRMED,
    billboard: boardId,
    startDate: new Date('2026-11-14T23:00:00.000Z'),
    // Ends at the start of 15 Dec (Lagos).
    endDate: new Date('2026-12-14T23:00:00.000Z'),
    durationInMonths: 1,
    order: {
      brandName: 'VAAD Limited',
      industry: 'Food & Beverage',
      campaignObjective: 'Brand Awareness',
      documents: ['https://bucket/art.pdf'],
    },
    ...overrides,
  };
}

const presented = {
  _id: boardId,
  productType: 'Lekki Phase 1 Billboard',
  mediaType: 'Digital Billboard',
  width: 94,
  height: 6,
  dimension: 'feet',
  locationAddress: 'Admiralty Way',
  state: 'Lagos',
  photos: ['https://signed/photo.png'],
  currentPrice: 450000,
  approvalStatus: BillBoardApprovalEnum.Approved,
  // Held by the campaign being renewed.
  bookable: false,
  unavailableReason: 'This board is not available for booking',
};

function build(row: unknown = source(), pending: unknown = null) {
  const bookings = {
    // renewalSource first, then pendingRenewal.
    findOne: jest
      .fn()
      .mockReturnValueOnce(chain(row))
      .mockReturnValueOnce(chain(pending)),
    find: jest.fn(() => chain([])),
  };
  const billboards = {
    getBillboardsByIds: jest.fn().mockResolvedValue([{ _id: boardId }]),
    presentBoards: jest.fn().mockResolvedValue([presented]),
  };
  const service = new OrderService(
    {} as Model<Order>,
    billboards as unknown as BillboardService,
    {} as PaymentService,
    bookings as unknown as Model<Booking>,
    {} as ActivityService,
    {} as CartService,
    {} as TransactionService,
    {} as FileService,
    pricingStub(),
    partnerLinksStub(),
  );
  return { service, bookings };
}

describe('OrderService.renewalEstimate', () => {
  it('prices the renewal from the day the campaign ends', async () => {
    const { service } = build();

    const estimate = await service.renewalEstimate(
      userId,
      String(bookingId),
      1,
      NOW,
    );

    expect(estimate.board).toMatchObject({
      name: 'Lekki Phase 1 Billboard',
      size: '94x6 ft',
      pricePerMonth: 450000,
      photo: 'https://signed/photo.png',
    });
    expect(estimate.expiresInDays).toBe(14);
    expect(estimate.renewal.startDate).toBe('2026-12-15');
    // 10% checkout fee and 7.5% VAT on 450,000.
    expect(estimate.estimate).toMatchObject({
      subtotal: 450000,
      serviceFee: 45000,
      vat: 33750,
      total: 528750,
    });
    expect(estimate.pendingRenewal).toBeNull();
  });

  it('starts today once the campaign has ended', async () => {
    const { service } = build(
      source({ endDate: new Date('2026-11-20T23:00:00.000Z') }),
    );
    const estimate = await service.renewalEstimate(
      userId,
      String(bookingId),
      2,
      NOW,
    );
    expect(estimate.renewal.startDate).toBe('2026-12-01');
    expect(estimate.expiresInDays).toBe(0);
    expect(estimate.estimate.subtotal).toBe(900000);
  });

  it('only renews the customer’s own confirmed campaign', async () => {
    await expect(
      build(
        source({ status: OrderStatusEnum.PENDING }),
      ).service.renewalEstimate(userId, String(bookingId), 1, NOW),
    ).rejects.toThrow(RENEWAL_NEEDS_CONFIRMED);
    await expect(
      build(null).service.renewalEstimate(userId, String(bookingId), 1, NOW),
    ).rejects.toThrow(NotFoundException);
  });
});

describe('OrderService.requestRenewal', () => {
  it('books the board again as a Pay Later renewal', async () => {
    const { service } = build();
    const initiate = jest
      .spyOn(service, 'initiateOrderPayment')
      .mockResolvedValue({
        _id: 'order-2',
        bookingRef: 'VAAD-BK-0091',
        totalAmount: 528750,
        bookings: [
          {
            _id: 'booking-2',
            reference: 'ORD-2',
            status: OrderStatusEnum.PENDING,
            startDate: new Date('2026-12-15T00:00:00.000Z'),
            endDate: new Date('2027-01-14T23:00:00.000Z'),
            durationInMonths: 1,
          },
        ],
      } as unknown as Order);

    const result = await service.requestRenewal(
      userId,
      'customer@example.com',
      String(bookingId),
      1,
      NOW,
    );

    expect(initiate).toHaveBeenCalledWith(
      userId,
      expect.objectContaining({
        orderItems: [
          {
            billboardId: String(boardId),
            durationInMonths: 1,
            startDate: '2026-12-15',
          },
        ],
        brandName: 'VAAD Limited',
        documents: ['https://bucket/art.pdf'],
        paymentType: PaymentType.PAY_LATER,
        acceptTermsAndConditions: true,
      }),
      'customer@example.com',
      bookingId,
    );
    expect(result).toMatchObject({
      orderId: 'order-2',
      bookingId: 'booking-2',
      bookingStatus: OrderStatusEnum.PENDING,
      renewedFrom: bookingId,
      durationInMonths: 1,
      totalAmount: 528750,
    });
  });

  it('refuses a second open renewal', async () => {
    const { service } = build(source(), {
      _id: new Types.ObjectId(),
      reference: 'ORD-2',
      status: OrderStatusEnum.PENDING,
    });
    const initiate = jest.spyOn(service, 'initiateOrderPayment');
    await expect(
      service.requestRenewal(userId, 'c@x.com', String(bookingId), 1, NOW),
    ).rejects.toThrow(RENEWAL_ALREADY_REQUESTED);
    expect(initiate).not.toHaveBeenCalled();
  });
});

describe('OrderService renewal pricing', () => {
  type PriceOrder = (
    items: { billboardId: string; durationInMonths: number; startDate: Date }[],
    now: Date,
    renewal: boolean,
  ) => Promise<{ total: number }>;
  const item = {
    billboardId: String(boardId),
    durationInMonths: 1,
    startDate: '2026-12-15' as unknown as Date,
  };

  it('lets a renewal book a board its own campaign holds', async () => {
    const { service } = build();
    const priceOrder = (
      service as unknown as { priceOrder: PriceOrder }
    ).priceOrder.bind(service);

    await expect(priceOrder([item], NOW, true)).resolves.toMatchObject({
      total: 528750,
    });
    await expect(priceOrder([item], NOW, false)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('still needs the board to be approved', async () => {
    const { service } = build();
    presented.approvalStatus = BillBoardApprovalEnum.PENDING;
    const priceOrder = (
      service as unknown as { priceOrder: PriceOrder }
    ).priceOrder.bind(service);
    try {
      await expect(priceOrder([item], NOW, true)).rejects.toThrow(
        'This board is not open for booking',
      );
    } finally {
      presented.approvalStatus = BillBoardApprovalEnum.Approved;
    }
  });
});
