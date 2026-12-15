import {
  BillBoardApprovalEnum,
  BillBoardStatusEnum,
} from '../enum/billboard.enum';

export function getBoardStatus(
  availableDate: Date | string | null | undefined,
  now = new Date(),
): BillBoardStatusEnum {
  if (availableDate == null) {
    return BillBoardStatusEnum.UNAVAILABLE;
  }

  return new Date(availableDate).getTime() <= now.getTime()
    ? BillBoardStatusEnum.AVAILABLE
    : BillBoardStatusEnum.UNAVAILABLE;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whole days until a board frees up, for "Available in 12 days" badges.
 * 0 when it is already available; null when it has no availableDate.
 */
export function daysUntil(
  availableDate: Date | string | null | undefined,
  now = new Date(),
): number | null {
  if (availableDate == null) {
    return null;
  }

  const diff = new Date(availableDate).getTime() - now.getTime();
  return diff <= 0 ? 0 : Math.ceil(diff / DAY_MS);
}

/**
 * Why a customer can't book or add this board to the cart right now, or
 * null when they can. Boards must be approved and already available:
 * "Coming soon" boards have Book Now and Add to Cart disabled.
 */
export function bookingBlockReason(
  board: { approvalStatus?: string; availableDate?: Date | string | null },
  now = new Date(),
): string | null {
  if (board.approvalStatus !== BillBoardApprovalEnum.Approved) {
    return 'This board is not open for booking';
  }

  if (
    getBoardStatus(board.availableDate, now) !== BillBoardStatusEnum.AVAILABLE
  ) {
    return 'This board is not available yet';
  }

  return null;
}
