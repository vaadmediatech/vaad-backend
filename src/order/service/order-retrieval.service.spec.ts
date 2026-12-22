import { partnerLinksStub, pricingStub } from './pricing-stubs.spec-helper';
import { FileService } from 'src/file/service/file.service';
import { TransactionService } from 'src/transaction/service/transaction.service';
import { CartService } from './cart.service';
import { ActivityService } from 'src/activity/service/activity.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model } from 'mongoose';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { PaymentType } from '../enum/payment.enum';
import { Order } from '../schema/order.schema';
import { Booking } from '../schema/booking.schema';
import { OrderService } from './order.service';
import { PaymentService } from './payment.service';

const transactions = { start: jest.fn().mockResolvedValue(undefined) };

jest.mock('src/billboard/service/billboard.service', () => ({
  BillboardService: class {},
}));

describe('Order retrieval', () => {
  const userId = '507f1f77bcf86cd799439011';
  const id = '507f1f77bcf86cd799439012';
  let service: OrderService;
  let model: { find: jest.Mock; findOne: jest.Mock };
  let exec: jest.Mock;
  let sort: jest.Mock;

  beforeEach(() => {
    exec = jest.fn();
    sort = jest.fn().mockReturnValue({ exec });
    model = {
      find: jest.fn().mockReturnValue({ sort }),
      findOne: jest.fn().mockReturnValue({
        populate: jest.fn().mockReturnValue({ exec }),
      }),
    };
    service = new OrderService(
      model as unknown as Model<Order>,
      {} as BillboardService,
      {} as PaymentService,
      {} as Model<Booking>,
      { record: jest.fn() } as unknown as ActivityService,
      {} as CartService,
      transactions as unknown as TransactionService,
      {
        toReadableUrls: (urls: string[]) =>
          Promise.resolve(urls.map((url) => `${url}?signed=1`)),
        toStoredUrls: (urls: string[]) => urls,
      } as unknown as FileService,
      pricingStub(),
      partnerLinksStub(),
    );
  });

  it('filters pay-later orders by owner and sorts newest first', async () => {
    const orders = [{ _id: id, userId, paymentType: PaymentType.PAY_LATER }];
    exec.mockResolvedValue(orders);
    expect(await service.getPayLaterOrders(userId)).toEqual([
      { ...orders[0], documents: [] },
    ]);
    expect(model.find).toHaveBeenCalledWith({
      userId,
      paymentType: PaymentType.PAY_LATER,
    });
    expect(sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
  });

  it('returns an empty list when no pay-later orders match', async () => {
    exec.mockResolvedValue([]);
    expect(await service.getPayLaterOrders(userId)).toEqual([]);
  });

  it('retrieves an order of any payment type belonging to the user', async () => {
    const order = { _id: id, userId, paymentType: PaymentType.INSTANT };
    exec.mockResolvedValue(order);
    expect(await service.getOrderById(id, userId)).toEqual({
      ...order,
      documents: [],
    });
    expect(model.findOne).toHaveBeenCalledWith({ _id: id, userId });
  });

  it('returns documents as signed links; the database keeps the plain links', async () => {
    const url =
      'https://test-bucket.s3.eu-west-1.amazonaws.com/documents/brief.pdf';
    const order = { _id: id, userId, documents: [url] };
    exec.mockResolvedValue({ toJSON: () => ({ ...order }) });
    expect((await service.getOrderById(id, userId)).documents).toEqual([
      `${url}?signed=1`,
    ]);
    expect(order.documents).toEqual([url]);

    exec.mockResolvedValue([{ toJSON: () => ({ ...order }) }]);
    expect((await service.getPayLaterOrders(userId))[0].documents).toEqual([
      `${url}?signed=1`,
    ]);
  });

  it("hides the platform's commission and absorbed fee from the customer", async () => {
    const order = {
      _id: id,
      userId,
      absorbedServiceFee: 2500,
      bookings: [
        {
          amount: 100000,
          commission: 10000,
          commissionBase: 100000,
          commissionRule: { rate: 10 },
          partnerEarning: 90000,
          listPricePerMonth: 100000,
          mediaPartner: '507f1f77bcf86cd799439099',
        },
      ],
    };
    exec.mockResolvedValue({ toJSON: () => ({ ...order }) });

    const shown = (await service.getOrderById(id, userId)) as unknown as Record<
      string,
      unknown
    >;
    expect(shown.absorbedServiceFee).toBeUndefined();
    expect(shown.bookings).toEqual([{ amount: 100000 }]);
  });

  it('rejects invalid IDs before querying the database', async () => {
    await expect(service.getOrderById('invalid', userId)).rejects.toThrow(
      BadRequestException,
    );
    expect(model.findOne).not.toHaveBeenCalled();
  });

  it('returns not found when the ID does not match an order owned by the user', async () => {
    exec.mockResolvedValue(null);
    await expect(service.getOrderById(id, userId)).rejects.toThrow(
      NotFoundException,
    );
    expect(model.findOne).toHaveBeenCalledWith({ _id: id, userId });
  });
});
