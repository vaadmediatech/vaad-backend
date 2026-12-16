import { UserStatusEnum } from 'src/users/dto/user.dto';
import {
  DocumentRejectionReasonEnum,
  DocumentReviewStatusEnum,
  PartnerAccountStatusEnum,
  PartnerVerificationStatusEnum,
} from '../enum/partner-onboarding.enum';
import { splitName } from './partner-admin.service';
import {
  accountStatusOf,
  documentReviewOf,
} from './partner-onboarding.service';

describe('Media partner status helpers', () => {
  it.each([
    [UserStatusEnum.ACTIVE, undefined, PartnerAccountStatusEnum.ACTIVE],
    [
      UserStatusEnum.ACTIVE,
      PartnerVerificationStatusEnum.APPROVED,
      PartnerAccountStatusEnum.ACTIVE,
    ],
    [
      UserStatusEnum.ACTIVE,
      PartnerVerificationStatusEnum.PENDING,
      PartnerAccountStatusEnum.PENDING,
    ],
    [
      UserStatusEnum.ACTIVE,
      PartnerVerificationStatusEnum.REJECTED,
      PartnerAccountStatusEnum.DECLINED,
    ],
    [
      UserStatusEnum.AWAITING_EMAIL_VERIFICATION,
      PartnerVerificationStatusEnum.NOT_SUBMITTED,
      PartnerAccountStatusEnum.INCOMPLETE,
    ],
    [
      UserStatusEnum.SUSPENDED,
      PartnerVerificationStatusEnum.APPROVED,
      PartnerAccountStatusEnum.SUSPENDED,
    ],
    [
      UserStatusEnum.DEACTIVATED,
      PartnerVerificationStatusEnum.PENDING,
      PartnerAccountStatusEnum.SUSPENDED,
    ],
  ])('%s + %s is %s', (status, verificationStatus, expected) => {
    expect(accountStatusOf({ status, verificationStatus })).toBe(expected);
  });

  it('an unreviewed document is PENDING with no reason', () => {
    expect(documentReviewOf(undefined)).toEqual({
      status: DocumentReviewStatusEnum.PENDING,
      reason: null,
      reasonLabel: null,
      message: null,
      reviewedAt: null,
    });
  });

  it('a rejection shows the preset message, or the typed note', () => {
    const at = new Date('2026-12-16T09:00:00Z');
    expect(
      documentReviewOf({
        status: DocumentReviewStatusEnum.REJECTED,
        reason: DocumentRejectionReasonEnum.EXPIRED,
        reviewedAt: at,
      }),
    ).toMatchObject({
      reasonLabel: 'Document has expired',
      message: 'This document has expired. Please upload a current copy.',
    });
    expect(
      documentReviewOf({
        status: DocumentReviewStatusEnum.REJECTED,
        reason: DocumentRejectionReasonEnum.OTHER,
        note: 'Stamp missing',
        reviewedAt: at,
      }).message,
    ).toBe('Stamp missing');
  });

  it('splits names for the CSV', () => {
    expect(splitName('John Shawn Doe')).toEqual(['John', 'Shawn Doe']);
    expect(splitName('  Ada  ')).toEqual(['Ada', '']);
    expect(splitName(undefined)).toEqual(['', '']);
  });
});
