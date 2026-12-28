jest.mock('@nestjs/schedule', () => ({ Cron: () => () => undefined }));

import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { REUSED_PASSWORD } from 'src/auth/service/password-reset.service';
import {
  TransactionRefundStatusEnum,
  TransactionStatusEnum,
} from 'src/transaction/enum/transaction.enum';
import { SupportController } from '../controller/support.controller';
import {
  PASSWORDS_DO_NOT_MATCH,
  splitFullName,
  UserAccountService,
  WRONG_OLD_PASSWORD,
} from './user-account.service';
import {
  boardKindOf,
  displayStatusOf,
  UserTransactionService,
} from './user-transaction.service';

const userId = new Types.ObjectId();

const chain = (value: unknown) => {
  const q: Record<string, jest.Mock> = {};
  for (const name of ['select', 'lean']) q[name] = jest.fn(() => q);
  q.exec = jest.fn(() => Promise.resolve(value));
  return q;
};

function account(
  user: unknown = {
    _id: userId,
    fullName: 'John Doe',
    email: 'john@company.com',
    phoneNumber: '08000000000',
    status: 'ACTIVE',
  },
) {
  const users = {
    findOne: jest.fn(() => chain(user)),
    updateOne: jest.fn(() => ({ exec: () => Promise.resolve() })),
  };
  const fileService = {
    toReadableUrls: jest.fn((urls: string[]) =>
      Promise.resolve(urls.map((url) => `${url}?signed`)),
    ),
    toStoredUrls: jest.fn((urls: string[]) =>
      urls.map((url) => url.split('?')[0]),
    ),
  };
  const authService = {
    isCurrentPassword: jest.fn().mockResolvedValue(true),
    changePassword: jest.fn().mockResolvedValue(undefined),
  };
  const service = new UserAccountService(
    users as never,
    fileService as never,
    authService as never,
  );
  return { service, users, authService };
}

