import { partnerLinksStub, pricingStub } from './pricing-stubs.spec-helper';
import { FileService } from 'src/file/service/file.service';
import { TransactionService } from 'src/transaction/service/transaction.service';
import { CartService } from './cart.service';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { ActivityService } from 'src/activity/service/activity.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import mongoose, { Model } from 'mongoose';
import { BillboardService } from 'src/billboard/service/billboard.service';
import { DeploymentStatusEnum, OrderStatusEnum } from '../enum/order.enum';
import {
  Booking,
  BookingSchema,
  recordDeploymentStage,
  startDeploymentOnConfirm,
} from '../schema/booking.schema';
import { Order } from '../schema/order.schema';
import { OrderService } from './order.service';
import { PaymentService } from './payment.service';

const transactions = { start: jest.fn().mockResolvedValue(undefined) };

jest.mock('src/billboard/service/billboard.service', () => ({
  BillboardService: class {},
}));

const BookingModel = mongoose.model(
  'BookingDeploymentSpec',
  BookingSchema,
) as unknown as Model<Booking>;

function runUpdateHooks(update: Record<string, any>) {
  startDeploymentOnConfirm(update);
  return update;
}

describe('Booking deployment status on confirm', () => {
  it('starts confirmed bookings at AWAITING_DEPLOYMENT', async () => {
    const booking = new BookingModel({ status: OrderStatusEnum.CONFIRMED });
    await booking.validate();
    expect(booking.deploymentStatus).toBe(
      DeploymentStatusEnum.AWAITING_DEPLOYMENT,
    );
  });

  it('leaves pending bookings out of deployment', async () => {
    const booking = new BookingModel({});
    await booking.validate();
    expect(booking.deploymentStatus).toBeUndefined();
  });

  it('keeps a stage that is already set', async () => {
    const booking = new BookingModel({
      status: OrderStatusEnum.CONFIRMED,
      deploymentStatus: DeploymentStatusEnum.LIVE,
    });
    await booking.validate();
    expect(booking.deploymentStatus).toBe(DeploymentStatusEnum.LIVE);
  });

  it.each([
    { $set: { status: OrderStatusEnum.CONFIRMED } },
    { status: OrderStatusEnum.CONFIRMED },
  ])('adds the stage to update %j', (update) => {
    const result = runUpdateHooks(update);
    expect(result.$set.deploymentStatus).toBe(
      DeploymentStatusEnum.AWAITING_DEPLOYMENT,
    );
  });

  it('does not touch updates that are not confirmations', () => {
    const result = runUpdateHooks({
      $set: { status: OrderStatusEnum.CANCELLED },
    });
    expect(result.$set.deploymentStatus).toBeUndefined();
  });

  it('keeps a stage the update names', () => {
    const result = runUpdateHooks({
      $set: {
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: DeploymentStatusEnum.LIVE,
      },
    });
    expect(result.$set.deploymentStatus).toBe(DeploymentStatusEnum.LIVE);
  });

  it('is registered on the schema for query updates', () => {
    const hooks = (
      BookingSchema as unknown as {
        s: { hooks: { _pres: Map<string, unknown[]> } };
      }
    ).s.hooks._pres;
    for (const op of ['updateOne', 'updateMany', 'findOneAndUpdate']) {
      expect(hooks.get(op)?.length).toBeGreaterThan(0);
    }
  });
});

