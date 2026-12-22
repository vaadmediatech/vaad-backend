import { AmountTypeEnum, FeePayerEnum } from 'src/pricing/enum/pricing.enum';
import { partnerLinksStub, pricingStub } from './pricing-stubs.spec-helper';
import { FileService } from 'src/file/service/file.service';
import { TransactionService } from 'src/transaction/service/transaction.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model } from 'mongoose';
import { ActivityService } from 'src/activity/service/activity.service';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { OrderStatusEnum } from '../enum/order.enum';
import { Booking } from '../schema/booking.schema';
import { Order } from '../schema/order.schema';
import { endDateOf, lagosDay, paymentTotals, placeOf } from './booking-pricing';
import { CartService } from './cart.service';
import { OrderService } from './order.service';
import { PaymentService } from './payment.service';

const transactions = { start: jest.fn().mockResolvedValue(undefined) };

jest.mock('src/billboard/service/billboard.service', () => ({
  BillboardService: class {},
}));

const DAY = 24 * 60 * 60 * 1000;
const boardA = '507f1f77bcf86cd799439011';
const boardB = '507f1f77bcf86cd799439022';
const now = new Date('2026-12-14T12:00:00+01:00');
const nextWeek = new Date('2026-12-21T00:00:00+01:00');

const shownBoard = (id: string, extra: Record<string, unknown> = {}) => ({
  _id: id,
  productType: '48 Sheet',
  mediaType: 'Static Billboard',
  locationAddress: 'Allen Avenue, Ikeja',
  state: 'Lagos',
  photos: ['https://signed/photo.jpg'],
  currentPrice: 150_000,
  bookable: true,
  unavailableReason: null,
  ...extra,
});

function build(boards: unknown[], confirmed: unknown[] = []) {
  const bookings = {
    find: jest.fn().mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(confirmed),
        }),
      }),
    }),
  };
  const billboards = {
    getBillboardsByIds: jest.fn().mockResolvedValue(boards),
    presentBoards: jest.fn().mockResolvedValue(boards),
  };
  const service = new OrderService(
    {} as Model<Order>,
    billboards as unknown as BillboardService,
    {} as PaymentService,
    bookings as unknown as Model<Booking>,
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
  return { service, bookings };
}

describe('paymentTotals', () => {
  it('by default adds a 10% service fee and 7.5% VAT on the subtotal', () => {
    // The figures on the Payment Information design.
    expect(paymentTotals([25_703])).toEqual({
      subtotal: 25_703,
      serviceFee: 2_570.3,
      serviceFeePaidBy: FeePayerEnum.CUSTOMER,
      absorbedServiceFee: 0,
      vat: 1_927.73,
      total: 30_201.03,
    });
  });

  const fee = {
    enabled: true,
    feeType: AmountTypeEnum.PERCENTAGE,
    feeValue: 2.5,
    paidBy: FeePayerEnum.CUSTOMER,
    maxFee: null,
  };

  it('charges the checkout fee set, capped at the maximum fee', () => {
    // The 2.5% / ₦600 design: 2.5% of ₦100,000 is ₦2,500, capped to ₦600.
    expect(paymentTotals([100_000], { ...fee, maxFee: 600 })).toMatchObject({
      serviceFee: 600,
      total: 100_000 + 600 + 7_500,
    });
    expect(paymentTotals([100_000], fee)).toMatchObject({ serviceFee: 2_500 });
  });

  it('charges the customer nothing when the platform absorbs the fee', () => {
    expect(
      paymentTotals([100_000], { ...fee, paidBy: FeePayerEnum.PLATFORM }),
    ).toMatchObject({
      serviceFee: 0,
      serviceFeePaidBy: FeePayerEnum.PLATFORM,
      absorbedServiceFee: 2_500,
      total: 107_500,
    });
  });

  it('charges no fee when the checkout fee is off', () => {
    expect(paymentTotals([100_000], { ...fee, enabled: false })).toMatchObject({
      serviceFee: 0,
      absorbedServiceFee: 0,
      total: 107_500,
    });
  });
});

describe('endDateOf', () => {
  it('ends on the same day of the month, months later', () => {
    expect(lagosDay(endDateOf(nextWeek, 3))).toBe('2027-03-21');
  });
});

