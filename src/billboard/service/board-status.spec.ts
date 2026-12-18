import {
  BillBoardApprovalEnum,
  BillBoardStatusEnum,
} from '../enum/billboard.enum';
import { bookingBlockReason, getBoardStatus } from './board-status';

describe('board status', () => {
  const now = new Date('2026-12-18T10:00:00Z');
  const past = new Date('2026-12-01T00:00:00Z');
  const future = new Date('2027-01-10T00:00:00Z');
  const approved = BillBoardApprovalEnum.Approved;

  it('follows availableDate when no status is set', () => {
    expect(getBoardStatus({ availableDate: past }, now)).toBe('available');
    expect(getBoardStatus({ availableDate: future }, now)).toBe('unavailable');
    expect(getBoardStatus({ availableDate: null }, now)).toBe('unavailable');
    expect(
      getBoardStatus(
        { availableDate: past, adminStatus: BillBoardStatusEnum.AVAILABLE },
        now,
      ),
    ).toBe('available');
  });

  it.each([
    BillBoardStatusEnum.RESERVED,
    BillBoardStatusEnum.LIVE,
    BillBoardStatusEnum.UNAVAILABLE,
  ])('an admin-set %s wins over availableDate and blocks booking', (s) => {
    const board = {
      availableDate: past,
      adminStatus: s,
      approvalStatus: approved,
    };
    expect(getBoardStatus(board, now)).toBe(s);
    expect(bookingBlockReason(board, now)).toBe(
      'This board is not available for booking',
    );
  });

  it('an available approved board can be booked', () => {
    expect(
      bookingBlockReason(
        { availableDate: past, approvalStatus: approved },
        now,
      ),
    ).toBeNull();
    expect(
      bookingBlockReason(
        { availableDate: future, approvalStatus: approved },
        now,
      ),
    ).toBe('This board is not available yet');
  });
});
