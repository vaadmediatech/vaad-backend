import { DateTime } from 'luxon';

/** VAAD+'s service fee on the bookings' subtotal (see the booking terms). */
export const SERVICE_FEE_RATE = 0.1;
/** VAT, charged on the bookings' subtotal. */
export const VAT_RATE = 0.075;

export const TIME_ZONE = 'Africa/Lagos';

/** Rounds to kobo, the smallest unit Paystack charges. */
export function roundMoney(amount: number) {
  return Math.round(amount * 100) / 100;
}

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

/** The Payment Information panel: fees are on the subtotal. */
export function paymentTotals(amounts: number[]) {
  const subtotal = roundMoney(amounts.reduce((sum, value) => sum + value, 0));
  const serviceFee = roundMoney(subtotal * SERVICE_FEE_RATE);
  const vat = roundMoney(subtotal * VAT_RATE);

  return {
    subtotal,
    serviceFee,
    vat,
    total: roundMoney(subtotal + serviceFee + vat),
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