describe('OrderService.getBookingSummary', () => {
  it('prices each board and adds the fees', async () => {
    const { service } = build([shownBoard(boardA)]);

    const summary = await service.getBookingSummary(
      [{ billboardId: boardA, durationInMonths: 3, startDate: nextWeek }],
      now,
    );

    expect(summary.count).toBe(1);
    expect(summary.items[0]).toMatchObject({
      name: '48 Sheet',
      location: 'Allen Avenue, Ikeja, Lagos',
      durationInMonths: 3,
      pricePerMonth: 150_000,
      amount: 450_000,
    });
    expect(lagosDay(summary.items[0].endDate)).toBe('2027-03-21');
    expect(summary).toMatchObject({
      subtotal: 450_000,
      serviceFee: 45_000,
      vat: 33_750,
      total: 528_750,
    });
  });

  it('refuses boards that are not bookable, saying which one', async () => {
    const { service } = build([
      shownBoard(boardA, {
        bookable: false,
        unavailableReason: 'This board is not available yet',
      }),
    ]);

    await expect(
      service.getBookingSummary(
        [{ billboardId: boardA, durationInMonths: 1, startDate: nextWeek }],
        now,
      ),
    ).rejects.toThrow('48 Sheet: This board is not available yet');
  });

  it('needs a start date', async () => {
    const { service } = build([shownBoard(boardA)]);

    await expect(
      service.getBookingSummary(
        [{ billboardId: boardA, durationInMonths: 1 } as never],
        now,
      ),
    ).rejects.toThrow('Pick a start date for 48 Sheet');
  });

  it('refuses a start date in the past but allows today', async () => {
    const { service } = build([shownBoard(boardA)]);
    const item = (startDate: Date) => [
      { billboardId: boardA, durationInMonths: 1, startDate },
    ];

    await expect(
      service.getBookingSummary(item(new Date(+now - 2 * DAY)), now),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.getBookingSummary(item(now), now),
    ).resolves.toBeDefined();
  });

  it('404s for a board that does not exist', async () => {
    const { service } = build([]);

    await expect(
      service.getBookingSummary(
        [{ billboardId: boardA, durationInMonths: 1, startDate: nextWeek }],
        now,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('refuses the same board twice in one booking', async () => {
    const { service } = build([shownBoard(boardA)]);
    const item = {
      billboardId: boardA,
      durationInMonths: 1,
      startDate: nextWeek,
    };

    await expect(service.getBookingSummary([item, item], now)).rejects.toThrow(
      'Each board can only be booked once',
    );
  });

  it('refuses dates that overlap a confirmed booking of the board', async () => {
    const { service, bookings } = build(
      [shownBoard(boardA), shownBoard(boardB, { productType: 'Gantry' })],
      [
        // Booked before endDate was stored: Dec 1 for 2 months, to Feb 1.
        {
          billboard: boardB,
          startDate: new Date('2026-12-01T00:00:00+01:00'),
          durationInMonths: 2,
        },
      ],
    );

    await expect(
      service.getBookingSummary(
        [
          { billboardId: boardA, durationInMonths: 1, startDate: nextWeek },
          { billboardId: boardB, durationInMonths: 1, startDate: nextWeek },
        ],
        now,
      ),
    ).rejects.toThrow('Gantry is already booked until 2027-02-01');
    expect(bookings.find).toHaveBeenCalledWith(
      expect.objectContaining({ status: OrderStatusEnum.CONFIRMED }),
    );
  });

  it('allows starting the day a confirmed booking ends', async () => {
    const { service } = build(
      [shownBoard(boardA)],
      [
        {
          billboard: boardA,
          startDate: new Date('2026-11-21T00:00:00+01:00'),
          endDate: nextWeek,
        },
      ],
    );

    await expect(
      service.getBookingSummary(
        [{ billboardId: boardA, durationInMonths: 1, startDate: nextWeek }],
        now,
      ),
    ).resolves.toBeDefined();
  });
});

describe('placeOf', () => {
  it('adds the state unless the address already names it', () => {
    expect(placeOf('Allen Avenue, Ikeja', 'Lagos')).toBe(
      'Allen Avenue, Ikeja, Lagos',
    );
    expect(placeOf('Lagos, Nigeria', 'Lagos')).toBe('Lagos, Nigeria');
    expect(placeOf(undefined, 'Lagos')).toBe('Lagos');
  });
});
