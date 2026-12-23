import * as React from 'react';
import { cn } from '@/lib/utils';

export interface PageTabItem {
  key: string;
  label: string;
}

export function SectionTabs({
  tabs,
  activeKey,
  onChange,
  className,
}: {
  tabs: PageTabItem[];
  activeKey: string;
  onChange: (key: string) => void;
  className?: string;
}): React.JSX.Element {
  return (
    <div
      role="tablist"
      className={cn(
        'flex w-full items-center gap-2 overflow-x-auto rounded-xl border border-border bg-card p-1.5 shadow-sm',
        className,
      )}
    >
      {tabs.map((tab) => {
        const isActive = tab.key === activeKey;
        return (
          <button
            key={tab.key}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(tab.key)}
            className={cn(
              'min-h-[42px] shrink-0 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-base',
              isActive
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-foreground hover:bg-muted',
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
