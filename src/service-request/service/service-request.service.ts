import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { DateTime } from 'luxon';
import { Model, Types } from 'mongoose';
import { ActivityService } from 'src/activity/service/activity.service';
import {
  ActivityEntityEnum,
  ActivityTypeEnum,
} from 'src/activity/enum/activity.enum';
import { FileService, UploadedFileLike } from 'src/file/service/file.service';
import { TIME_ZONE } from 'src/order/service/booking-pricing';
import { metric } from 'src/transaction/service/admin-transaction.service';
import {
  CreateArconRequestDto,
  CreateQuoteRequestDto,
  ServiceContactDto,
  ServiceRequestFilterDto,
} from '../dto/service-request.dto';
import {
  SERVICE_FORM_OPTIONS,
  SERVICE_TYPE_LABELS,
  ServiceTypeEnum,
} from '../enum/service-request.enum';
import { ServiceRequest } from '../schema/service-request.schema';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Start of a Lagos day given as YYYY-MM-DD. */
const lagosDay = (date: string) =>
  DateTime.fromISO(date, { zone: TIME_ZONE }).startOf('day');

type ServiceRequestRow = ServiceRequest & { _id: Types.ObjectId };

/** The two ARCON uploads, in the order the details page shows them. */
const ARCON_DOCUMENTS = [
  {
    key: 'authorizationLetter',
    field: 'authorizationLetterUrl',
    label: "Advertiser's authorization letter",
  },
  {
    key: 'creativeMaterial',
    field: 'creativeMaterialUrl',
    label: 'Advertising artwork or creative material',
  },
] as const;

/**
 * The Services pages: Get a Quick Quote (Print, Television, Radio, Digital
 * Marketing) and Request ARCON Vetting on the web app, and the admin
 * Service Request page (cards, All services table, Details).
 */
@Injectable()
export class ServiceRequestService {
  constructor(
    @InjectModel(ServiceRequest.name)
    private readonly requests: Model<ServiceRequest>,
    private readonly fileService: FileService,
    private readonly activityService: ActivityService,
  ) {}

  /** The web forms' dropdowns. */
  getOptions() {
    return {
      mediaTypes: [
        ServiceTypeEnum.PRINT,
        ServiceTypeEnum.TELEVISION,
        ServiceTypeEnum.RADIO,
        ServiceTypeEnum.DIGITAL_MARKETING,
      ].map((value) => ({ value, label: SERVICE_TYPE_LABELS[value] })),
      ...SERVICE_FORM_OPTIONS,
    };
  }

  /** Get a Quick Quote (Submit). */
  async createQuote(dto: CreateQuoteRequestDto, userId?: string) {
    let commencementDate: Date | undefined;
    if (dto.commencementDate) {
      const day = lagosDay(dto.commencementDate);
      if (day < this.today()) {
        throw new BadRequestException(
          'Commencement date cannot be in the past',
        );
      }
      commencementDate = day.toJSDate();
    }

    const created = await this.requests.create({
      serviceType: dto.mediaType,
      contact: this.contactOf(dto.contact),
      quote: {
        brandName: dto.brandName,
        companyAddress: dto.companyAddress || undefined,
        campaignObjective: dto.campaignObjective || undefined,
        campaignBudget: dto.campaignBudget || undefined,
        campaignTiming: dto.campaignTiming || undefined,
        desiredConsumerAction: dto.desiredConsumerAction || undefined,
        location: dto.location || undefined,
        targetAudience: dto.targetAudience || undefined,
        commencementDate,
        deliverables: dto.deliverables || undefined,
        campaignDuration: dto.campaignDuration || undefined,
        campaignDetails: dto.campaignDetails || undefined,
      },
      user: this.userOf(userId),
    });
    await this.recordSubmitted(created, dto.brandName, userId);
    return this.submitted(created);
  }

  /**
   * One ARCON document (authorization letter or creative material): PDF,
   * JPG or PNG, 5 MB at most, checked by its contents.
   */
  async uploadArconDocument(file: UploadedFileLike | undefined) {
    const stored = await this.fileService.uploadReceipt(file);
    const [previewUrl] = await this.fileService.toReadableUrls([stored.url]);
    return {
      fileUrl: stored.url,
      previewUrl,
      name: stored.name ?? null,
      size: stored.size ?? null,
      contentType: stored.contentType,
      uploadedAt: (stored as { createdAt?: Date }).createdAt ?? null,
    };
  }