describe('OrderService.updateDeploymentStatus', () => {
  const id = '507f1f77bcf86cd799439011';
  const build = (found: unknown, exists: unknown) => {
    const model = {
      findOneAndUpdate: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue(found) }),
      exists: jest.fn().mockResolvedValue(exists),
    };
    const orders = {
      findById: jest.fn().mockReturnValue({
        select: () => ({
          lean: () => ({
            exec: () => Promise.resolve({ brandName: 'Glow beauty' }),
          }),
        }),
      }),
    };
    const activity = { record: jest.fn() };
    const service = new OrderService(
      orders as unknown as Model<Order>,
      {} as BillboardService,
      {} as PaymentService,
      model as unknown as Model<Booking>,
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
    return { model, service, activity };
  };

  it('records the change in the activity history', async () => {
    const updated = {
      _id: id,
      order: 'o1',
      user: 'u1',
      reference: 'ORD-1',
      deploymentStatus: DeploymentStatusEnum.LIVE,
    };
    const { service, activity } = build(updated, null);

    await service.updateDeploymentStatus(id, DeploymentStatusEnum.LIVE);

    expect(activity.record).toHaveBeenCalledWith({
      type: ActivityTypeEnum.DEPLOYMENT_STATUS_CHANGED,
      description: 'Glow beauty - ORD-1',
      status: DeploymentStatusEnum.LIVE,
      entityType: ActivityEntityEnum.BOOKING,
      entityId: id,
      actor: 'u1',
    });
  });

  it('does not record anything when the update is refused', async () => {
    const { service, activity } = build(null, { _id: id });
    await expect(
      service.updateDeploymentStatus(id, DeploymentStatusEnum.LIVE),
    ).rejects.toThrow(BadRequestException);
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('updates only confirmed bookings', async () => {
    const updated = { _id: id, deploymentStatus: DeploymentStatusEnum.LIVE };
    const { model, service } = build(updated, null);

    await expect(
      service.updateDeploymentStatus(id, DeploymentStatusEnum.LIVE),
    ).resolves.toBe(updated);
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: id, status: OrderStatusEnum.CONFIRMED },
      { $set: { deploymentStatus: DeploymentStatusEnum.LIVE } },
      { returnDocument: 'after', runValidators: true },
    );
  });

  it('rejects bookings that are not confirmed', async () => {
    const { service } = build(null, { _id: id });
    await expect(
      service.updateDeploymentStatus(id, DeploymentStatusEnum.LIVE),
    ).rejects.toThrow(BadRequestException);
  });

  it('404s for a missing booking', async () => {
    const { service } = build(null, null);
    await expect(
      service.updateDeploymentStatus(id, DeploymentStatusEnum.LIVE),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects invalid ids before querying', async () => {
    const { model, service } = build(null, null);
    await expect(
      service.updateDeploymentStatus('nope', DeploymentStatusEnum.LIVE),
    ).rejects.toThrow(BadRequestException);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('Booking deployment history', () => {
  it('dates the stage an update sets', () => {
    const now = new Date('2026-05-28T09:00:00Z');
    const update: Record<string, any> = {
      $set: { deploymentStatus: DeploymentStatusEnum.DISPATCH_TO_SITE },
    };

    recordDeploymentStage(update, now);

    expect(update.$push).toEqual({
      deploymentHistory: {
        status: DeploymentStatusEnum.DISPATCH_TO_SITE,
        at: now,
      },
    });
  });

  it('dates the first stage when a booking is confirmed', () => {
    const update: Record<string, any> = {
      $set: { status: OrderStatusEnum.CONFIRMED },
    };

    startDeploymentOnConfirm(update);
    recordDeploymentStage(update);

    expect(update.$push.deploymentHistory.status).toBe(
      DeploymentStatusEnum.AWAITING_DEPLOYMENT,
    );
  });

  it('leaves updates without a stage alone', () => {
    const update: Record<string, any> = {
      $set: { status: OrderStatusEnum.CANCELLED },
      $unset: { deploymentStatus: 1 },
    };

    recordDeploymentStage(update);

    expect(update.$push).toBeUndefined();
  });

  it('dates the stage on save', async () => {
    const booking = new BookingModel({ status: OrderStatusEnum.CONFIRMED });
    await booking.validate();

    expect(booking.deploymentHistory).toHaveLength(1);
    expect(booking.deploymentHistory?.[0].status).toBe(
      DeploymentStatusEnum.AWAITING_DEPLOYMENT,
    );
    expect(booking.deploymentHistory?.[0].at).toBeInstanceOf(Date);
  });
});
