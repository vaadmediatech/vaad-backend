import { BadRequestException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Model, Types } from 'mongoose';
import { ActivityService } from 'src/activity/service/activity.service';
import { ActivityTypeEnum } from 'src/activity/enum/activity.enum';
import { FileService } from 'src/file/service/file.service';
import {
  CreateArconRequestDto,
  CreateQuoteRequestDto,
} from '../dto/service-request.dto';
import { ServiceTypeEnum } from '../enum/service-request.enum';
import { ServiceRequest } from '../schema/service-request.schema';
import { ServiceRequestService } from './service-request.service';

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });
const BUCKET = 'https://bucket.s3.amazonaws.com/application/pdf/';

function build({
  found = null as Record<string, unknown> | null,
  stats = [] as { _id: ServiceTypeEnum; count: number; lastWeek: number }[],
  stored = true,
} = {}) {
  const findQuery = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([]),
  };
  const requests = {
    create: jest.fn((doc: Record<string, unknown>) =>
      Promise.resolve({
        _id: new Types.ObjectId(),
        ...doc,
        createdAt: new Date(),
      }),
    ),
    aggregate: jest.fn(() => exec(stats)),
    find: jest.fn<typeof findQuery, [Record<string, any>]>(() => findQuery),
    countDocuments: jest.fn(() => exec(0)),
    findById: jest.fn(() => ({ lean: () => exec(found) })),
  };
  const files = {
    isStoredUrl: jest.fn((url: string) => stored && url.startsWith(BUCKET)),
    toStoredUrls: jest.fn((urls: string[]) => urls.map((u) => u.split('?')[0])),
    findStored: jest.fn(() =>
      Promise.resolve(
        stored
          ? {
              name: 'letter.pdf',
              size: 1200,
              contentType: 'application/pdf',
              createdAt: new Date('2026-10-12T10:24:00Z'),
            }
          : null,
      ),
    ),
    toReadableUrls: jest.fn((urls: string[]) =>
      Promise.resolve(urls.map((u) => `${u}?signed`)),
    ),
    uploadReceipt: jest.fn(),
  };
  const activity = { record: jest.fn(() => Promise.resolve()) };
  const service = new ServiceRequestService(
    requests as unknown as Model<ServiceRequest>,
    files as unknown as FileService,
    activity as unknown as ActivityService,
  );
  return { service, requests, files, activity, findQuery };
}

const contact = {
  name: 'John Doe',
  phone: '08076354265',
  company: 'Skyline',
  email: 'JohnDoe@Company.com',
};

const quote = (
  overrides: Partial<CreateQuoteRequestDto> = {},
): CreateQuoteRequestDto => ({
  mediaType: ServiceTypeEnum.PRINT,
  brandName: 'Skyline',
  campaignObjective: 'Sales',
  contact,
  ...overrides,
});

const arcon = (
  overrides: Partial<CreateArconRequestDto> = {},
): CreateArconRequestDto => ({
  companyName: 'Chivita Foods Nigeria Ltd',
  companyAddress: '12 Adeola Odeku Street, Victoria Island, Lagos',
  applicantType: 'Advertiser',
  brandName: 'Chivita Foods Nigeria Ltd',
  campaignTitle: 'Launch product',
  proposedStartDate: '2099-10-01',
  advertisingMedium: 'Outdoor advertising and billboards',
  arconRenewal: true,
  campaignStartDate: '2099-10-01',
  campaignEndDate: '2099-11-12',
  authorizationLetterUrl: `${BUCKET}letter.pdf?X-Amz-Signature=abc`,
  creativeMaterialUrl: `${BUCKET}creative.pdf`,
  contact,
  ...overrides,
});

describe('Services DTOs', () => {
  it('accepts a quote with only the required fields', () => {
    const dto = plainToInstance(CreateQuoteRequestDto, {
      mediaType: 'RADIO',
      brandName: 'Skyline',
      contact: { name: 'Ada', phone: '+234 801 234 5678', email: 'a@b.co' },
    });
    expect(validateSync(dto)).toHaveLength(0);
  });

  it('refuses ARCON as a quote media type and a bad contact', () => {
    const dto = plainToInstance(CreateQuoteRequestDto, {
      mediaType: 'ARCON_VETTING',
      brandName: ' ',
      contact: { name: 'Ada', phone: 'abc', email: 'nope' },
    });
    const errors = validateSync(dto);
    expect(errors.map((e) => e.property).sort()).toEqual([
      'brandName',
      'contact',
      'mediaType',
    ]);
  });
});

