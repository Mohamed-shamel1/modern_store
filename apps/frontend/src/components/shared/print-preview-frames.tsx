import * as React from 'react';
import { APP_METADATA } from '@modern-store/shared-config';
import { cn } from '@/lib/utils';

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
      <span className="text-sm font-semibold text-muted-foreground">{title}</span>
      <div
        dir="rtl"
        className="thermal-print-target w-[302px] rounded-md border-2 border-dashed border-slate-400 bg-white p-4 font-sans text-black shadow-md print:m-0 print:w-[76mm] print:rounded-none print:border-0 print:p-2 print:shadow-none"
      >
        <div className="border-b border-dashed border-slate-500 pb-3 text-center">
          <img
            src="./branding/modern-store-horizontal-light.svg"
            alt="شعار مودرن أستور"
            className="mx-auto mb-2 h-8 w-auto object-contain"
          />
          <p className="text-base font-bold leading-tight">{APP_METADATA.brandNameAr}</p>
          <p className="text-xs text-slate-700">{APP_METADATA.brandSubtitleAr}</p>
        </div>
        <div className="pt-3 text-sm leading-relaxed">{children}</div>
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
