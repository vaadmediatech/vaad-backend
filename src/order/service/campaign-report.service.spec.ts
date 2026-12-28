import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { FileService } from 'src/file/service/file.service';
import { DeploymentStatusEnum, OrderStatusEnum } from '../enum/order.enum';
import { Booking } from '../schema/booking.schema';
import {
  CampaignImage,
  CampaignImageSourceEnum,
} from '../schema/campaign-image.schema';
import {
  CampaignNextActionEnum,
  CampaignReportService,
  nextActionOf,
} from './campaign-report.service';
import { OrderService } from './order.service';
import { PartnerLinkService } from './partner-link.service';

jest.mock('./order.service', () => ({ OrderService: class {} }));

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });
const STORED = 'https://bucket.s3.eu-north-1.amazonaws.com/image/png/a.png';

const bookingId = new Types.ObjectId().toString();
const boardId = new Types.ObjectId();
const partnerAccountId = new Types.ObjectId();

function bookingRow(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(bookingId),
    reference: 'ORD-1',
    status: OrderStatusEnum.CONFIRMED,
    deploymentStatus: DeploymentStatusEnum.AWAITING_DEPLOYMENT,
    startDate: new Date('2027-06-01T00:00:00.000Z'),
    durationInMonths: 2,
    createdAt: new Date('2026-12-14T10:00:00.000Z'),
    billboard: {
      _id: boardId,
      mediaType: 'Static Billboard',
      productType: '98 Sheet',
      locationAddress: 'Allen Avenue, Ikeja',
      state: 'Lagos',
      partnerId: 'VAAD-MP-0049',
    },
    ...overrides,
  };
}

function imageRow(source: CampaignImageSourceEnum, note?: string) {
  return {
    _id: new Types.ObjectId(),
    url: STORED,
    note,
    source,
    createdAt: new Date('2026-12-15T10:00:00.000Z'),
  };
}

function build({
  booking = bookingRow() as Record<string, unknown> | null,
  images = [] as ReturnType<typeof imageRow>[],
} = {}) {
  const bookingQuery = {
    select: jest.fn().mockReturnThis(),
    populate: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(booking),
  };
  const bookings = {
    findById: jest.fn().mockReturnValue(bookingQuery),
    exists: jest.fn().mockReturnValue(exec({ _id: bookingId })),
  };
  const imagesModel = {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnValue({ lean: () => exec(images) }),
    }),
    countDocuments: jest.fn().mockReturnValue(exec(0)),
    insertMany: jest.fn().mockResolvedValue([]),
    findOneAndDelete: jest.fn(),
    exists: jest.fn().mockReturnValue(exec(null)),
  };
  const fileService = {
    toReadableUrls: jest.fn((urls: string[]) =>
      Promise.resolve(urls.map((url) => `${url}?signed`)),
    ),
    isStoredUrl: jest.fn((url: string) => url === STORED),
    deleteStoredFiles: jest.fn().mockResolvedValue(undefined),
  };
  const orderService = {
    updateDeploymentStatus: jest.fn().mockResolvedValue({ ok: true }),
    assertBookingPaid: jest.fn().mockResolvedValue(undefined),
  };
  const partnerLinks = {
    accountIdOf: jest.fn().mockResolvedValue(partnerAccountId),
  };
  const service = new CampaignReportService(
    bookings as unknown as Model<Booking>,
    imagesModel as unknown as Model<CampaignImage>,
    fileService as unknown as FileService,
    orderService as unknown as OrderService,
    partnerLinks as unknown as PartnerLinkService,
  );
  return { service, bookings, imagesModel, fileService, orderService };
}

describe('nextActionOf', () => {
  it.each([
    [OrderStatusEnum.CONFIRMED, undefined, CampaignNextActionEnum.GO_LIVE],
    [
      OrderStatusEnum.CONFIRMED,
      DeploymentStatusEnum.INSTALLATION_ONGOING,
      CampaignNextActionEnum.GO_LIVE,
    ],
    [
      OrderStatusEnum.CONFIRMED,
      DeploymentStatusEnum.LIVE,
      CampaignNextActionEnum.COMPLETE,
    ],
    [OrderStatusEnum.CONFIRMED, DeploymentStatusEnum.COMPLETED, null],
    [OrderStatusEnum.RESERVED, undefined, null],
  ])('%s / %s gives %s', (status, deployment, expected) => {
    expect(nextActionOf(status, deployment)).toBe(expected);
  });
});

