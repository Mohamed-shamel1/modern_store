// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CollapsibleSection } from './components/shared/collapsible-section';
import { DataTable } from './components/shared/data-table';
import { SearchableCombobox } from './components/shared/searchable-combobox';
import { EmptyState } from './components/shared/states';

describe('Phase 01 Design System Shared Components', () => {
  it('CollapsibleSection toggles progressive disclosure content', () => {
    render(
      <CollapsibleSection title="تفاصيل إضافية">
        <p>محتوى متقدم</p>
      </CollapsibleSection>,
    );

    expect(screen.queryByText('محتوى متقدم')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'تفاصيل إضافية' });
    fireEvent.click(toggle);
    expect(screen.getByText('محتوى متقدم')).toBeDefined();
  });

  it('SearchableCombobox filters and selects via keyboard Enter', () => {
    const onChange = vi.fn();
    render(
      <SearchableCombobox
        options={[
          { value: 'a', label: 'كمبروسر هواء' },
          { value: 'b', label: 'طقم جوانات' },
        ]}
        value=""
        onChange={onChange}
      />,
    );

    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value: 'جوانات' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('DataTable renders emptySlot when data array is empty', () => {
    render(
      <DataTable
        columns={[{ key: 'name', header: 'الاسم', cell: (r: { name: string }) => r.name }]}
        data={[]}
        rowKey={(r) => r.name}
        emptySlot={<EmptyState title="لا توجد سجلات" description="أضف أول سجل للبدء." />}
      />,
    );

    expect(screen.getByText('لا توجد سجلات')).toBeDefined();
  });
});
