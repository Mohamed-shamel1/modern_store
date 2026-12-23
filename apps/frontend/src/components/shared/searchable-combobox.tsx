import * as React from 'react';
import { Check, Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface ComboboxOption {
  value: string;
  label: string;
  hint?: string;
}

export interface SearchableComboboxProps {
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  id?: string;
  className?: string;
}

/**
 * Keyboard-friendly Arabic RTL searchable selector designed for fast POS
 * product/customer lookups (ArrowUp / ArrowDown / Enter / Escape).
 */
export function SearchableCombobox({
  options,
  value,
  onChange,
  placeholder = 'ابحث بالاسم أو الكود...',
  emptyText = 'لا توجد نتائج مطابقة',
  id,
  className,
}: SearchableComboboxProps): React.JSX.Element {
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return options;
    }
    return options.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.hint?.toLowerCase().includes(q),
    );
  }, [options, query]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  React.useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const selectItem = (option: ComboboxOption) => {
    onChange(option.value);
    setQuery('');
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          value={open ? query : (selectedOption?.label ?? '')}
          placeholder={placeholder}
          className="pr-11"
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (!open && (event.key === 'ArrowDown' || event.key === 'Enter')) {
              setOpen(true);
              return;
            }
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setActiveIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              setActiveIndex((i) => Math.max(i - 1, 0));
            } else if (event.key === 'Enter' && open) {
              const target = filtered[activeIndex];
              if (target) {
                event.preventDefault();
                selectItem(target);
              }
            } else if (event.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
      </div>

      {open ? (
        <ul
          role="listbox"
          className="absolute z-30 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border-2 border-border bg-card p-1.5 shadow-lg"
        >
          {filtered.length === 0 ? (
            <li className="px-4 py-3 text-center text-sm text-muted-foreground">{emptyText}</li>
          ) : (
            filtered.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === activeIndex;
              return (
                <li
                  key={opt.value}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    selectItem(opt);
                  }}
                  className={cn(
                    'flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-base transition-colors',
                    isHighlighted ? 'bg-accent text-accent-foreground' : 'text-foreground',
                  )}
                >
                  <div className="min-w-0">
                    <div className="font-semibold">{opt.label}</div>
                    {opt.hint ? (
                      <div className="text-xs text-muted-foreground" dir="ltr">
                        {opt.hint}
                      </div>
                    ) : null}
                  </div>
                  {isSelected ? <Check className="h-5 w-5 shrink-0 text-primary" /> : null}
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}