  /** Request ARCON Vetting (Submit). Needs a signed-in customer. */
  async createArcon(dto: CreateArconRequestDto, userId: string) {
    const proposedStart = lagosDay(dto.proposedStartDate);
    const campaignStart = lagosDay(dto.campaignStartDate);
    const campaignEnd = lagosDay(dto.campaignEndDate);
    if (proposedStart < this.today()) {
      throw new BadRequestException(
        'Proposed campaign start date cannot be in the past',
      );
    }
    if (campaignEnd < campaignStart) {
      throw new BadRequestException(
        'Campaign end date cannot be before its start date',
      );
    }

    const [authorizationLetterUrl, creativeMaterialUrl] = await Promise.all([
      this.storedDocument(
        dto.authorizationLetterUrl,
        "Upload the advertiser's authorization letter",
      ),
      this.storedDocument(
        dto.creativeMaterialUrl,
        'Upload the advertising artwork or creative material',
      ),
    ]);

    const created = await this.requests.create({
      serviceType: ServiceTypeEnum.ARCON_VETTING,
      contact: this.contactOf(dto.contact),
      arcon: {
        companyName: dto.companyName,
        companyAddress: dto.companyAddress,
        applicantType: dto.applicantType,
        brandName: dto.brandName,
        campaignTitle: dto.campaignTitle,
        proposedStartDate: proposedStart.toJSDate(),
        advertisingMedium: dto.advertisingMedium,
        arconRenewal: dto.arconRenewal,
        campaignStartDate: campaignStart.toJSDate(),
        campaignEndDate: campaignEnd.toJSDate(),
        authorizationLetterUrl,
        creativeMaterialUrl,
      },
      user: this.userOf(userId),
    });
    await this.recordSubmitted(created, dto.campaignTitle, userId);
    return this.submitted(created);
  }

  /**
   * The six cards: All services and one per service type, each the number
   * of requests now and as it stood 7 days ago.
   */
  async getStats(now = new Date()) {
    const weekAgo = new Date(now.getTime() - WEEK_MS);
    const rows = await this.requests
      .aggregate<{
        _id: ServiceTypeEnum;
        count: number;
        lastWeek: number;
      }>([
        {
          $group: {
            _id: '$serviceType',
            count: { $sum: 1 },
            lastWeek: {
              $sum: { $cond: [{ $lte: ['$createdAt', weekAgo] }, 1, 0] },
            },
          },
        },
      ])
      .exec();

    const of = (type: ServiceTypeEnum) => {
      const row = rows.find((r) => r._id === type);
      return metric(row?.count ?? 0, row?.lastWeek ?? 0);
    };
    const sum = (key: 'count' | 'lastWeek') =>
      rows.reduce((total, row) => total + row[key], 0);

    return {
      allServices: metric(sum('count'), sum('lastWeek')),
      print: of(ServiceTypeEnum.PRINT),
      television: of(ServiceTypeEnum.TELEVISION),
      radio: of(ServiceTypeEnum.RADIO),
      digitalMarketing: of(ServiceTypeEnum.DIGITAL_MARKETING),
      arconVetting: of(ServiceTypeEnum.ARCON_VETTING),
    };
  }

  /** All services: newest first, paged. */
  async list(filter: ServiceRequestFilterDto) {
    const { page = 1, limit = 10 } = filter;
    const match = this.match(filter);
    const [rows, count] = await Promise.all([
      this.requests
        .find(match)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select('serviceType contact createdAt')
        .lean<ServiceRequestRow[]>()
        .exec(),
      this.requests.countDocuments(match).exec(),
    ]);
    const totalPages = Math.ceil(count / limit);
    return {
      count,
      limit,
      totalPages,
      currentPage: page,
      nextPage: page < totalPages ? page + 1 : null,
      foundItems: rows.map((row) => ({
        serviceRequestId: row._id,
        name: row.contact.name,
        email: row.contact.email,
        date: row.createdAt,
        serviceType: row.serviceType,
        serviceTypeLabel: SERVICE_TYPE_LABELS[row.serviceType],
      })),
    };
  }

  /** Details (eye icon), with signed links to any uploaded documents. */
  async getOne(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Service request not found');
    }
    const request = await this.requests
      .findById(id)
      .lean<ServiceRequestRow>()
      .exec();
    if (!request) throw new NotFoundException('Service request not found');

    const contact = {
      name: request.contact.name,
      phone: request.contact.phone,
      company: request.contact.company ?? null,
      email: request.contact.email,
    };
    const base = {
      serviceRequestId: request._id,
      serviceType: request.serviceType,
      serviceTypeLabel: SERVICE_TYPE_LABELS[request.serviceType],
      date: request.createdAt,
      contact,
    };