describe('CampaignReportService.getReport', () => {
  it('splits admin and partner images and signs their links', async () => {
    const { service } = build({
      images: [
        imageRow(CampaignImageSourceEnum.ADMIN, 'Now live'),
        imageRow(CampaignImageSourceEnum.MEDIA_PARTNER),
      ],
    });

    const report = await service.getReport(bookingId);

    expect(report.campaign).toMatchObject({
      boardType: 'Static Billboard - 98 Sheet',
      boardLocation: 'Allen Avenue, Ikeja, Lagos',
      partnerId: 'VAAD-MP-0049',
      mediaPartnerId: partnerAccountId,
      campaignStatus: DeploymentStatusEnum.AWAITING_DEPLOYMENT,
    });
    expect(report.campaign.bookingPeriod.endDate).toEqual(
      new Date('2027-08-01T00:00:00.000Z'),
    );
    expect(report.images).toHaveLength(1);
    expect(report.images[0]).toMatchObject({
      url: `${STORED}?signed`,
      note: 'Now live',
      label: 'Static Billboard - 98 Sheet',
    });
    expect(report.partnerImages).toHaveLength(1);
    expect(report.nextAction).toBe(CampaignNextActionEnum.GO_LIVE);
    expect(report.canGoLive).toBe(true);
  });

  it('cannot go live without an admin image', async () => {
    const { service } = build({
      images: [imageRow(CampaignImageSourceEnum.MEDIA_PARTNER)],
    });

    const report = await service.getReport(bookingId);

    expect(report.canGoLive).toBe(false);
  });

  it('404s for a missing or malformed booking id', async () => {
    await expect(build().service.getReport('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      build({ booking: null }).service.getReport(bookingId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('CampaignReportService.addImages', () => {
  const adminId = new Types.ObjectId().toString();

  it('saves each image with the shared, trimmed note', async () => {
    const { service, imagesModel } = build();

    await service.addImages(bookingId, adminId, {
      images: [STORED, STORED],
      note: '  Now live  ',
    });

    const saved = imagesModel.insertMany.mock.calls[0][0];
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({
      url: STORED,
      note: 'Now live',
      source: CampaignImageSourceEnum.ADMIN,
    });
    expect(String(saved[0].uploadedBy)).toBe(adminId);
  });

  it('only takes confirmed bookings', async () => {
    const { service, imagesModel } = build({
      booking: bookingRow({ status: OrderStatusEnum.RESERVED }),
    });

    await expect(
      service.addImages(bookingId, adminId, { images: [STORED] }),
    ).rejects.toThrow(
      'Campaign images can only be added to confirmed bookings',
    );
    expect(imagesModel.insertMany).not.toHaveBeenCalled();
  });

  it('refuses links that are not in our storage', async () => {
    const { service } = build();

    await expect(
      service.addImages(bookingId, adminId, {
        images: ['https://elsewhere.com/x.png'],
      }),
    ).rejects.toThrow('Upload each image');
  });

  it('caps a campaign at 50 images', async () => {
    const { service, imagesModel } = build();
    imagesModel.countDocuments.mockReturnValue(exec(50));

    await expect(
      service.addImages(bookingId, adminId, { images: [STORED] }),
    ).rejects.toThrow('at most 50 images');
  });
});

describe('CampaignReportService.removeImage', () => {
  it('deletes the file when no other image uses it', async () => {
    const { service, imagesModel, fileService } = build();
    imagesModel.findOneAndDelete.mockReturnValue({
      lean: () => exec(imageRow(CampaignImageSourceEnum.ADMIN)),
    });

    await service.removeImage(bookingId, new Types.ObjectId().toString());

    expect(imagesModel.findOneAndDelete.mock.calls[0][0].source).toBe(
      CampaignImageSourceEnum.ADMIN,
    );
    expect(fileService.deleteStoredFiles).toHaveBeenCalledWith([STORED]);
  });

  it('keeps a file another image still uses', async () => {
    const { service, imagesModel, fileService } = build();
    imagesModel.findOneAndDelete.mockReturnValue({
      lean: () => exec(imageRow(CampaignImageSourceEnum.ADMIN)),
    });
    imagesModel.exists.mockReturnValue(exec({ _id: 'other' }));

    await service.removeImage(bookingId, new Types.ObjectId().toString());

    expect(fileService.deleteStoredFiles).not.toHaveBeenCalled();
  });

  it('404s for an unknown image', async () => {
    const { service, imagesModel } = build();
    imagesModel.findOneAndDelete.mockReturnValue({ lean: () => exec(null) });

    await expect(
      service.removeImage(bookingId, new Types.ObjectId().toString()),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.removeImage(bookingId, 'nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('CampaignReportService awaiting payment', () => {
  const unpaid = new BadRequestException(
    'This booking is awaiting payment. The campaign can start once the customer has paid',
  );

  it('will not move an unpaid campaign to any stage', async () => {
    const { service, orderService } = build();
    orderService.assertBookingPaid.mockRejectedValue(unpaid);

    await expect(
      service.updateDeploymentStatus(
        bookingId,
        DeploymentStatusEnum.DISPATCH_TO_SITE,
      ),
    ).rejects.toThrow(unpaid);
    expect(orderService.assertBookingPaid).toHaveBeenCalledWith(bookingId);
    expect(orderService.updateDeploymentStatus).not.toHaveBeenCalled();
  });
});

describe('CampaignReportService.updateDeploymentStatus', () => {
  it('refuses LIVE for a confirmed booking with no images', async () => {
    const { service, orderService } = build();

    await expect(
      service.updateDeploymentStatus(bookingId, DeploymentStatusEnum.LIVE),
    ).rejects.toThrow(
      new BadRequestException(
        'Add at least one campaign image before going live',
      ),
    );
    expect(orderService.updateDeploymentStatus).not.toHaveBeenCalled();
  });

  it('goes LIVE once an admin image exists', async () => {
    const { service, imagesModel, orderService } = build();
    imagesModel.exists.mockReturnValue(exec({ _id: 'image' }));

    await service.updateDeploymentStatus(bookingId, DeploymentStatusEnum.LIVE);

    expect(orderService.updateDeploymentStatus).toHaveBeenCalledWith(
      bookingId,
      DeploymentStatusEnum.LIVE,
      undefined,
    );
  });

  it("leaves unconfirmed bookings to OrderService's own error", async () => {
    const { service, bookings, orderService } = build();
    bookings.exists.mockReturnValue(exec(null));

    await service.updateDeploymentStatus(bookingId, DeploymentStatusEnum.LIVE);

    expect(orderService.updateDeploymentStatus).toHaveBeenCalled();
  });

  it('does not check images for other stages', async () => {
    const { service, imagesModel, orderService } = build();

    await service.updateDeploymentStatus(
      bookingId,
      DeploymentStatusEnum.COMPLETED,
    );

    expect(imagesModel.exists).not.toHaveBeenCalled();
    expect(orderService.updateDeploymentStatus).toHaveBeenCalled();
  });
});

describe('CampaignReportService.completeStage', () => {
  it('moves the campaign one stage on, only from where it is', async () => {
    const { service, orderService } = build({
      booking: bookingRow({
        deploymentStatus: DeploymentStatusEnum.DISPATCH_TO_SITE,
      }),
    });
    orderService.updateDeploymentStatus.mockResolvedValue({
      _id: new Types.ObjectId(bookingId),
      status: OrderStatusEnum.CONFIRMED,
      deploymentStatus: DeploymentStatusEnum.INSTALLATION_ONGOING,
      deploymentHistory: [],
    });

    const result = await service.completeStage(bookingId);

    expect(orderService.updateDeploymentStatus).toHaveBeenCalledWith(
      bookingId,
      DeploymentStatusEnum.INSTALLATION_ONGOING,
      DeploymentStatusEnum.DISPATCH_TO_SITE,
    );
    expect(result.deploymentStatus).toBe(
      DeploymentStatusEnum.INSTALLATION_ONGOING,
    );
    expect(result.deploymentTracker.stages).toHaveLength(3);
  });

  it('needs a campaign image to go Live', async () => {
    const { service, orderService } = build({
      booking: bookingRow({
        deploymentStatus: DeploymentStatusEnum.INSTALLATION_ONGOING,
      }),
    });

    await expect(service.completeStage(bookingId)).rejects.toThrow(
      'Add at least one campaign image before going live',
    );
    expect(orderService.updateDeploymentStatus).not.toHaveBeenCalled();
  });

  it('moves Live to Monitoring, then Monitoring to Expired', async () => {
    for (const [from, to] of [
      [DeploymentStatusEnum.LIVE, DeploymentStatusEnum.MONITORING],
      [DeploymentStatusEnum.MONITORING, DeploymentStatusEnum.COMPLETED],
    ]) {
      const { service, orderService } = build({
        booking: bookingRow({ deploymentStatus: from }),
      });
      orderService.updateDeploymentStatus.mockResolvedValue({
        _id: new Types.ObjectId(bookingId),
        status: OrderStatusEnum.CONFIRMED,
        deploymentStatus: to,
      });

      await service.completeStage(bookingId);

      expect(orderService.updateDeploymentStatus).toHaveBeenCalledWith(
        bookingId,
        to,
        from,
      );
    }
  });

  it('refuses an expired campaign and an unconfirmed booking', async () => {
    const expired = build({
      booking: bookingRow({
        deploymentStatus: DeploymentStatusEnum.COMPLETED,
      }),
    });
    await expect(expired.service.completeStage(bookingId)).rejects.toThrow(
      'This campaign has already expired',
    );

    const pending = build({
      booking: bookingRow({
        status: OrderStatusEnum.PENDING,
        deploymentStatus: undefined,
      }),
    });
    await expect(pending.service.completeStage(bookingId)).rejects.toThrow(
      'Only confirmed bookings can be deployed',
    );
  });

  it('shows Complete on the report at Monitoring too', () => {
    expect(
      nextActionOf(OrderStatusEnum.CONFIRMED, DeploymentStatusEnum.MONITORING),
    ).toBe(CampaignNextActionEnum.COMPLETE);
  });
});
