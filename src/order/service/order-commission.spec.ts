import { Model } from 'mongoose';
import { ActivityService } from 'src/activity/service/activity.service';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { FileService } from 'src/file/service/file.service';
import {
  AmountTypeEnum,
  CommissionBaseEnum,
  CommissionScopeEnum,
  FeePayerEnum,
} from 'src/pricing/enum/pricing.enum';
import { TransactionService } from 'src/transaction/service/transaction.service';
import { CreateOrderPaymentDTO } from '../dto/order.dto';
import { PaymentType } from '../enum/payment.enum';
import { Booking } from '../schema/booking.schema';
import { Order } from '../schema/order.schema';
import { CartService } from './cart.service';
import { OrderService } from './order.service';
import { PaymentService } from './payment.service';
import { partnerLinksStub, pricingStub } from './pricing-stubs.spec-helper';

jest.mock('src/billboard/service/billboard.service', () => ({
  BillboardService: class {},
}));

const boardA = '507f1f77bcf86cd799439011';
const boardB = '507f1f77bcf86cd799439022';
const partnerA = '507f1f77bcf86cd7994390aa';

const board = (id: string, partnerId: string, extra = {}) => ({
  _id: id,
  productType: '48 Sheet',
  photos: [],
  price: 150_000,
  currentPrice: 120_000,
  partnerId,
  bookable: true,
  ...extra,
});

function build(pricing = pricingStub()) {
  const boards = [board(boardA, 'VAAD-MP-0001'), board(boardB, 'VAAD-MP-0002')];
  const insertMany = jest.fn((items: unknown[]) => Promise.resolve(items));
  const saved: Record<string, unknown>[] = [];
  function OrderModel(this: Record<string, unknown>, data: object) {
    Object.assign(this, data, { reference: 'INV-1' });
    this.save = jest.fn(() => {
      saved.push(this);
      return Promise.resolve(this);
    });
    this.populate = jest.fn().mockResolvedValue(this);
    this.toJSON = () => ({ ...this });
  }
  OrderModel.startSession = jest.fn().mockResolvedValue({
    startTransaction: jest.fn(),
    commitTransaction: jest.fn(),
    abortTransaction: jest.fn(),
    endSession: jest.fn(),
    inTransaction: () => false,
  });

  const service = new OrderService(
    OrderModel as unknown as Model<Order>,
    {
      getBillboardsByIds: jest.fn().mockResolvedValue(boards),
      presentBoards: jest.fn().mockResolvedValue(boards),
    } as unknown as BillboardService,
    {
      initializePayment: jest.fn().mockResolvedValue('https://pay'),
    } as unknown as PaymentService,
    {
      insertMany,
      distinct: () => ({ exec: () => Promise.resolve([]) }),
      find: () => ({
        select: () => ({ lean: () => ({ exec: () => Promise.resolve([]) }) }),
      }),
    } as unknown as Model<Booking>,
    { record: jest.fn() } as unknown as ActivityService,
    {
      removeBoards: jest.fn().mockResolvedValue(undefined),
    } as unknown as CartService,
    { start: jest.fn() } as unknown as TransactionService,
    {
      toReadableUrls: (urls: string[]) => Promise.resolve(urls),
      toStoredUrls: (urls: string[]) => urls,
    } as unknown as FileService,
    pricing,
    partnerLinksStub({ 'VAAD-MP-0001': partnerA }),
  );
  return { service, insertMany, saved };
}

const place = (service: OrderService) =>
  service.initiateOrderPayment(
    'user-id',
    {
      paymentType: PaymentType.PAY_LATER,
      orderItems: [
        {
          billboardId: boardA,
          durationInMonths: 2,
          startDate: new Date('2099-01-01'),
        },
        {
          billboardId: boardB,
          durationInMonths: 1,
          startDate: new Date('2099-01-01'),
        },
      ],
    } as CreateOrderPaymentDTO,
    'user@example.com',
  );

describe('OrderService: commission and checkout fee when placing an order', () => {
  it('keeps each booking’s commission, worked out with the settings of now', async () => {
    const { service, insertMany } = build(
      pricingStub(
        {},
        {
          commissionType: AmountTypeEnum.PERCENTAGE,
          rate: 10,
          calculatedOn: CommissionBaseEnum.BOARD_BOOKING_AMOUNT,
          appliesTo: CommissionScopeEnum.SELECTED_MEDIA_PARTNERS,
          mediaPartnerIds: [partnerA],
        },
      ),
    );

    await place(service);

    const [a, b] = insertMany.mock.calls[0][0] as Record<string, unknown>[];
    expect(a).toMatchObject({
      amount: 240_000,
      listPricePerMonth: 150_000,
      commissionBase: 300_000,
      commission: 30_000,
      partnerEarning: 210_000,
      mediaPartner: partnerA,
      commissionRule: { rate: 10, applied: true },
    });
    // Board B's partner isn't selected: no commission.
    expect(b).toMatchObject({
      amount: 120_000,
      commission: 0,
      partnerEarning: 120_000,
      commissionRule: { applied: false },
    });
    expect(b.mediaPartner).toBeUndefined();
  });

  it('charges the checkout fee set, and hides the commission from the customer', async () => {
    const { service } = build(
      pricingStub({
        feeType: AmountTypeEnum.FIXED,
        feeValue: 1_500,
        paidBy: FeePayerEnum.PLATFORM,
      }),
    );

    const order = (await place(service)) as unknown as Record<string, any>;

    expect(order.subtotal).toBe(360_000);
    expect(order.serviceFee).toBe(0);
    expect(order.serviceFeePaidBy).toBe(FeePayerEnum.PLATFORM);
    expect(order.totalAmount).toBe(360_000 + 27_000);
    expect(order.absorbedServiceFee).toBeUndefined();
    expect(order.bookings[0].commission).toBeUndefined();
  });

  it('does not show the normal price or partner on the Booking Summary', async () => {
    const { service } = build();
    const summary = await service.getBookingSummary([
      {
        billboardId: boardA,
        durationInMonths: 1,
        startDate: new Date('2099-01-01'),
      },
    ]);
    expect(summary.items[0]).not.toHaveProperty('listPricePerMonth');
    expect(summary.items[0]).not.toHaveProperty('partnerCode');
    expect(summary.serviceFee).toBe(12_000);
  });
});
