import * as React from 'react';
import { cn } from '@/lib/utils';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'right' | 'center' | 'left';
  className?: string;
  cell: (row: T) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  emptySlot?: React.ReactNode;
  className?: string;
}

/**
 * High-contrast RTL DataTable with sticky headers, generous 52px+ rows,
 * and tabular numeric alignment designed for shop monitors (1366x768 & 1920x1080).
 */
export function DataTable<T>({
  columns,
  data,
  rowKey,
  onRowClick,
  emptySlot,
  className,
}: DataTableProps<T>): React.JSX.Element {
  if (data.length === 0 && emptySlot) {
    return <>{emptySlot}</>;
  }

  return (
    <div
      className={cn(
        'w-full overflow-x-auto rounded-xl border border-border bg-card shadow-sm',
        className,
      )}
    >
      <table className="w-full border-collapse text-right text-base">
        <thead className="sticky top-0 z-10 border-b-2 border-border bg-muted/80">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={cn(
                  'whitespace-nowrap px-4 py-3.5 text-sm font-bold text-foreground',
                  col.align === 'center' && 'text-center',
                  col.align === 'left' && 'text-left',
                  col.className,
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {data.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              tabIndex={onRowClick ? 0 : undefined}
              onKeyDown={
                onRowClick
                  ? (event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onRowClick(row);
                      }
                    }
                  : undefined
              }
              className={cn(
                'min-h-[52px] transition-colors odd:bg-card even:bg-background/40 hover:bg-accent/50',
                onRowClick && 'cursor-pointer focus-visible:outline-none focus-visible:bg-accent',
              )}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={cn(
                    'px-4 py-3.5 align-middle text-base text-foreground',
                    col.align === 'center' && 'text-center',
                    col.align === 'left' && 'text-left tabular-nums',
                    col.className,
                  )}
                >
                  {col.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
