import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold transition-colors',
  {
    variants: {
      variant: {
        neutral: 'border-border bg-secondary text-secondary-foreground',
        success:
          'border-emerald-600/35 bg-emerald-500/15 text-emerald-700 dark:border-emerald-500/40 dark:text-emerald-300',
        warning:
          'border-amber-600/35 bg-amber-500/15 text-amber-800 dark:border-amber-500/40 dark:text-amber-300',
        danger:
          'border-red-600/40 bg-red-500/15 text-red-700 dark:border-red-500/45 dark:text-red-300',
        info: 'border-primary/40 bg-primary/15 text-primary dark:text-red-200',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps): React.JSX.Element {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
