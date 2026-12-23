import * as React from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}): React.JSX.Element {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-card px-6 py-12 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-accent text-primary">
        <Icon className="h-8 w-8" />
      </div>
      <h4 className="mt-4 text-xl font-bold text-foreground">{title}</h4>
      <p className="mt-1.5 max-w-md text-base text-muted-foreground">{description}</p>
      {actionLabel && onAction ? (
        <Button size="lg" className="mt-6" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

export function ErrorState({
  title = 'حدث خطأ أثناء تحميل البيانات',
  message = 'تأكد من تشغيل الخادم المحلي وقاعدة البيانات ثم حاول مرة أخرى.',
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}): React.JSX.Element {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-xl border-2 border-red-500/40 bg-red-50 px-6 py-10 text-center dark:bg-red-950/35"
    >
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500/15 text-red-600 dark:text-red-400">
        <AlertCircle className="h-7 w-7" />
      </div>
      <h4 className="mt-4 text-xl font-bold text-red-900 dark:text-red-100">{title}</h4>
      <p className="mt-1.5 max-w-md text-base text-red-800 dark:text-red-200/85">{message}</p>
      {onRetry ? (
        <Button variant="outline" size="lg" className="mt-5" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" />
          <span>إعادة المحاولة</span>
        </Button>
      ) : null}
    </div>
  );
}

export function LoadingState({
  label = 'جاري تحميل البيانات...',
  rows = 3,
}: {
  label?: string;
  rows?: number;
}): React.JSX.Element {
  return (
    <div
      role="status"
      aria-live="polite"
      className="space-y-4 rounded-xl border border-border bg-card p-6"
    >
      <p className="text-base font-semibold text-muted-foreground">{label}</p>
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, index) => (
          <Skeleton key={index} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}