    if (request.arcon) {
      const arcon = request.arcon;
      return {
        ...base,
        quote: null,
        arcon: {
          companyName: arcon.companyName,
          companyAddress: arcon.companyAddress,
          applicantType: arcon.applicantType,
          brandName: arcon.brandName,
          campaignTitle: arcon.campaignTitle,
          proposedStartDate: arcon.proposedStartDate,
          advertisingMedium: arcon.advertisingMedium,
          arconRenewal: arcon.arconRenewal,
          campaignStartDate: arcon.campaignStartDate,
          campaignEndDate: arcon.campaignEndDate,
        },
        documents: await Promise.all(
          ARCON_DOCUMENTS.map(({ key, field, label }) =>
            this.documentCard(key, label, arcon[field]),
          ),
        ),
      };
    }

    const quote = request.quote;
    return {
      ...base,
      quote: {
        brandName: quote?.brandName ?? null,
        companyAddress: quote?.companyAddress ?? null,
        campaignObjective: quote?.campaignObjective ?? null,
        campaignBudget: quote?.campaignBudget ?? null,
        campaignTiming: quote?.campaignTiming ?? null,
        desiredConsumerAction: quote?.desiredConsumerAction ?? null,
        location: quote?.location ?? null,
        targetAudience: quote?.targetAudience ?? null,
        commencementDate: quote?.commencementDate ?? null,
        deliverables: quote?.deliverables ?? null,
        campaignDuration: quote?.campaignDuration ?? null,
        mediaType: SERVICE_TYPE_LABELS[request.serviceType],
        campaignDetails: quote?.campaignDetails ?? null,
      },
      arcon: null,
      documents: [],
    };
  }

  private async documentCard(key: string, label: string, url: string) {
    const [stored, [signed]] = await Promise.all([
      this.fileService.findStored(url),
      this.fileService.toReadableUrls([url]),
    ]);
    return {
      key,
      label,
      url: signed,
      name: stored?.name ?? null,
      size: stored?.size ?? null,
      contentType: stored?.contentType ?? null,
      uploadedAt: stored?.createdAt ?? null,
    };
  }

  /**
   * A document URL the form sent back: it must be an upload in our bucket
   * (signed preview links are turned back into the plain URL).
   */
  private async storedDocument(url: string, message: string) {
    if (!this.fileService.isStoredUrl(url)) {
      throw new BadRequestException(message);
    }
    const [plain] = this.fileService.toStoredUrls([url]);
    const stored = await this.fileService.findStored(plain);
    if (!stored) throw new BadRequestException(message);
    return plain;
  }

  private match(filter: ServiceRequestFilterDto) {
    const match: Record<string, unknown> = {};
    if (filter.serviceType) match.serviceType = filter.serviceType;
    if (filter.from || filter.to) {
      match.createdAt = {
        ...(filter.from ? { $gte: lagosDay(filter.from).toJSDate() } : {}),
        ...(filter.to
          ? { $lt: lagosDay(filter.to).plus({ days: 1 }).toJSDate() }
          : {}),
      };
    }
    const search = filter.search?.trim();
    if (search) {
      const pattern = { $regex: escapeRegex(search), $options: 'i' };
      match.$or = [
        { 'contact.name': pattern },
        { 'contact.email': pattern },
        { 'contact.company': pattern },
        { 'quote.brandName': pattern },
        { 'arcon.companyName': pattern },
        { 'arcon.brandName': pattern },
      ];
    }
    return match;
  }

  private contactOf(contact: ServiceContactDto) {
    return {
      name: contact.name,
      phone: contact.phone,
      company: contact.company || undefined,
      email: contact.email.toLowerCase(),
    };
  }

  private userOf(userId?: string) {
    return userId && Types.ObjectId.isValid(userId)
      ? new Types.ObjectId(userId)
      : undefined;
  }

  private today() {
    return DateTime.now().setZone(TIME_ZONE).startOf('day');
  }

  private recordSubmitted(
    request: {
      _id: Types.ObjectId;
      serviceType: ServiceTypeEnum;
      contact: { name: string };
    },
    title: string,
    userId?: string,
  ) {
    const actor = this.userOf(userId);
    return this.activityService.record({
      type: ActivityTypeEnum.SERVICE_REQUEST_SUBMITTED,
      description: `${SERVICE_TYPE_LABELS[request.serviceType]}: ${title}`,
      ...(actor ? { actor } : { subDescription: request.contact.name }),
      entityType: ActivityEntityEnum.SERVICE_REQUEST,
      entityId: request._id,
    });
  }

  /** What the web form gets back after Submit. */
  private submitted(request: {
    _id: Types.ObjectId;
    serviceType: ServiceTypeEnum;
    createdAt: Date;
  }) {
    return {
      serviceRequestId: request._id,
      serviceType: request.serviceType,
      serviceTypeLabel: SERVICE_TYPE_LABELS[request.serviceType],
      createdAt: request.createdAt,
      message:
        'Your request has been received. Our team will contact you shortly.',
    };
  }
}
