import { partnerLinksStub, pricingStub } from './pricing-stubs.spec-helper';
import { FileService } from 'src/file/service/file.service';
import { TransactionService } from 'src/transaction/service/transaction.service';
import { CartService } from './cart.service';
import { ActivityService } from 'src/activity/service/activity.service';
import { Model } from 'mongoose';
import { OrderService } from './order.service';
import { Order, OrderSchema } from '../schema/order.schema';
import { PaymentService } from './payment.service';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { CreateOrderPaymentDTO } from '../dto/order.dto';
import { PaymentStatusEnum, PaymentType } from '../enum/payment.enum';
import { Booking } from '../schema/booking.schema';

const transactions = { start: jest.fn().mockResolvedValue(undefined) };
beforeEach(() => transactions.start.mockClear());

jest.mock('src/billboard/service/billboard.service', () => ({
  BillboardService: class {},
}));

describe('Order payment routing', () => {
  const billboardId = '507f1f77bcf86cd799439011';
  const startDate = new Date(Date.now() + 7 * 24 * 3600 * 1000);
  const bankAccount = {
    reference: 'bank-transfer-reference',
    bankName: 'Test Bank',
    accountName: 'VAAD',
    accountNumber: '0123456789',
    expiresAt: new Date(Date.now() + 3600000),
  };

  it.each([PaymentType.PAY_LATER, PaymentType.INSTANT])(
    'persists payment instructions for %s',
    async (paymentType) => {
      const save = jest.fn().mockImplementation(function (this: Order) {
        return Promise.resolve(this);
      });
      const orderModel = Object.assign(
        jest.fn().mockImplementation((data) => ({
          ...data,
          reference: 'INV-1',
          save,
          populate: jest.fn().mockResolvedValue(undefined),
        })),
        {
          startSession: jest.fn().mockResolvedValue({
            startTransaction: jest.fn(),
            commitTransaction: jest.fn().mockResolvedValue(undefined),
            abortTransaction: jest.fn().mockResolvedValue(undefined),
            inTransaction: jest.fn().mockReturnValue(false),
            endSession: jest.fn().mockResolvedValue(undefined),
          }),
        },
      );
      const payments = {
        initializeBankTransfer: jest.fn().mockResolvedValue(bankAccount),
        initializePayment: jest
          .fn()
          .mockResolvedValue('https://checkout.paystack.com/test'),
      };
      const board = {
        _id: billboardId,
        productType: '48 Sheet',
        photos: [],
        currentPrice: 100,
        bookable: true,
      };
      const billboards = {
        getBillboardsByIds: jest.fn().mockResolvedValue([board]),
        presentBoards: jest.fn().mockResolvedValue([board]),
      };
      const activity = { record: jest.fn() };
      const cart = { removeBoards: jest.fn().mockResolvedValue(undefined) };
      const service = new OrderService(
        orderModel as unknown as Model<Order>,
        billboards as unknown as BillboardService,
        payments as unknown as PaymentService,
        {
          insertMany: jest
            .fn()
            .mockImplementation((items) => Promise.resolve(items)),
          // The customer booked this board before: a renewal.
          distinct: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([billboardId]),
          }),
          find: jest.fn().mockReturnValue({
            select: jest.fn().mockReturnValue({
              lean: jest.fn().mockReturnValue({
                exec: jest.fn().mockResolvedValue([]),
              }),
            }),
          }),
        } as unknown as Model<Booking>,
        activity as unknown as ActivityService,
        cart as unknown as CartService,
        transactions as unknown as TransactionService,
        {
          toReadableUrls: (urls: string[]) => Promise.resolve(urls),
          toStoredUrls: (urls: string[]) => urls,
        } as unknown as FileService,
        pricingStub(),
        partnerLinksStub(),
      );
      const order = await service.initiateOrderPayment(
        'user-id',
        {
          paymentType,
          orderItems: [{ billboardId, durationInMonths: 2, startDate }],
        } as CreateOrderPaymentDTO,
        'user@example.com',
      );
      expect(order.bookings[0]).toMatchObject({ renewal: true });
      expect(order.subtotal).toBe(200);
      expect(order.serviceFee).toBe(20);
      expect(order.vat).toBe(15);
      expect(order.totalAmount).toBe(235);
      expect(cart.removeBoards).toHaveBeenCalledWith('user-id', [billboardId]);
      expect(order.status).toBe(PaymentStatusEnum.PENDING);
      expect(save).toHaveBeenCalledTimes(1);
      // Pay Later no longer makes a Paystack bank transfer account.
      expect(payments.initializeBankTransfer).not.toHaveBeenCalled();
      if (paymentType === PaymentType.PAY_LATER) {
        // Saved only: Paystack is called on Resume & Pay.
        expect(payments.initializePayment).not.toHaveBeenCalled();
        expect(order.paymentLink).toBeUndefined();
        expect(transactions.start).not.toHaveBeenCalled();
      } else {
        expect(payments.initializePayment).toHaveBeenCalledWith(
          'user@example.com',
          235,
          'INV-1',
          { redirect_url: undefined, cancel_url: undefined },
        );
        expect(order.paymentReference).toBe('INV-1');
        expect(order.paymentLink).toBe('https://checkout.paystack.com/test');
        // A Pending transaction, saved with the order.
        expect(transactions.start).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: 'user-id',
            amount: 235,
            paymentReference: 'INV-1',
          }),
          expect.anything(),
        );
      }
    },
  );

  it('stores bank accounts as a typed nested schema', () => {
    const path = OrderSchema.path('bankAccount');
    expect(path.schema?.path('accountNumber').instance).toBe('String');
    expect(path.schema?.path('expiresAt').instance).toBe('Date');
  });
});