describe('ServiceRequestService', () => {
  it('saves a quote, links the customer and records the activity', async () => {
    const { service, requests, activity } = build();
    const userId = new Types.ObjectId().toString();
    const result = await service.createQuote(
      quote({ commencementDate: '2099-08-01', companyAddress: '' }),
      userId,
    );

    const saved = requests.create.mock.calls[0][0] as Record<string, any>;
    expect(saved.serviceType).toBe(ServiceTypeEnum.PRINT);
    expect(saved.contact.email).toBe('johndoe@company.com');
    expect(saved.quote.companyAddress).toBeUndefined();
    expect(saved.quote.commencementDate).toBeInstanceOf(Date);
    expect(String(saved.user)).toBe(userId);
    expect(result.serviceTypeLabel).toBe('Print');
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({
        type: ActivityTypeEnum.SERVICE_REQUEST_SUBMITTED,
        description: 'Print: Skyline',
      }),
    );
  });

  it('names a signed-out visitor in the activity', async () => {
    const { service, requests, activity } = build();
    await service.createQuote(quote());
    const saved = requests.create.mock.calls[0][0] as Record<string, any>;
    expect(saved.user).toBeUndefined();
    expect(activity.record).toHaveBeenCalledWith(
      expect.objectContaining({ subDescription: 'John Doe' }),
    );
  });

  it('refuses a commencement date in the past', async () => {
    const { service, requests } = build();
    await expect(
      service.createQuote(quote({ commencementDate: '2020-01-01' })),
    ).rejects.toThrow('Commencement date cannot be in the past');
    expect(requests.create).not.toHaveBeenCalled();
  });

  it('saves an ARCON request with plain document URLs', async () => {
    const { service, requests } = build();
    const result = await service.createArcon(
      arcon(),
      new Types.ObjectId().toString(),
    );
    const saved = requests.create.mock.calls[0][0] as Record<string, any>;
    expect(saved.serviceType).toBe(ServiceTypeEnum.ARCON_VETTING);
    expect(saved.arcon.authorizationLetterUrl).toBe(`${BUCKET}letter.pdf`);
    expect(saved.arcon.creativeMaterialUrl).toBe(`${BUCKET}creative.pdf`);
    expect(saved.arcon.arconRenewal).toBe(true);
    expect(result.serviceType).toBe(ServiceTypeEnum.ARCON_VETTING);
  });

  it.each([
    [
      { campaignEndDate: '2099-09-01' },
      'Campaign end date cannot be before its start date',
    ],
    [
      { proposedStartDate: '2020-01-01' },
      'Proposed campaign start date cannot be in the past',
    ],
    [
      { authorizationLetterUrl: 'https://elsewhere.com/letter.pdf' },
      "Upload the advertiser's authorization letter",
    ],
  ])('refuses ARCON %j', async (overrides, message) => {
    const { service, requests } = build();
    await expect(
      service.createArcon(arcon(overrides), new Types.ObjectId().toString()),
    ).rejects.toThrow(message);
    expect(requests.create).not.toHaveBeenCalled();
  });

  it('refuses a document URL that was never uploaded', async () => {
    const { service } = build({ stored: false });
    await expect(
      service.createArcon(arcon(), new Types.ObjectId().toString()),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('counts each card now and a week ago', async () => {
    const { service } = build({
      stats: [
        { _id: ServiceTypeEnum.PRINT, count: 12, lastWeek: 10 },
        { _id: ServiceTypeEnum.ARCON_VETTING, count: 3, lastWeek: 0 },
      ],
    });
    const stats = await service.getStats();
    expect(stats.allServices).toEqual({
      value: 15,
      lastWeekValue: 10,
      changePercent: 50,
    });
    expect(stats.print.changePercent).toBe(20);
    expect(stats.arconVetting).toEqual({
      value: 3,
      lastWeekValue: 0,
      changePercent: null,
    });
    expect(stats.radio).toEqual({
      value: 0,
      lastWeekValue: 0,
      changePercent: null,
    });
  });

  it('filters the table by type, dates and search', async () => {
    const { service, requests } = build();
    await service.list({
      serviceType: ServiceTypeEnum.RADIO,
      from: '2026-02-01',
      to: '2026-02-28',
      search: 'john.doe',
      page: 2,
      limit: 10,
    });
    const match = requests.find.mock.calls[0][0];
    expect(match.serviceType).toBe(ServiceTypeEnum.RADIO);
    expect(match.createdAt.$gte).toEqual(new Date('2026-01-31T23:00:00Z'));
    expect(match.createdAt.$lt).toEqual(new Date('2026-02-28T23:00:00Z'));
    expect(match.$or[0]['contact.name'].$regex).toBe('john\\.doe');
  });

  it('shows ARCON details with signed document links', async () => {
    const found = {
      _id: new Types.ObjectId(),
      serviceType: ServiceTypeEnum.ARCON_VETTING,
      contact: { ...contact, email: 'johndoe@company.com' },
      arcon: {
        ...arcon(),
        authorizationLetterUrl: `${BUCKET}letter.pdf`,
        creativeMaterialUrl: `${BUCKET}creative.pdf`,
      },
      createdAt: new Date(),
    };
    const { service } = build({ found });
    const details = await service.getOne(String(found._id));
    expect(details.quote).toBeNull();
    expect(details.arcon?.campaignTitle).toBe('Launch product');
    expect(details.documents).toEqual([
      expect.objectContaining({
        key: 'authorizationLetter',
        url: `${BUCKET}letter.pdf?signed`,
        name: 'letter.pdf',
        size: 1200,
      }),
      expect.objectContaining({ key: 'creativeMaterial' }),
    ]);
  });

  it('shows quote details with nulls for empty fields', async () => {
    const found = {
      _id: new Types.ObjectId(),
      serviceType: ServiceTypeEnum.TELEVISION,
      contact: { name: 'Ada', phone: '0801', email: 'a@b.co' },
      quote: { brandName: 'Skyline' },
      createdAt: new Date(),
    };
    const { service } = build({ found });
    const details = await service.getOne(String(found._id));
    expect(details.contact.company).toBeNull();
    expect(details.quote).toMatchObject({
      brandName: 'Skyline',
      deliverables: null,
      mediaType: 'Television',
    });
    expect(details.documents).toEqual([]);
  });

  it('404s an unknown or malformed id', async () => {
    const { service } = build();
    await expect(service.getOne('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.getOne(new Types.ObjectId().toString()),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