describe('UserAccountService', () => {
  it('splits the full name for the form', async () => {
    const { service } = account();
    await expect(service.get(String(userId))).resolves.toMatchObject({
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@company.com',
      avatar: null,
    });
    expect(splitFullName('  Ada  Lovelace Byron ')).toEqual([
      'Ada',
      'Lovelace Byron',
    ]);
  });

  it('saves the name, phone and photo', async () => {
    const { service, users } = account();
    await service.update(String(userId), {
      lastName: 'Smith',
      phoneNumber: '+2349085678333',
      avatarUrl: 'https://bucket/avatar.jpg?X-Amz-Signature=x',
    });
    expect(users.updateOne).toHaveBeenCalledWith(
      { _id: userId },
      {
        $set: {
          fullName: 'John Smith',
          phoneNumber: '+2349085678333',
          avatarUrl: 'https://bucket/avatar.jpg',
        },
      },
    );
  });

  it('removes the photo with null', async () => {
    const { service, users } = account();
    await service.update(String(userId), { avatarUrl: null });
    expect(users.updateOne).toHaveBeenCalledWith(
      { _id: userId },
      { $unset: { avatarUrl: 1 } },
    );
  });

  it('changes the password after checking the old one', async () => {
    const { service, authService } = account();
    await expect(
      service.changePassword(String(userId), {
        oldPassword: 'Old-Pass-123!',
        newPassword: 'New-Pass-456!',
        confirmPassword: 'New-Pass-456!',
      }),
    ).resolves.toEqual({ success: true });
    expect(authService.changePassword).toHaveBeenCalledWith(
      String(userId),
      'New-Pass-456!',
    );
  });

  it.each([
    [
      'mismatch',
      { newPassword: 'New-Pass-456!', confirmPassword: 'Other-1!' },
      true,
      PASSWORDS_DO_NOT_MATCH,
    ],
    [
      'wrong old',
      { newPassword: 'New-Pass-456!', confirmPassword: 'New-Pass-456!' },
      false,
      WRONG_OLD_PASSWORD,
    ],
    [
      'same as old',
      { newPassword: 'Old-Pass-123!', confirmPassword: 'Old-Pass-123!' },
      true,
      REUSED_PASSWORD,
    ],
  ])('refuses a %s password', async (_case, dto, oldOk, message) => {
    const { service, authService } = account();
    authService.isCurrentPassword.mockResolvedValue(oldOk);
    await expect(
      service.changePassword(String(userId), {
        oldPassword: 'Old-Pass-123!',
        ...dto,
      }),
    ).rejects.toThrow(message);
    expect(authService.changePassword).not.toHaveBeenCalled();
  });

  it('404s for a deleted customer', async () => {
    const { service } = account(null);
    await expect(service.get(String(userId))).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});

describe('UserTransactionService', () => {
  function build(rows: unknown[] = [], paid: unknown[] = []) {
    const transactions = {
      // The list pipeline ends in $facet; the Total Paid one does not.
      aggregate: jest.fn((pipeline: Record<string, unknown>[]) => ({
        exec: () =>
          Promise.resolve(
            pipeline.some((stage) => '$facet' in stage)
              ? [{ rows, total: [{ count: rows.length }] }]
              : paid,
          ),
      })),
    };
    const dashboard = {
      payableOrders: jest
        .fn()
        .mockResolvedValue([
          { order: { totalAmount: 528750 } },
          { order: { totalAmount: 100000 } },
        ]),
    };
    return {
      service: new UserTransactionService(
        transactions as never,
        dashboard as never,
      ),
      transactions,
    };
  }

  it('adds up paid and outstanding', async () => {
    const { service } = build(
      [],
      [{ total: 1250000, refunded: 50000, count: 3 }],
    );
    await expect(service.getStats(String(userId))).resolves.toEqual({
      totalPaid: 1250000,
      paidTransactions: 3,
      totalRefunded: 50000,
      outstanding: 628750,
      outstandingOrders: 2,
    });
  });

  it('lists payments without failed attempts', async () => {
    const boardId = new Types.ObjectId();
    const { service } = build([
      {
        _id: new Types.ObjectId(),
        reference: 'TXN-0024',
        paymentReference: 'INV-1',
        amount: 450000,
        status: TransactionStatusEnum.PAID,
        paidAt: new Date('2026-02-20T09:15:00Z'),
        createdAt: new Date('2026-02-20T09:00:00Z'),
        order: { _id: new Types.ObjectId(), bookingRef: 'VAAD-BK-1' },
        boards: [
          {
            _id: boardId,
            productType: 'Lekki Phase 1 Billboard',
            mediaType: 'Static Billboard',
          },
          { _id: new Types.ObjectId(), mediaType: 'LED Billboard' },
        ],
      },
    ]);
    const page = await service.list(String(userId), { page: 1, limit: 10 });
    expect(page.foundItems[0]).toMatchObject({
      reference: 'TXN-0024',
      board: {
        billboardId: boardId,
        name: 'Lekki Phase 1 Billboard',
        kind: 'Static board',
      },
      otherBoards: 1,
      date: new Date('2026-02-20T09:15:00Z'),
      status: 'PAID',
    });
  });

  it('filters out failed attempts unless asked', async () => {
    const { service, transactions } = build([]);
    await service.list(String(userId), { page: 1, limit: 10 });
    const [pipeline] = transactions.aggregate.mock.calls[0] as [
      { $match?: Record<string, unknown> }[],
    ];
    expect(pipeline[0].$match?.status).toEqual({
      $ne: TransactionStatusEnum.FAILED,
    });
  });

  it('shows refunds on paid rows', () => {
    expect(
      displayStatusOf({
        status: TransactionStatusEnum.PAID,
        refundStatus: TransactionRefundStatusEnum.REFUNDED,
      }),
    ).toBe('REFUNDED');
    expect(displayStatusOf({ status: TransactionStatusEnum.PENDING })).toBe(
      'PENDING',
    );
    expect(boardKindOf({ _id: userId, mediaType: 'LED Billboard' })).toBe(
      'Digital board',
    );
  });
});

describe('SupportController', () => {
  const controller = (values: Record<string, string>) =>
    new SupportController({ get: (key: string) => values[key] } as never);

  it('builds call, WhatsApp, email and social links', () => {
    expect(
      controller({
        SUPPORT_PHONE: '+234 908 567 8333',
        SUPPORT_EMAIL: 'help@example.com',
        SUPPORT_LINKEDIN_URL: 'https://linkedin.com/company/x',
      }).contacts(),
    ).toEqual({
      callUs: { phone: '+234 908 567 8333', link: 'tel:+2349085678333' },
      // WhatsApp falls back to the phone number.
      whatsapp: {
        number: '+234 908 567 8333',
        link: 'https://wa.me/2349085678333',
      },
      email: { address: 'help@example.com', link: 'mailto:help@example.com' },
      socials: [
        { platform: 'LINKEDIN', url: 'https://linkedin.com/company/x' },
      ],
    });
  });

  it('hides what is not set', () => {
    expect(controller({}).contacts()).toEqual({
      callUs: null,
      whatsapp: null,
      email: null,
      socials: [],
    });
  });
});
