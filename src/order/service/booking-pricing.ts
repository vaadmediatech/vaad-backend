import { DateTime } from 'luxon';
import {
  CheckoutFeeConfig,
  checkoutFeeOf,
  DEFAULT_CHECKOUT_FEE,
  roundMoney,
} from 'src/pricing/pricing';

export { roundMoney };

/** VAT, charged on the bookings' subtotal. */
export const VAT_RATE = 0.075;

export const TIME_ZONE = 'Africa/Lagos';

/** Lagos calendar day as YYYY-MM-DD, so days compare as strings. */
export function lagosDay(date: Date | string) {
  return DateTime.fromJSDate(new Date(date)).setZone(TIME_ZONE).toISODate();
}

/** When a campaign ends: the same day of the month, `months` later. */
export function endDateOf(startDate: Date, months: number) {
  return DateTime.fromJSDate(startDate)
    .setZone(TIME_ZONE)
    .plus({ months })
    .toJSDate();
}

/**
 * The Payment Information panel. The service fee is the checkout fee set
 * on Payment & Checkout Fees, on the subtotal: serviceFee is the part the
 * customer pays (0 when the platform absorbs it, which absorbedServiceFee
 * then holds). VAT is on the subtotal.
 */
export function paymentTotals(
  amounts: number[],
  checkoutFee: CheckoutFeeConfig = DEFAULT_CHECKOUT_FEE,
) {
  const subtotal = roundMoney(amounts.reduce((sum, value) => sum + value, 0));
  const { fee, customerPays, paidBy } = checkoutFeeOf(subtotal, checkoutFee);
  const vat = roundMoney(subtotal * VAT_RATE);

  return {
    subtotal,
    serviceFee: customerPays,
    serviceFeePaidBy: paidBy,
    absorbedServiceFee: roundMoney(fee - customerPays),
    vat,
    total: roundMoney(subtotal + customerPays + vat),
  };
}

/** "Address, State", without repeating a state the address already names. */
export function placeOf(address?: string | null, state?: string | null) {
  if (!address) return state ?? '';
  if (!state || address.toLowerCase().includes(state.toLowerCase())) {
    return address;
  }
  return `${address}, ${state}`;
}
