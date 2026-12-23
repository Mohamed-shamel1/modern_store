import * as React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CollapsibleSectionProps {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Progressive-disclosure container keeping primary forms (like Add Product) calm
 * and uncluttered while keeping advanced fields one click away.
 */
export function CollapsibleSection({
  title,
  subtitle,
  defaultOpen = false,
  children,
  className,
}: CollapsibleSectionProps): React.JSX.Element {
  const [isOpen, setIsOpen] = React.useState(defaultOpen);
  const contentId = React.useId();

  return (
    <div className={cn('overflow-hidden rounded-xl border-2 border-border bg-card', className)}>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={contentId}
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-right transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div>
          <span className="block text-base font-bold text-foreground">{title}</span>
          {subtitle ? (
            <span className="mt-0.5 block text-sm text-muted-foreground">{subtitle}</span>
          ) : null}
        </div>
        {isOpen ? (
          <ChevronUp className="h-5 w-5 shrink-0 text-primary" />
        ) : (
          <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground" />
        )}
      </button>
      {isOpen ? (
        <div id={contentId} className="border-t border-border bg-background/50 p-5">
          {children}
        </div>
      ) : null}
    </div>
  );
}
