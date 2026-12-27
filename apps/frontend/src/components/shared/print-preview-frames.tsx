import * as React from 'react';
import { APP_METADATA } from '@modern-store/shared-config';
import { cn } from '@/lib/utils';

/**
 * Deterministic offline SVG barcode strip derived from a document/product code
 * (zero external libraries or CDN fonts required).
 */
export function OfflineCodeBars({
  code,
  height = 28,
}: {
  code: string;
  height?: number;
}): React.JSX.Element {
  const bars = React.useMemo(() => {
    const out: Array<{ x: number; w: number }> = [];
    let x = 2;
    const seedStr = code || 'MS-000001';
    for (let i = 0; i < seedStr.length; i += 1) {
      const ch = seedStr.charCodeAt(i);
      const pattern = [(ch % 2) + 1, ((ch >> 1) % 2) + 1, ((ch >> 2) % 2) + 1];
      pattern.forEach((w, idx) => {
        if (idx % 2 === 0) {
          out.push({ x, w });
        }
        x += w + 1.2;
      });
    }
    return { bars: out, width: Math.max(80, x + 2) };
  }, [code]);

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${bars.width} ${height}`}
        className="h-7 w-full max-w-[190px] text-black"
        role="img"
        aria-label={`باركود ${code}`}
        preserveAspectRatio="none"
      >
        {bars.bars.map((bar, idx) => (
          <rect
            key={`${bar.x}-${idx}`}
            x={bar.x}
            y={0}
            width={bar.w}
            height={height}
            fill="currentColor"
          />
        ))}
      </svg>
      <span className="mt-0.5 font-mono text-[10px] font-bold tracking-wider" dir="ltr">
        {code}
      </span>
    </div>
  );
}

/**
 * Formats an ISO or Date timestamp in Africa/Cairo timezone for printed receipts.
 */
export function formatCairoDateTime(value?: string | Date | null): string {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleString('ar-EG', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

/**
 * On-screen preview frame matching an 80mm thermal roll (72mm printable width).
 * Always uses white paper + the crisp transparent LIGHT SVG logo (no black ink box!).
 */
export function ThermalPreviewFrame({
  title,
  children,
  className,
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  return (
    <div className={cn('flex flex-col items-center gap-3', className)}>
      <span className="text-sm font-semibold text-muted-foreground print:hidden">{title}</span>
      <div
        dir="rtl"
        className="thermal-print-target w-[308px] rounded-md border-2 border-dashed border-slate-400 bg-white p-3.5 font-sans text-black shadow-md print:m-0 print:w-[72mm] print:rounded-none print:border-0 print:p-1.5 print:shadow-none"
      >
        <div className="border-b border-dashed border-slate-500 pb-2 text-center print:pb-1.5">
          <img
            src="./branding/modern-store-horizontal-light.svg"
            alt="شعار مودرن أستور"
            className="mx-auto mb-1 h-7 w-auto object-contain print:h-6"
          />
          <p className="text-sm font-bold leading-tight">{APP_METADATA.brandNameAr}</p>
          <p className="text-[10px] text-slate-700">{APP_METADATA.brandSubtitleAr}</p>
        </div>
        <div className="pt-2 text-[11px] leading-snug print:pt-1.5">{children}</div>
      </div>
    </div>
  );
}

export interface ThermalReceiptItemRow {
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export interface StandardThermalReceiptProps {
  previewTitle?: string;
  docTitle: string;
  docCode: string;
  secondaryCodeLabel?: string;
  secondaryCode?: string;
  dateTime?: string | Date | null;
  customerName?: string;
  deviceSummary?: string;
  paymentMethodLabel?: string;
  items: ThermalReceiptItemRow[];
  discountAmount?: number;
  totalAmount: number;
  paidAmount?: number;
  remainingAmount?: number;
  operatorName?: string;
  operatorLabel?: string;
  footerNote?: string;
  rawFallbackText?: string;
}

/**
 * Standard Egyptian equipment/service shop 80mm thermal receipt layout.
 * Enforces ERP-28 confidentiality: never prints employee commissions or internal costs.
 */
export function StandardThermalReceipt({
  previewTitle = 'معاينة الإيصال الحراري (80mm)',
  docTitle,
  docCode,
  secondaryCodeLabel,
  secondaryCode,
  dateTime,
  customerName,
  deviceSummary,
  paymentMethodLabel,
  items,
  discountAmount,
  totalAmount,
  paidAmount,
  remainingAmount,
  operatorName,
  operatorLabel = 'القائم بالعملية / المستلم',
  footerNote = 'يرجى الاحتفاظ بالفاتورة وملصق الجهاز عند طلب الصيانة أو الضمان.',
}: StandardThermalReceiptProps): React.JSX.Element {
  return (
    <ThermalPreviewFrame title={previewTitle}>
      <div className="space-y-2.5 text-black">
        <div className="rounded border border-slate-400 bg-slate-100 py-1 text-center text-sm font-bold">
          {docTitle}
        </div>

        <div className="space-y-1 border-b border-dashed border-slate-400 pb-2 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-700">رقم المستند:</span>
            <span className="font-mono font-bold" dir="ltr">
              {docCode}
            </span>
          </div>
          {secondaryCode ? (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">
                {secondaryCodeLabel ?? 'مرجع مرتبط'}:
              </span>
              <span className="font-mono font-bold" dir="ltr">
                {secondaryCode}
              </span>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-slate-700">التاريخ:</span>
            <span className="tabular-nums">{formatCairoDateTime(dateTime)}</span>
          </div>
          {customerName ? (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">العميل:</span>
              <span className="font-bold">{customerName}</span>
            </div>
          ) : null}
          {deviceSummary ? (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">الجهاز / البيان:</span>
              <span className="font-semibold">{deviceSummary}</span>
            </div>
          ) : null}
          {paymentMethodLabel ? (
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">طريقة الدفع:</span>
              <span className="font-semibold">{paymentMethodLabel}</span>
            </div>
          ) : null}
        </div>

        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-b-2 border-slate-800 bg-slate-100 text-right">
              <th className="px-1 py-1 font-bold">الصنف</th>
              <th className="w-8 px-1 py-1 text-center font-bold">ك</th>
              <th className="w-14 px-1 py-1 text-center font-bold">سعر</th>
              <th className="w-16 px-1 py-1 text-left font-bold">إجمالي</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-dashed divide-slate-300">
            {items.map((item, idx) => (
              <tr key={`${item.name}-${idx}`}>
                <td className="px-1 py-1.5 font-medium leading-tight">{item.name}</td>
                <td className="px-1 py-1.5 text-center tabular-nums">{item.qty}</td>
                <td className="px-1 py-1.5 text-center tabular-nums">
                  {item.unitPrice.toLocaleString('ar-EG')}
                </td>
                <td className="px-1 py-1.5 text-left font-bold tabular-nums">
                  {item.lineTotal.toLocaleString('ar-EG')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="space-y-1 border-t-2 border-slate-800 pt-1.5 text-xs">
          {discountAmount !== undefined && discountAmount > 0 ? (
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span>الخصم:</span>
              <span className="tabular-nums">-{discountAmount.toLocaleString('ar-EG')} ج.م</span>
            </div>
          ) : null}
          <div className="flex items-center justify-between text-sm font-black">
            <span>الإجمالي النهائي:</span>
            <span className="tabular-nums">{totalAmount.toLocaleString('ar-EG')} ج.م</span>
          </div>
          {paidAmount !== undefined ? (
            <div className="flex items-center justify-between text-[11px]">
              <span>المدفوع:</span>
              <span className="font-bold tabular-nums">
                {paidAmount.toLocaleString('ar-EG')} ج.م
              </span>
            </div>
          ) : null}
          {remainingAmount !== undefined && remainingAmount > 0 ? (
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span>المتبقي (آجل):</span>
              <span className="tabular-nums">{remainingAmount.toLocaleString('ar-EG')} ج.م</span>
            </div>
          ) : null}
        </div>

        {operatorName ? (
          <div className="flex items-center justify-between border-t border-dashed border-slate-400 pt-1.5 text-[11px]">
            <span className="text-slate-700">{operatorLabel}:</span>
            <span className="font-bold">{operatorName}</span>
          </div>
        ) : null}

        <div className="border-t border-dashed border-slate-400 pt-2 text-center">
          <OfflineCodeBars code={docCode} height={24} />
          <p className="mt-1.5 text-[10px] leading-snug text-slate-700">{footerNote}</p>
          <p className="mt-1 text-[10px] font-bold">شكراً لتعاملكم مع {APP_METADATA.brandNameAr}</p>
        </div>
      </div>
    </ThermalPreviewFrame>
  );
}

/**
 * Printable physical Equipment / Warranty Sticker (`ملصق جهاز مرتبط بالفاتورة`)
 * placed on compressors / car-wash equipment so future maintenance links right back to its sale invoice.
 */
export function DeviceStickerLabel({
  productName,
  productCode,
  invoiceCode,
  saleDate,
  title = 'ملصق الجهاز والضمان (يطبع ويلصق على المعدة)',
}: {
  productName: string;
  productCode: string;
  invoiceCode?: string;
  saleDate?: string | Date | null;
  title?: string;
}): React.JSX.Element {
  const combinedCode = invoiceCode ? `${invoiceCode}` : productCode;
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="text-xs font-semibold text-muted-foreground">{title}</span>
      <div
        dir="rtl"
        className="sticker-print-target w-[240px] rounded-md border-2 border-dashed border-slate-500 bg-white p-2.5 text-center text-black shadow-sm print:m-0 print:w-[54mm] print:border print:border-black print:shadow-none"
      >
        <p className="text-xs font-black tracking-tight">{APP_METADATA.brandNameAr}</p>
        <p className="truncate text-[11px] font-bold">{productName}</p>
        <div className="mt-1 flex items-center justify-between border-y border-slate-300 py-0.5 text-[10px]">
          <span>كود: {productCode}</span>
          {invoiceCode ? (
            <span className="font-mono font-bold" dir="ltr">
              {invoiceCode}
            </span>
          ) : null}
        </div>
        {saleDate ? (
          <p className="mt-0.5 text-[9px] text-slate-600">تاريخ: {formatCairoDateTime(saleDate)}</p>
        ) : null}
        <div className="mt-1">
          <OfflineCodeBars code={combinedCode} height={22} />
        </div>
        <p className="mt-0.5 text-[9px] font-semibold text-slate-700">ملصق ضمان وصيانة — لا يُنزع</p>
      </div>
    </div>
  );
}

/**
 * Printable A4 operational report preview frame for PDF/Print workflows.
 */
export function A4PreviewFrame({
  title,
  subtitle,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      dir="rtl"
      className={cn(
        'a4-print-target mx-auto w-full max-w-3xl rounded-lg border-2 border-border bg-white p-8 text-black shadow-md print:m-0 print:max-w-none print:rounded-none print:border-0 print:shadow-none',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-4 border-b-2 border-slate-900 pb-4">
        <div>
          <h4 className="text-xl font-bold text-slate-950">{title}</h4>
          {subtitle ? <p className="mt-1 text-sm text-slate-600">{subtitle}</p> : null}
        </div>
        <div className="flex flex-col items-end gap-1">
          <img
            src="./branding/modern-store-horizontal-light.svg"
            alt="شعار مودرن أستور"
            className="h-7 w-auto object-contain"
          />
          <span className="text-xs text-slate-600">{APP_METADATA.brandNameAr} — مقاس A4</span>
        </div>
      </div>
      <div className="pt-5">{children}</div>
    </div>
  );
}
