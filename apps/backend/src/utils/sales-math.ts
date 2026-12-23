import { roundMoney } from './inventory-math.js';

export interface SaleLineInput {
  id: string;
  descriptionAr: string;
  qty: number;
  baseUnitPrice: number;
  discountAmount?: number;
  isCommissionEligible?: boolean;
}

export interface ComputedSaleLine {
  id: string;
  descriptionAr: string;
  qty: number;
  baseUnitPrice: number;
  discountAmount: number;
  netBaseTotal: number;
  allocatedSurcharge: number;
  customerUnitPrice: number;
  customerLineTotal: number;
}

export interface ComputedInvoiceTotals {
  baseSubtotal: number;
  discountAmount: number;
  commissionBase: number;
  commissionRatePct: number;
  commissionAmount: number;
  customerPayable: number;
  lines: ComputedSaleLine[];
}

/**
 * Computes seller commission surcharge (ERP-22) and proportionally allocates it
 * across eligible customer-facing line totals with deterministic piastre rounding
 * so `sum(customerLineTotal) === customerPayable` and receipts stay arithmetically
 * exact without exposing employee commission labels (OD-01 / ERP-28).
 *
 * Example: base 1,000 EGP + 2% => commission 20 EGP, customerPayable 1,020 EGP.
 */
export function calculateInvoiceTotalsWithSurcharge(
  rawLines: SaleLineInput[],
  commissionRatePct: number,
): ComputedInvoiceTotals {
  const safeRate = Math.max(0, Math.min(100, commissionRatePct));

  const prepared = rawLines.map((line) => {
    const gross = roundMoney(line.qty * line.baseUnitPrice);
    const discount = roundMoney(Math.max(0, Math.min(gross, line.discountAmount ?? 0)));
    const net = roundMoney(gross - discount);
    return {
      ...line,
      gross,
      discount,
      net,
      eligible: line.isCommissionEligible !== false,
    };
  });

  const baseSubtotal = roundMoney(prepared.reduce((sum, l) => sum + l.gross, 0));
  const discountAmount = roundMoney(prepared.reduce((sum, l) => sum + l.discount, 0));
  const commissionBase = roundMoney(
    prepared.filter((l) => l.eligible).reduce((sum, l) => sum + l.net, 0),
  );
  const commissionAmount = roundMoney((commissionBase * safeRate) / 100);
  const targetSurchargePiastres = Math.round(commissionAmount * 100);

  const eligibleIndices = prepared
    .map((l, idx) => (l.eligible && l.net > 0 ? idx : -1))
    .filter((idx) => idx >= 0);

  let distributedPiastres = 0;
  const allocatedByIndex = new Map<number, number>();

  eligibleIndices.forEach((lineIdx, pos) => {
    const isLast = pos === eligibleIndices.length - 1;
    const lineNet = prepared[lineIdx]!.net;
    const linePiastres = isLast
      ? targetSurchargePiastres - distributedPiastres
      : Math.floor((targetSurchargePiastres * lineNet) / commissionBase);
    distributedPiastres += linePiastres;
    allocatedByIndex.set(lineIdx, linePiastres / 100);
  });

  const lines: ComputedSaleLine[] = prepared.map((line, idx) => {
    const allocatedSurcharge = roundMoney(allocatedByIndex.get(idx) ?? 0);
    const customerLineTotal = roundMoney(line.net + allocatedSurcharge);
    const customerUnitPrice = line.qty > 0 ? roundMoney(customerLineTotal / line.qty) : 0;
    return {
      id: line.id,
      descriptionAr: line.descriptionAr,
      qty: line.qty,
      baseUnitPrice: line.baseUnitPrice,
      discountAmount: line.discount,
      netBaseTotal: line.net,
      allocatedSurcharge,
      customerUnitPrice,
      customerLineTotal,
    };
  });

  const totalNet = roundMoney(prepared.reduce((sum, l) => sum + l.net, 0));
  const customerPayable = roundMoney(totalNet + commissionAmount);

  return {
    baseSubtotal,
    discountAmount,
    commissionBase,
    commissionRatePct: safeRate,
    commissionAmount,
    customerPayable,
    lines,
  };
}

/**
 * Generates plain-text customer-facing 80mm thermal receipt content.
 * STRICT PRIVACY INVARIANT (ERP-28): MUST NEVER include employee commission labels,
 * commission rates/amounts, or internal purchase costs.
 */
export function buildCustomerReceiptText(params: {
  invoiceCode: string;
  customerName: string;
  lines: ComputedSaleLine[];
  customerPayable: number;
  paidAmount: number;
  remainingAmount: number;
}): string {
  const lineRows = params.lines.map(
    (l) => `${l.descriptionAr} | ${l.qty} × ${l.customerUnitPrice} = ${l.customerLineTotal} ج.م`,
  );
  return [
    'مودرن أستور — معدات ومستلزمات مغاسل السيارات',
    `رقم الفاتورة: ${params.invoiceCode}`,
    `العميل: ${params.customerName}`,
    ...lineRows,
    `الإجمالي: ${params.customerPayable} ج.م`,
    `المدفوع: ${params.paidAmount} ج.م`,
    `المتبقي: ${params.remainingAmount} ج.م`,
  ].join('\n');
}
