import {
  BillBoardApprovalEnum,
  BillBoardStatusEnum,
} from '../enum/billboard.enum';

/**
 * Statuses an admin sets on the Boards table that take the board off the
 * market whatever its availableDate (Billboard.adminStatus).
 */
export const HELD_BOARD_STATUSES = [
  BillBoardStatusEnum.RESERVED,
  BillBoardStatusEnum.LIVE,
  BillBoardStatusEnum.UNAVAILABLE,
];

export type BoardStatusFields = {
  adminStatus?: string | null;
  availableDate?: Date | string | null;
};

/** The admin-set status when it holds the board, else null. */
export function heldStatus(board: BoardStatusFields) {
  return (HELD_BOARD_STATUSES as string[]).includes(board.adminStatus ?? '')
    ? (board.adminStatus as BillBoardStatusEnum)
    : null;
}

/**
 * Reserved, Live or Unavailable when an admin set it; otherwise available
 * once availableDate has passed, unavailable before.
 */
export function getBoardStatus(
  board: BoardStatusFields,
  now = new Date(),
): BillBoardStatusEnum {
  const held = heldStatus(board);
  if (held) return held;

  if (board.availableDate == null) {
    return BillBoardStatusEnum.UNAVAILABLE;
  }

  return new Date(board.availableDate).getTime() <= now.getTime()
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
  board: BoardStatusFields & { approvalStatus?: string },
  now = new Date(),
): string | null {
  if (board.approvalStatus !== BillBoardApprovalEnum.Approved) {
    return 'This board is not open for booking';
  }

  if (heldStatus(board)) {
    return 'This board is not available for booking';
  }

  if (getBoardStatus(board, now) !== BillBoardStatusEnum.AVAILABLE) {
    return 'This board is not available yet';
  }

  return null;
}
