import { BadRequestException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { DeploymentStatusEnum, OrderStatusEnum } from '../enum/order.enum';
import { Booking } from '../schema/booking.schema';
import {
  DeploymentExpiryService,
  EXPIRY_BATCH,
} from './deployment-expiry.service';
import { OrderService } from './order.service';

jest.mock('./order.service', () => ({ OrderService: class {} }));
// @nestjs/schedule ships as ESM only, which Jest cannot load here.
jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

const now = new Date('2026-12-21T12:00:00+01:00');

function build(rows: { _id: Types.ObjectId; deploymentStatus: string }[]) {
  const query = {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(rows),
  };
  const bookings = { find: jest.fn().mockReturnValue(query) };
  const orderService = {
    updateDeploymentStatus: jest.fn().mockResolvedValue({}),
  };
  const service = new DeploymentExpiryService(
    bookings as unknown as Model<Booking>,
    orderService as unknown as OrderService,
  );
  return { service, bookings, query, orderService };
}

describe('DeploymentExpiryService.expireEndedCampaigns', () => {
  it('looks for confirmed, unexpired campaigns whose end has passed', async () => {
    const { service, bookings, query } = build([]);

    await service.expireEndedCampaigns(now);

    const [filter] = bookings.find.mock.calls[0];
    expect(filter.status).toBe(OrderStatusEnum.CONFIRMED);
    expect(filter.deploymentStatus.$nin).toEqual([
      null,
      DeploymentStatusEnum.COMPLETED,
    ]);
    expect(filter.$or[0]).toEqual({ endDate: { $lte: now } });
    // Older bookings without endDate: startDate + durationInMonths.
    expect(filter.$or[1].endDate).toBeNull();
    expect(filter.$or[1].$expr.$lte[1]).toBe(now);
    expect(query.limit).toHaveBeenCalledWith(EXPIRY_BATCH);
  });

  it('expires each one from the stage it was at', async () => {
    const live = new Types.ObjectId();
    const installing = new Types.ObjectId();
    const { service, orderService } = build([
      { _id: live, deploymentStatus: DeploymentStatusEnum.MONITORING },
      {
        _id: installing,
        deploymentStatus: DeploymentStatusEnum.INSTALLATION_ONGOING,
      },
    ]);

    const result = await service.expireEndedCampaigns(now);

    expect(result).toEqual({ expired: 2 });
    expect(orderService.updateDeploymentStatus).toHaveBeenCalledWith(
      live.toString(),
      DeploymentStatusEnum.COMPLETED,
      DeploymentStatusEnum.MONITORING,
    );
    expect(orderService.updateDeploymentStatus).toHaveBeenCalledWith(
      installing.toString(),
      DeploymentStatusEnum.COMPLETED,
      DeploymentStatusEnum.INSTALLATION_ONGOING,
    );
  });

  it('skips a campaign that changed meanwhile and goes on', async () => {
    const { service, orderService } = build([
      {
        _id: new Types.ObjectId(),
        deploymentStatus: DeploymentStatusEnum.LIVE,
      },
      {
        _id: new Types.ObjectId(),
        deploymentStatus: DeploymentStatusEnum.LIVE,
      },
    ]);
    orderService.updateDeploymentStatus.mockRejectedValueOnce(
      new BadRequestException('just updated by someone else'),
    );

    const result = await service.expireEndedCampaigns(now);

    expect(result).toEqual({ expired: 1 });
    expect(orderService.updateDeploymentStatus).toHaveBeenCalledTimes(2);
  });
});
