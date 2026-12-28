/**
 * Example response bodies for Swagger. They mirror what the services return;
 * update them when a response changes. Ids, names and links are made up.
 */
import { mediaAndProductsTypes } from '../dto/media-type.dto';
import {
  BillBoardApprovalEnum,
  BillBoardFormatEnum,
  BillBoardIlluminationEnum,
  BillBoardOrientationEnum,
  BillBoardVisibilityEnum,
  BillboardLandmark,
  BillboardPrintProductType,
  BillboardServiceCategory,
} from '../enum/billboard.enum';

/** A stored photo: the plain link saved on the board (403 in an <img>). */
export const STORED_PHOTO =
  'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/png/board.png';

/** The same photo as responses return it: signed, valid for 1 hour. */
export const PHOTO =
  STORED_PHOTO +
  '?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=<credential>&X-Amz-Date=20261218T100000Z&X-Amz-Expires=3600&X-Amz-SignedHeaders=host&X-Amz-Signature=<signature>';

export const NEW_UPLOAD =
  'https://vaad-dev-uploads.s3.eu-north-1.amazonaws.com/image/jpeg/0b9c-night-view.jpg';

/** A board as stored. */
const storedBoard = {
  _id: '6b17e224c627eefe2f48d638',
  partnerId: 'VAAD-MP-0049',
  availableDate: '2026-12-02T14:17:22.342Z',
  mediaType: 'Static Billboard',
  productType: '98 Sheet',
  illumination: 'Yes',
  format: 'Billboard and Lamppost Advertising',
  locationAddress: 'Allen Avenue, Ikeja',
  landmark: 'Allen Junction',
  city: 'Ikeja',
  state: 'Lagos',
  dimension: 'feet',
  width: 40,
  height: 10,
  price: 250000,
  photos: [PHOTO],
  approvalStatus: 'Approved',
  hotDeal: false,
  rating: 5,
  features: [],
  description: '',
  discountId: null,
  createdAt: '2026-12-01T11:38:14.120Z',
  updatedAt: '2026-12-07T15:46:17.328Z',
  __v: 0,
};

/** price is the normal price; discountedPrice is null without a discount. */
const pricing = {
  discountedPrice: 150000,
  discount: {
    _id: '6b17f0943fcafabedd839cb5',
    name: 'Ember Sales',
    type: 'FIXED',
    value: 100000,
    endsAt: '2027-04-03T22:59:59.000Z',
  },
};

/** The board details page (GET /billboards/{id}), also used in the cart. */
export const presentedBoardExample = {
  ...storedBoard,
  ...pricing,
  currentPrice: 150000,
  status: 'available',
  availableInDays: 0,
  bookable: true,
  unavailableReason: null,
};

/** One row of a board search. */
const searchRow = {
  ...storedBoard,
  ...pricing,
  favorite: false,
  status: 'available',
  availableInDays: 0,
};

export const boardSearchPageExample = {
  count: 1,
  limit: 10,
  totalPages: 1,
  nextPage: null,
  currentPage: 1,
  foundItems: [searchRow],
};

export const exploreExample = { result: boardSearchPageExample };

export const landingPageExample = {
  landingPageBillboards: {
    'Static Billboard': [searchRow],
    'LED Billboard': [],
    'Lamppost Advertising': [],
    'Airport Advertising': [],
  },
};

/** Shortened: the real lists are longer, and every state is listed. */
export const assetsExample = {
  services: Object.values(BillboardServiceCategory),
  mediaAndProductsTypes: {
    'Static Billboard': mediaAndProductsTypes['Static Billboard'].slice(0, 3),
  },
  orientation: Object.values(BillBoardOrientationEnum),
  printProductType: Object.values(BillboardPrintProductType).slice(0, 3),
  landmarks: Object.values(BillboardLandmark).slice(0, 3),
  statesAndCites: { Lagos: ['Ikeja', 'Lekki', 'Yaba'] },
  format: Object.values(BillBoardFormatEnum),
  approvalStatus: Object.values(BillBoardApprovalEnum),
  visibility: Object.values(BillBoardVisibilityEnum),
  illumination: Object.values(BillBoardIlluminationEnum),
};

export const favoriteExample = { status: 'like' };

/** The admin details page and Edit Details form. */
export const adminBoardExample = {
  ...storedBoard,
  ...pricing,
  mediaPartnerId: '6b0d5cf101f96dedc4985bde',
  status: 'available',
};

export const createdBoardExample = {
  _id: '6b17e224c627eefe2f48d638',
  partnerId: 'VAAD-MP-0049',
  availableDate: '2026-12-02T14:17:22.342Z',
  status: 'available',
  mediaType: 'Static Billboard',
  productType: '98 Sheet',
  price: 250000,
  locationAddress: 'Allen Avenue, Ikeja',
  landmark: 'Allen Junction',
  illumination: 'Yes',
  format: 'Billboard and Lamppost Advertising',
  city: 'Ikeja',
  state: 'Lagos',
  width: 40,
  height: 10,
  dimension: 'feet',
  approvalStatus: 'Pending',
  discountId: null,
  photos: [PHOTO],
  description: '',
};

export const deletedBoardExample = {
  id: '6b17e224c627eefe2f48d638',
  deleted: true,
};

const stat = (count: number, lastWeekCount: number | null) => ({
  count,
  lastWeekCount,
  changePercent:
    lastWeekCount && lastWeekCount > 0
      ? Number((((count - lastWeekCount) / lastWeekCount) * 100).toFixed(1))
      : null,
});

export const boardStatsExample = {
  total: stat(42, 40),
  available: stat(30, 31),
  reserved: stat(8, 6),
  live: stat(4, 3),
};

export const analyticsExample = {
  totalBoards: 1,
  pendingBoards: 0,
  declinedBoards: 1,
  approvedBoards: 0,
  totalMediaPartners: 1,
};

/** A board document as the legacy partner routes return it. */
export const storedBoardExample = storedBoard;

/** Request bodies for the partner board routes. */
export const partnerBoardCreateBody = {
  partnerId: 'MP-VAAD-001',
  availability: 'NOW',
  mediaType: 'Static Billboard',
  productType: '48 Sheet',
  price: 250000,
  locationAddress: 'Allen Avenue, Ikeja',
  landmark: 'National Theatre, Lagos',
  illumination: 'Yes',
  format: 'Billboard and Lamppost Advertising',
  city: 'Ikeja',
  state: 'Lagos',
  width: 20,
  height: 10,
  photos: [STORED_PHOTO],
  description: 'Faces outbound traffic at the junction',
};

export const partnerBoardLaterBody = {
  ...partnerBoardCreateBody,
  availability: 'LATER',
  availableDate: '2027-01-15T00:00:00+01:00',
};

/** A partner's board as saved: always Pending until an admin approves it. */
export const pendingBoardExample = {
  ...storedBoard,
  partnerId: 'MP-VAAD-001',
  productType: '48 Sheet',
  landmark: 'National Theatre, Lagos',
  width: 20,
  height: 10,
  approvalStatus: 'Pending',
  description: 'Faces outbound traffic at the junction',
};

/** Frequently Booked Boards: most booked first. */
export const frequentlyBookedExample = {
  boards: [
    { ...presentedBoardExample, favorite: false, bookingCount: 14 },
    {
      ...presentedBoardExample,
      favorite: true,
      bookingCount: 9,
      status: 'unavailable',
      availableInDays: 12,
      bookable: false,
      unavailableReason: 'This board is not available yet',
    },
  ],
};
