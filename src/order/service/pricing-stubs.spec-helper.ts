import {
  BookingCommissionConfig,
  CheckoutFeeConfig,
  DEFAULT_BOOKING_COMMISSION,
  DEFAULT_CHECKOUT_FEE,
} from 'src/pricing/pricing';
import type { PricingSettingsService } from 'src/pricing/service/pricing-settings.service';
import type { PartnerLinkService } from './partner-link.service';

/** OrderService's pricing settings in tests: the defaults unless given. */
export function pricingStub(
  checkoutFee: Partial<CheckoutFeeConfig> = {},
  bookingCommission: Partial<BookingCommissionConfig> = {},
) {
  return {
    checkoutFee: jest
      .fn()
      .mockResolvedValue({ ...DEFAULT_CHECKOUT_FEE, ...checkoutFee }),
    bookingCommission: jest.fn().mockResolvedValue({
      ...DEFAULT_BOOKING_COMMISSION,
      ...bookingCommission,
    }),
  } as unknown as PricingSettingsService;
}

/** Media Partner ID code → account id, from the map given. */
export function partnerLinksStub(accounts: Record<string, string> = {}) {
  return {
    accountIdOf: jest.fn((code?: string | null) =>
      Promise.resolve(code ? (accounts[code] ?? null) : null),
    ),
  } as unknown as PartnerLinkService;
}
