import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { FileService, receiptTypeOf } from 'src/file/service/file.service';
import { MediaPartner } from 'src/media-partner/schema/media-partner.schema';
import { TransactionRangeEnum } from 'src/transaction/dto/transaction.dto';
import { CreateExpenseDto, ExpenseFilterDto } from '../dto/expense.dto';
import { ExpensePaymentMethodEnum } from '../enum/expense.enum';
import { Expense } from '../schema/expense.schema';
import { ExpenseService } from './expense.service';

const exec = <T>(value: T) => ({ exec: jest.fn().mockResolvedValue(value) });

function build({
  partner = {
    _id: new Types.ObjectId(),
    businessName: 'Skyline Media',
  } as Record<string, unknown> | null,
  stored = true,
} = {}) {
  const saved: Record<string, unknown>[] = [];
  const findQuery = {
    sort: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([]),
  };
  const expenses = {
    aggregate: jest.fn(() => exec([{ amount: 700000, count: 1 }])),
    find: jest.fn<typeof findQuery, [Record<string, any>]>(() => findQuery),
    countDocuments: jest.fn(() => exec(0)),
    findOne: jest.fn(() => ({
      lean: () => exec(saved[saved.length - 1] ?? null),
    })),
    create: jest.fn((doc: Record<string, unknown>) => {
      const row = { _id: new Types.ObjectId(), ...doc, createdAt: new Date() };
      saved.push(row);
      return Promise.resolve(row);
    }),
    updateOne: jest.fn<ReturnType<typeof exec>, [unknown, unknown]>(() =>
      exec({}),
    ),
  };
  const partners = {
    findOne: jest.fn(() => ({
      select: () => ({ lean: () => exec(partner) }),
    })),
  };
  const files = {
    isStoredUrl: jest.fn(() => stored),
    findStored: jest.fn(() =>
      Promise.resolve({ name: 'receipt.pdf', size: 1200 }),
    ),
    toReadableUrls: jest.fn((urls: string[]) =>
      Promise.resolve(urls.map((u) => `${u}?signed`)),
    ),
  };
  const service = new ExpenseService(
    expenses as unknown as Model<Expense>,
    partners as unknown as Model<MediaPartner>,
    files as unknown as FileService,
  );
  return { service, expenses, partners, files, saved, findQuery };
}

const body = (overrides: Partial<CreateExpenseDto> = {}): CreateExpenseDto => ({
  title: ' Billboard Payment ',
  transactionDate: '2026-09-14',
  paymentMethod: ExpensePaymentMethodEnum.BANK_TRANSFER,
  amount: 700000,
  ...overrides,
});

describe('receiptTypeOf', () => {
  it('knows PDF, PNG and JPG by their first bytes', () => {
    expect(receiptTypeOf(Buffer.from('%PDF-1.7 ...'))).toBe('application/pdf');
    expect(
      receiptTypeOf(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]),
      ),
    ).toBe('image/png');
    expect(receiptTypeOf(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      'image/jpeg',
    );
    expect(receiptTypeOf(Buffer.from('<html>'))).toBeNull();
    expect(receiptTypeOf(Buffer.from('GIF89a'))).toBeNull();
  });
});

