import { BillBoardStatusEnum } from '../enum/billboard.enum';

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
