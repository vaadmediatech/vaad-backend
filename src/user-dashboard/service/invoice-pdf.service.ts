import { Injectable } from '@nestjs/common';
import { DateTime } from 'luxon';
import PDFDocument from 'pdfkit';
import { BookingPaymentStatusEnum } from 'src/order/dto/admin-booking.dto';
import { TIME_ZONE } from 'src/order/service/booking-pricing';
import { UserDashboardService } from './user-dashboard.service';

/** The invoice GET /dashboard/me/invoices/:orderId returns. */
export type Invoice = Awaited<ReturnType<UserDashboardService['getInvoice']>>;

const BRAND = '#1F4FD8';
const INK = '#111827';
const MUTED = '#6B7280';
const LINE = '#E5E7EB';

const STATUS_PILL: Record<string, { label: string; color: string }> = {
  AWAITING_PAYMENT: { label: 'Awaiting Payment', color: '#B45309' },
  PAID: { label: 'Paid', color: '#047857' },
  REFUNDED: { label: 'Refunded', color: '#4B5563' },
};

/**
 * Amounts as "NGN 27,670.00": the PDF's built-in Helvetica has no naira
 * sign, and embedding a font for one glyph is not worth it.
 */
export function money(value: number | null | undefined) {
  const amount = Number(value ?? 0);
  return `NGN ${amount.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function day(value: Date | string | null | undefined) {
  if (!value) return '-';
  return DateTime.fromJSDate(new Date(value))
    .setZone(TIME_ZONE)
    .toFormat('d LLL yyyy');
}

function dayTime(value: Date | string | null | undefined) {
  if (!value) return '-';
  return DateTime.fromJSDate(new Date(value))
    .setZone(TIME_ZONE)
    .toFormat('d LLL yyyy, h:mm a');
}

/** Download Invoice: the Payment Invoice dialog as an A4 PDF. */
@Injectable()
export class InvoicePdfService {
  /** The file name the browser saves it as. */
  fileName(invoice: Invoice) {
    const safe = String(invoice.invoiceNumber ?? invoice.orderId).replace(
      /[^A-Za-z0-9_-]/g,
      '',
    );
    return `${safe || 'invoice'}.pdf`;
  }

  render(invoice: Invoice): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 50,
        info: {
          Title: `Invoice ${invoice.invoiceNumber ?? ''}`.trim(),
          Author: 'VAAD',
        },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      try {
        this.draw(doc, invoice);
        doc.end();
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private draw(doc: PDFKit.PDFDocument, invoice: Invoice) {
    const left = doc.page.margins.left;
    const right = doc.page.width - doc.page.margins.right;
    const width = right - left;

    // Header: brand on the left, title and status pill on the right.
    doc.font('Helvetica-Bold').fontSize(22).fillColor(BRAND);
    doc.text('VAAD', left, 50);
    doc.font('Helvetica').fontSize(9).fillColor(MUTED);
    doc.text('Outdoor Advertising', left, 76);

    doc.font('Helvetica-Bold').fontSize(16).fillColor(INK);
    doc.text('PAYMENT INVOICE', left, 50, { width, align: 'right' });
    const pill = STATUS_PILL[invoice.paymentStatus] ?? {
      label: String(invoice.paymentStatus),
      color: MUTED,
    };
    doc.font('Helvetica-Bold').fontSize(9);
    const pillWidth = doc.widthOfString(pill.label) + 16;
    doc.roundedRect(right - pillWidth, 72, pillWidth, 18, 9).fill(pill.color);
    doc.fillColor('#FFFFFF').text(pill.label, right - pillWidth, 77, {
      width: pillWidth,
      align: 'center',
    });

    this.rule(doc, 105, left, right);

    // Invoice details and Bill To, side by side.
    const half = width / 2;
    let y = 120;
    const details: [string, string][] = [
      ['Invoice number', String(invoice.invoiceNumber ?? '-')],
      ['Booking reference', String(invoice.bookingReference ?? '-')],
      ['Issued', dayTime(invoice.issuedAt)],
    ];
    // dueAt is the exclusive end (midnight); show the last minute it can be paid.
    if (invoice.dueAt) {
      const lastMinute = new Date(new Date(invoice.dueAt).getTime() - 60_000);
      details.push(['Expires', dayTime(lastMinute)]);
    }
    if (invoice.brandName) details.push(['Brand', invoice.brandName]);
    for (const [label, value] of details) {
      this.label(doc, label, left, y);
      doc.font('Helvetica').fontSize(10).fillColor(INK);
      doc.text(value, left + 110, y, { width: half - 120 });
      y += 18;
    }

    this.label(doc, 'Bill to', left + half, 120);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(INK);
    doc.text(invoice.billTo.name ?? '-', left + half, 136, { width: half });
    doc.font('Helvetica').fontSize(10).fillColor(MUTED);
    doc.text(invoice.billTo.email ?? '', left + half, 152, { width: half });

    y = Math.max(y, 175) + 15;

    // Booking & Payment Summary table.
    doc.font('Helvetica-Bold').fontSize(12).fillColor(INK);
    doc.text('Booking & Payment Summary', left, y);
    y += 24;

    const cols = {
      board: left,
      duration: left + width * 0.42,
      period: left + width * 0.56,
      amount: left + width * 0.8,
    };
    doc.rect(left, y - 6, width, 22).fill('#F3F4F6');
    doc.font('Helvetica-Bold').fontSize(9).fillColor(MUTED);
    doc.text('BILLBOARD', cols.board + 6, y);
    doc.text('DURATION', cols.duration, y);
    doc.text('PERIOD', cols.period, y);
    doc.text('AMOUNT', cols.amount, y, {
      width: right - cols.amount - 6,
      align: 'right',
    });
    y += 24;

    for (const item of invoice.items) {
      if (y > doc.page.height - 220) {
        doc.addPage();
        y = doc.page.margins.top;
      }
      const top = y;
      doc.font('Helvetica-Bold').fontSize(10).fillColor(INK);
      doc.text(item.name ?? 'Billboard', cols.board + 6, y, {
        width: cols.duration - cols.board - 12,
      });
      let below = doc.y;
      if (item.location) {
        doc.font('Helvetica').fontSize(9).fillColor(MUTED);
        doc.text(item.location, cols.board + 6, below, {
          width: cols.duration - cols.board - 12,
        });
        below = doc.y;
      }
      if (item.reference) {
        doc.font('Helvetica').fontSize(8).fillColor(MUTED);
        doc.text(item.reference, cols.board + 6, below, {
          width: cols.duration - cols.board - 12,
        });
        below = doc.y;
      }

      doc.font('Helvetica').fontSize(10).fillColor(INK);
      const months = item.durationInMonths;
      doc.text(
        months ? `${months} month${months === 1 ? '' : 's'}` : '-',
        cols.duration,
        top,
      );
      doc.text(
        `${day(item.startDate)} -\n${day(item.endDate)}`,
        cols.period,
        top,
        {
          width: cols.amount - cols.period - 6,
        },
      );
      below = Math.max(below, doc.y);
      doc.font('Helvetica-Bold').text(money(item.amount), cols.amount, top, {
        width: right - cols.amount - 6,
        align: 'right',
      });

      y = Math.max(below, top + 28) + 8;
      this.rule(doc, y - 4, left, right);
      y += 6;
    }

    // Totals, right-aligned.
    y += 6;
    const totals: [string, string][] = [['Subtotal', money(invoice.subtotal)]];
    if (invoice.serviceFee > 0) {
      totals.push(['Service fee', money(invoice.serviceFee)]);
    }
    totals.push([`VAT (${invoice.vatRate}%)`, money(invoice.vat)]);
    const labelX = left + width * 0.5;
    const labelWidth = width * 0.28;
    const valueX = labelX + labelWidth;
    const valueWidth = right - valueX;
    for (const [label, value] of totals) {
      doc.font('Helvetica').fontSize(10).fillColor(MUTED);
      doc.text(label, labelX, y, { width: labelWidth });
      doc.fillColor(INK).text(value, valueX, y, {
        width: valueWidth,
        align: 'right',
      });
      y += 18;
    }
    this.rule(doc, y, labelX, right);
    y += 10;
    doc.font('Helvetica-Bold').fontSize(12).fillColor(INK);
    doc.text('Total', labelX, y, { width: labelWidth });
    doc.fillColor(BRAND).text(money(invoice.total), valueX, y, {
      width: valueWidth,
      align: 'right',
    });
    y += 22;
    if (invoice.refundedAmount > 0) {
      doc.font('Helvetica').fontSize(10).fillColor(MUTED);
      doc.text('Refunded', labelX, y, { width: labelWidth });
      doc.text(`- ${money(invoice.refundedAmount)}`, valueX, y, {
        width: valueWidth,
        align: 'right',
      });
      y += 18;
    }

    // Bank transfer details, for older orders that have an account.
    if (
      invoice.bankTransfer &&
      invoice.paymentStatus === BookingPaymentStatusEnum.AWAITING_PAYMENT
    ) {
      y += 16;
      doc.font('Helvetica-Bold').fontSize(11).fillColor(INK);
      doc.text('Pay by bank transfer', left, y);
      y += 18;
      const bank: [string, string][] = [
        ['Bank', invoice.bankTransfer.bankName],
        ['Account name', invoice.bankTransfer.accountName],
        ['Account number', invoice.bankTransfer.accountNumber],
        ['Valid until', dayTime(invoice.bankTransfer.expiresAt)],
      ];
      for (const [label, value] of bank) {
        this.label(doc, label, left, y);
        doc.font('Helvetica').fontSize(10).fillColor(INK);
        doc.text(String(value ?? '-'), left + 110, y);
        y += 16;
      }
    }

    // Footer.
    const footerY = doc.page.height - doc.page.margins.bottom - 30;
    this.rule(doc, footerY - 8, left, right);
    doc.font('Helvetica').fontSize(8).fillColor(MUTED);
    doc.text('Thank you for advertising with VAAD.', left, footerY, {
      width,
      align: 'center',
      lineBreak: true,
    });
  }

  private label(doc: PDFKit.PDFDocument, text: string, x: number, y: number) {
    doc.font('Helvetica').fontSize(9).fillColor(MUTED);
    doc.text(text.toUpperCase(), x, y + 1);
  }

  private rule(doc: PDFKit.PDFDocument, y: number, from: number, to: number) {
    doc.moveTo(from, y).lineTo(to, y).lineWidth(0.7).strokeColor(LINE).stroke();
  }
}
