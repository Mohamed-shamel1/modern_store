import { describe, expect, it } from 'vitest';
import { buildCustomerReceiptText, calculateInvoiceTotalsWithSurcharge } from './sales-math.js';

describe('Phase 06 Commission Surcharge & Customer Receipt Privacy Math', () => {
  it('computes 1,000 EGP + 2% = 1,020 EGP and allocates surcharge deterministically', () => {
    const totals = calculateInvoiceTotalsWithSurcharge(
      [
        { id: '1', descriptionAr: 'كمبروسر هواء', qty: 1, baseUnitPrice: 600 },
        { id: '2', descriptionAr: 'موتور كهربائي', qty: 1, baseUnitPrice: 400 },
      ],
      2,
    );

    expect(totals.commissionBase).toBe(1000);
    expect(totals.commissionAmount).toBe(20);
    expect(totals.customerPayable).toBe(1020);

    const sumCustomerLines = totals.lines.reduce((s, l) => s + l.customerLineTotal, 0);
    expect(Math.round(sumCustomerLines * 100)).toBe(102000);
    expect(totals.lines[0]?.customerLineTotal).toBe(612);
    expect(totals.lines[1]?.customerLineTotal).toBe(408);
  });

  it('never leaks employee commission labels or costs onto customer receipts (ERP-28)', () => {
    const totals = calculateInvoiceTotalsWithSurcharge(
      [{ id: '1', descriptionAr: 'طلمبة غسيل', qty: 1, baseUnitPrice: 1000 }],
      2,
    );
    const receipt = buildCustomerReceiptText({
      invoiceCode: 'INV-000001',
      customerName: 'عميل نقدي',
      lines: totals.lines,
      customerPayable: totals.customerPayable,
      paidAmount: 1020,
      remainingAmount: 0,
    });

    expect(receipt).toContain('1020 ج.م');
    expect(receipt).not.toContain('عمولة');
    expect(receipt.toLowerCase()).not.toContain('commission');
    expect(receipt).not.toContain('تكلفة');
  });
});
