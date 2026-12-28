import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { FileService } from 'src/file/service/file.service';
import { AddCampaignImagesDto } from '../dto/campaign-report.dto';
import { DeploymentStatusEnum, OrderStatusEnum } from '../enum/order.enum';
import { Booking } from '../schema/booking.schema';
import {
  CampaignImage,
  CampaignImageSourceEnum,
} from '../schema/campaign-image.schema';
import { endDateOf, placeOf } from './booking-pricing';
import {
  deploymentTrackerOf,
  GO_LIVE_NEEDS_IMAGE,
  nextDeploymentStage,
} from './deployment-tracker';
import { OrderService } from './order.service';
import { PartnerLinkService } from './partner-link.service';

/** At most this many admin images per campaign. */
export const MAX_CAMPAIGN_IMAGES = 50;

/** What the report's top-right button does next. */
export enum CampaignNextActionEnum {
  GO_LIVE = 'GO_LIVE',
  COMPLETE = 'COMPLETE',
}

type ReportBooking = {
  _id: Types.ObjectId;
  reference: string;
  status: OrderStatusEnum;
  deploymentStatus?: DeploymentStatusEnum;
  startDate?: Date;
  endDate?: Date;
  durationInMonths?: number;
  createdAt: Date;
  billboard: {
    _id: Types.ObjectId;
    mediaType?: string;
    productType?: string;
    locationAddress?: string;
    state?: string;
    partnerId?: string;
  } | null;
};

/**
 * The button: Go Live until the campaign is live, then Complete (Live to
 * Monitoring, then Monitoring to Expired), then none.
 */
export function nextActionOf(
  status: OrderStatusEnum,
  deploymentStatus?: DeploymentStatusEnum,
): CampaignNextActionEnum | null {
  if (status !== OrderStatusEnum.CONFIRMED) return null;
  if (
    deploymentStatus === DeploymentStatusEnum.LIVE ||
    deploymentStatus === DeploymentStatusEnum.MONITORING
  ) {
    return CampaignNextActionEnum.COMPLETE;
  }
  if (deploymentStatus === DeploymentStatusEnum.COMPLETED) return null;
  return CampaignNextActionEnum.GO_LIVE;
}

/**
 * The admin Campaign Report: the campaign's details, the admin's photos
 * of the live board, and the media partner's photos.
 */
@Injectable()
export class CampaignReportService {
  constructor(
    @InjectModel(Booking.name) private readonly bookings: Model<Booking>,
    @InjectModel(CampaignImage.name)
    private readonly images: Model<CampaignImage>,
    private readonly fileService: FileService,
    private readonly orderService: OrderService,
    private readonly partnerLinks: PartnerLinkService,
  ) {}

  async getReport(bookingId: string) {
    const booking = await this.findBooking(bookingId);
    const images = await this.images
      .find({ booking: booking._id })
      .sort({ createdAt: 1, _id: 1 })
      .lean()
      .exec();

    const board = booking.billboard;
    const label =
      [board?.mediaType, board?.productType].filter(Boolean).join(' - ') ||
      null;
    const urls = await this.fileService.toReadableUrls(
      images.map((image) => image.url),
    );
    const shown = images.map((image, index) => ({
      id: image._id,
      url: urls[index],
      note: image.note ?? null,
      label,
      source: image.source,
      createdAt: image.createdAt,
    }));
    const adminImages = shown.filter(
      (image) => image.source === CampaignImageSourceEnum.ADMIN,
    );
    const nextAction = nextActionOf(booking.status, booking.deploymentStatus);

    return {
      bookingId: booking._id,
      reference: booking.reference,
      bookingStatus: booking.status,
      campaign: {
        bookingPeriod: {
          startDate: booking.startDate ?? null,
          endDate:
            booking.endDate ??
            (booking.startDate
              ? endDateOf(booking.startDate, booking.durationInMonths ?? 0)
              : null),
        },
        bookingDate: booking.createdAt,
        campaignStatus: booking.deploymentStatus ?? null,
        boardId: board?._id ?? null,
        boardType: label,
        boardLocation: board
          ? placeOf(board.locationAddress, board.state)
          : null,
        partnerId: board?.partnerId ?? null,
        // The partner's account _id, for the Media Partner ID link.
        mediaPartnerId: await this.partnerLinks.accountIdOf(board?.partnerId),
      },
      nextAction,
      canGoLive:
        nextAction === CampaignNextActionEnum.GO_LIVE && adminImages.length > 0,
      images: adminImages,
      partnerImages: shown.filter(
        (image) => image.source === CampaignImageSourceEnum.MEDIA_PARTNER,
      ),
    };
  }

