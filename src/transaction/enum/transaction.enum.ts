/** A payment attempt's state, as the Transactions page shows it. */
export enum TransactionStatusEnum {
  /** Paystack link made; not paid yet. */
  PENDING = 'PENDING',
  PAID = 'PAID',
  /** Declined, abandoned, reversed, or replaced by a newer link. */
  FAILED = 'FAILED',
}

/** How the customer paid (Paystack's channel). */
export enum PaymentMethodEnum {
  CARD = 'CARD',
  BANK_TRANSFER = 'BANK_TRANSFER',
  BANK = 'BANK',
  USSD = 'USSD',
  MOBILE_MONEY = 'MOBILE_MONEY',
  QR = 'QR',
  OTHER = 'OTHER',
}

/** Paystack channel → our method. */
export function methodOf(channel?: string | null): PaymentMethodEnum | null {
  if (!channel) return null;
  const methods: Record<string, PaymentMethodEnum> = {
    card: PaymentMethodEnum.CARD,
    bank_transfer: PaymentMethodEnum.BANK_TRANSFER,
    dedicated_nuban: PaymentMethodEnum.BANK_TRANSFER,
    bank: PaymentMethodEnum.BANK,
    ussd: PaymentMethodEnum.USSD,
    mobile_money: PaymentMethodEnum.MOBILE_MONEY,
    qr: PaymentMethodEnum.QR,
  };
  return methods[channel] ?? PaymentMethodEnum.OTHER;
}

/** One refund's state at Paystack. */
export enum RefundStatusEnum {
  /** Sent to Paystack; the money has not gone back yet. */
  PENDING = 'PENDING',
  PROCESSED = 'PROCESSED',
  FAILED = 'FAILED',
}

/** The refund badge for a paid transaction (null when never refunded). */
export enum TransactionRefundStatusEnum {
  REFUND_PENDING = 'REFUND_PENDING',
  PARTIALLY_REFUNDED = 'PARTIALLY_REFUNDED',
  REFUNDED = 'REFUNDED',
}