describe('ExpenseService.create', () => {
  it('uses the partner name for a media partner', async () => {
    const { service, saved } = build();
    const result = await service.create(
      body({ mediaPartnerId: String(new Types.ObjectId()), vendorName: 'x' }),
      String(new Types.ObjectId()),
    );
    expect(saved[0]).toMatchObject({
      title: 'Billboard Payment',
      vendorName: 'Skyline Media',
      amount: 700000,
      paymentMethod: ExpensePaymentMethodEnum.BANK_TRANSFER,
    });
    // 14 Sept in Lagos starts at 23:00 UTC the day before.
    expect((saved[0].transactionDate as Date).toISOString()).toBe(
      '2026-09-13T23:00:00.000Z',
    );
    expect(result.vendor.name).toBe('Skyline Media');
    expect(result.receipt).toBeNull();
  });

  it('takes a typed vendor name', async () => {
    const { service, saved } = build();
    await service.create(body({ vendorName: ' Printing Co ' }));
    expect(saved[0]).toMatchObject({ vendorName: 'Printing Co' });
    expect(saved[0].mediaPartner).toBeUndefined();
  });

  it('needs someone it was paid to', async () => {
    const { service } = build();
    await expect(service.create(body())).rejects.toThrow(
      new BadRequestException('Choose who the expense was paid to'),
    );
  });

  it('404s an unknown partner', async () => {
    const { service } = build({ partner: null });
    await expect(
      service.create(body({ mediaPartnerId: String(new Types.ObjectId()) })),
    ).rejects.toThrow(NotFoundException);
  });

  it('refuses a future date', async () => {
    const { service } = build();
    await expect(
      service.create(body({ vendorName: 'V', transactionDate: '2999-01-01' })),
    ).rejects.toThrow('Transaction date cannot be in the future');
  });

  it('only accepts receipts uploaded to us', async () => {
    const { service } = build({ stored: false });
    await expect(
      service.create(
        body({ vendorName: 'V', receiptUrl: 'https://evil.example/r.pdf' }),
      ),
    ).rejects.toThrow(
      'Upload the receipt with POST /expenses/admins/receipts first',
    );
  });

  it('returns the receipt details with a signed link', async () => {
    const { service } = build();
    const result = await service.create(
      body({ vendorName: 'V', receiptUrl: 'https://bucket/r.pdf' }),
    );
    expect(result.receipt).toMatchObject({
      url: 'https://bucket/r.pdf?signed',
      name: 'receipt.pdf',
      size: 1200,
    });
  });
});

describe('ExpenseService list, stats and delete', () => {
  it('filters, searches and pages', async () => {
    const { service, expenses, findQuery } = build();
    const partnerId = String(new Types.ObjectId());
    const filter: ExpenseFilterDto = {
      search: 'sky(',
      paymentMethod: ExpensePaymentMethodEnum.CASH,
      mediaPartnerId: partnerId,
      range: TransactionRangeEnum.LAST_7_DAYS,
      page: 2,
      limit: 5,
    };
    await service.list(filter, new Date('2026-12-15T12:00:00Z'));

    const match = expenses.find.mock.calls[0][0];
    expect(match.deletedAt).toBeNull();
    expect(match.paymentMethod).toBe(ExpensePaymentMethodEnum.CASH);
    expect(String(match.mediaPartner)).toBe(partnerId);
    expect(match.transactionDate).toEqual({
      $gte: new Date('2026-12-08T23:00:00.000Z'),
    });
    expect(match.$or[0].reference.$regex).toBe('sky\\(');
    expect(findQuery.skip).toHaveBeenCalledWith(5);
    expect(findQuery.limit).toHaveBeenCalledWith(5);
  });

  it('uses whole Lagos days for from/to', async () => {
    const { service, expenses } = build();
    await service.list({
      from: '2026-09-01',
      to: '2026-09-30',
    } as ExpenseFilterDto);
    expect(expenses.find.mock.calls[0][0].transactionDate).toEqual({
      $gte: new Date('2026-08-31T23:00:00.000Z'),
      $lt: new Date('2026-09-30T23:00:00.000Z'),
    });
  });

  it('gives both cards', async () => {
    const { service } = build();
    await expect(service.getStats()).resolves.toEqual({
      totalExpenses: {
        value: 700000,
        lastWeekValue: 700000,
        changePercent: 0,
      },
      totalTransactions: { value: 1, lastWeekValue: 1, changePercent: 0 },
    });
  });

  it('soft-deletes and 404s a missing one', async () => {
    const { service, expenses } = build();
    await expect(service.remove('bad-id')).rejects.toThrow(NotFoundException);
    await expect(service.remove(String(new Types.ObjectId()))).rejects.toThrow(
      'Expense not found',
    );

    await service.create(body({ vendorName: 'V' }));
    await expect(service.remove(String(new Types.ObjectId()))).resolves.toEqual(
      { deleted: true },
    );
    expect(expenses.updateOne.mock.calls[0][1]).toMatchObject({
      $set: { deletedAt: expect.any(Date) as Date },
    });
  });
});
