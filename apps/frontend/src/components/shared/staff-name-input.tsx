import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';

interface EmployeeListItem {
  id: string;
  fullName: string;
  jobTitleAr?: string | null;
  isActive: boolean;
}

export interface StaffNameInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

/**
 * Allows freely typing a staff name OR picking directly from the Employees list
 * (`الموظفون والعمولات`) via native offline `<datalist>` autocomplete.
 */
export function StaffNameInput({
  id,
  value,
  onChange,
  placeholder = 'اختر من الموظفين أو اكتب الاسم...',
  className,
}: StaffNameInputProps): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const listId = `${id}-staff-list`;

  const employeesQuery = useQuery({
    queryKey: ['employees-list', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ employees: EmployeeListItem[] }>('/employees', { token });
      return data.employees.filter((e) => e.isActive);
    },
    staleTime: 60_000,
  });

  const employees = employeesQuery.data ?? [];

  return (
    <>
      <Input
        id={id}
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={className}
      />
      <datalist id={listId}>
        {employees.map((emp) => (
          <option key={emp.id} value={emp.fullName}>
            {emp.jobTitleAr ? `${emp.fullName} — ${emp.jobTitleAr}` : emp.fullName}
          </option>
        ))}
      </datalist>
    </>
  );
}
