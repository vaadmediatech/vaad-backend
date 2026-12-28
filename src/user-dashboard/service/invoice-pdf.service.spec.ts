import { Invoice, InvoicePdfService, money } from './invoice-pdf.service';

function invoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    orderId: '6b3f2a1c9e1d4a3b2c1d0f20',
    invoiceNumber: 'INV-20261104090912',
    bookingReference: 'VAAD-BK-0082',
    brandName: 'Glow beauty',
    issuedAt: new Date('2026-11-04T08:09:00.000Z'),
    dueAt: new Date('2026-11-04T23:00:00.000Z'),
    paymentStatus: 'AWAITING_PAYMENT',
    canPay: true,
    billTo: { name: 'John Doe', email: 'johndoe@company.com' },
    items: [
      {
        bookingId: '6b3f2a1c9e1d4a3b2c1d0f30',
        reference: 'ORD-48213907561234',
        billboardId: '6b17e224c627eefe2f48d638',
        name: 'LED Billboard',
        mediaType: 'LED Billboard',
        location: 'Lekki, Lagos',
        durationInMonths: 3,
        startDate: new Date('2026-11-05T00:00:00.000Z'),
        endDate: new Date('2027-02-04T23:00:00.000Z'),
        pricePerMonth: 1833.33,
        amount: 5500,
        status: 'PENDING',
      },
    ],
    subtotal: 25100,
    serviceFee: 0,
    vatRate: 7.5,
    vat: 2570.3,
    total: 27670,
    refundedAmount: 0,
    bankTransfer: null,
    ...overrides,
  } as unknown as Invoice;
}

describe('InvoicePdfService', () => {
  const service = new InvoicePdfService();

  it('renders a PDF', async () => {
    const pdf = await service.render(invoice());
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.subarray(-6).toString()).toContain('%%EOF');
  });

  it('renders many lines, a fee, a refund and bank details', async () => {
    const base = invoice();
    const items = Array.from({ length: 25 }, () => base.items[0]);
    const pdf = await service.render(
      invoice({
        items,
        serviceFee: 500,
        refundedAmount: 1000,
        billTo: { name: null, email: null },
        bankTransfer: {
          bankName: 'Wema Bank',
          accountName: 'VAAD / John Doe',
          accountNumber: '0123456789',
          expiresAt: new Date('2026-11-05T00:00:00.000Z'),
        },
      } as Partial<Invoice>),
    );
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('names the file after the invoice number', () => {
    expect(service.fileName(invoice())).toBe('INV-20261104090912.pdf');
    expect(
      service.fileName(
        invoice({ invoiceNumber: '../a b"c' } as Partial<Invoice>),
      ),
    ).toBe('abc.pdf');
  });

  it('formats amounts in naira', () => {
    expect(money(27670)).toBe('NGN 27,670.00');
    expect(money(null)).toBe('NGN 0.00');
  });
});