  /** The Upload image dialog's Done: saves the images with their note. */
  async addImages(
    bookingId: string,
    adminId: string,
    { images, note }: AddCampaignImagesDto,
  ) {
    const booking = await this.findBooking(bookingId);
    if (booking.status !== OrderStatusEnum.CONFIRMED) {
      throw new BadRequestException(
        'Campaign images can only be added to confirmed bookings',
      );
    }
    if (images.some((url) => !this.fileService.isStoredUrl(url))) {
      throw new BadRequestException(
        'Upload each image with /files/uploads or /files/imports/images first',
      );
    }

    const existing = await this.images
      .countDocuments({
        booking: booking._id,
        source: CampaignImageSourceEnum.ADMIN,
      })
      .exec();
    if (existing + images.length > MAX_CAMPAIGN_IMAGES) {
      throw new BadRequestException(
        `A campaign report can have at most ${MAX_CAMPAIGN_IMAGES} images`,
      );
    }

    const text = note?.trim() || undefined;
    await this.images.insertMany(
      images.map((url) => ({
        booking: booking._id,
        url,
        note: text,
        source: CampaignImageSourceEnum.ADMIN,
        uploadedBy: Types.ObjectId.isValid(adminId)
          ? new Types.ObjectId(adminId)
          : undefined,
      })),
    );

    return this.getReport(bookingId);
  }

  /** Removes an admin image, and its file once nothing else uses it. */
  async removeImage(bookingId: string, imageId: string) {
    if (!Types.ObjectId.isValid(imageId)) {
      throw new NotFoundException('Campaign image not found');
    }
    const booking = await this.findBooking(bookingId);

    const removed = await this.images
      .findOneAndDelete({
        _id: imageId,
        booking: booking._id,
        source: CampaignImageSourceEnum.ADMIN,
      })
      .lean()
      .exec();
    if (!removed) throw new NotFoundException('Campaign image not found');

    if (!(await this.images.exists({ url: removed.url }).exec())) {
      await this.fileService.deleteStoredFiles([removed.url]);
    }

    return this.getReport(bookingId);
  }

  /**
   * The deployment-status route: going LIVE (the report's Go Live) needs at
   * least one admin image. Everything else is OrderService's.
   */
  async updateDeploymentStatus(
    bookingId: string,
    deploymentStatus: DeploymentStatusEnum,
    from?: DeploymentStatusEnum,
  ) {
    // Unpaid campaigns stay put, even if confirmed before this was checked.
    await this.orderService.assertBookingPaid(bookingId);
    if (
      deploymentStatus === DeploymentStatusEnum.LIVE &&
      Types.ObjectId.isValid(bookingId)
    ) {
      const hasImage = await this.images
        .exists({
          booking: new Types.ObjectId(bookingId),
          source: CampaignImageSourceEnum.ADMIN,
        })
        .exec();
      // Unconfirmed or missing bookings get OrderService's own error.
      const confirmed = await this.bookings
        .exists({ _id: bookingId, status: OrderStatusEnum.CONFIRMED })
        .exec();
      if (!hasImage && confirmed) {
        throw new BadRequestException(GO_LIVE_NEEDS_IMAGE);
      }
    }

    return this.orderService.updateDeploymentStatus(
      bookingId,
      deploymentStatus,
      from,
    );
  }

  /**
   * The tracker's Complete (and the report's Complete): moves the campaign
   * one stage on from where it is. Returns the updated tracker.
   */
  async completeStage(bookingId: string) {
    const booking = await this.findBooking(bookingId);
    if (
      booking.status !== OrderStatusEnum.CONFIRMED ||
      !booking.deploymentStatus
    ) {
      throw new BadRequestException('Only confirmed bookings can be deployed');
    }
    const next = nextDeploymentStage(booking.deploymentStatus);
    if (!next) {
      throw new BadRequestException('This campaign has already expired');
    }

    const updated = await this.updateDeploymentStatus(
      bookingId,
      next,
      booking.deploymentStatus,
    );
    return {
      bookingId: updated._id,
      deploymentStatus: updated.deploymentStatus ?? null,
      deploymentTracker: deploymentTrackerOf(
        updated,
        await this.hasAdminImage(updated._id),
      ),
    };
  }

  /** Whether the admin has added a campaign image (needed to go Live). */
  hasAdminImage(bookingId: Types.ObjectId | string) {
    return this.images
      .exists({
        booking: new Types.ObjectId(String(bookingId)),
        source: CampaignImageSourceEnum.ADMIN,
      })
      .exec()
      .then(Boolean);
  }

  private async findBooking(id: string): Promise<ReportBooking> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Booking not found');
    }
    const booking = await this.bookings
      .findById(id)
      .select(
        'reference status deploymentStatus startDate endDate durationInMonths createdAt billboard',
      )
      .populate(
        'billboard',
        'mediaType productType locationAddress state partnerId',
      )
      .lean<ReportBooking>()
      .exec();
    if (!booking) throw new NotFoundException('Booking not found');
    return booking;
  }
}
