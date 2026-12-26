import * as React from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToastStore, type ToastVariant } from '@/stores/toast.store';

const VARIANT_STYLES: Record<ToastVariant, string> = {
  success: 'border-emerald-500/50 bg-[#111c16] text-emerald-200',
  info: 'border-red-500/50 bg-[#1d1213] text-red-100',
  warning: 'border-amber-500/50 bg-[#1f190e] text-amber-200',
  danger: 'border-red-500/70 bg-[#231012] text-red-200',
};

const VARIANT_ICONS: Record<ToastVariant, React.ComponentType<{ className?: string }>> = {
  success: CheckCircle2,
  info: Info,
  warning: AlertTriangle,
  danger: XCircle,
};

export function ToastContainer(): React.JSX.Element | null {
  const { toasts, dismissToast } = useToastStore();
  if (toasts.length === 0) {
    return null;
  }

  return (
    <div
      dir="rtl"
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 left-5 z-50 flex w-full max-w-sm flex-col gap-3"
    >
      {toasts.map((toast) => {
        const Icon = VARIANT_ICONS[toast.variant];
        return (
          <div
            key={toast.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-xl border-2 p-4 shadow-lg',
              VARIANT_STYLES[toast.variant],
            )}
          >
            <Icon className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold leading-snug">{toast.title}</p>
              {toast.description ? (
                <p className="mt-0.5 text-sm leading-relaxed opacity-90">{toast.description}</p>
              ) : null}
              {toast.impacts && toast.impacts.length > 0 ? (
                <div className="mt-2 space-y-1 rounded-lg border border-current/20 bg-black/20 p-2 text-xs">
                  <p className="font-bold opacity-95">الأثر المسجّل:</p>
                  {toast.impacts.map((imp, idx) => (
                    <div key={`${imp.area}-${idx}`} className="flex items-start gap-1.5">
                      <span className="shrink-0 font-bold">• {imp.area}:</span>
                      <span className="opacity-90">{imp.detail}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="إغلاق الإشعار"
              className="rounded-md p-1 opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
