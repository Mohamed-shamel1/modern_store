// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmployeesScreen } from './features/employees/employees-screen';
import { MaintenanceIntakeScreen } from './features/maintenance/maintenance-screens';
import { PosScreen } from './features/sales/sales-screens';
import { TreasuryScreen } from './features/treasury/treasury-screens';
import { useAuthStore } from './stores/auth.store';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('Core Arabic RTL Feature Screens (Unit Tests)', () => {
  beforeEach(() => {
    useAuthStore.setState({
      token: 'test-token',
      user: {
        userId: 'u-1',
        employeeId: 'e-1',
        username: 'owner',
        displayNameAr: 'صاحب المحل',
        role: 'OWNER',
        mustChangePin: false,
      },
      isLockScreenOpen: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('EmployeesScreen opens real add-employee form and posts to /employees', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      if (init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            employee: {
              id: 'e-2',
              fullName: 'أحمد علي',
              jobTitleAr: 'فني صيانة',
              phone: '01012345678',
              commissionRatePct: 2,
              isActive: true,
              notes: null,
              hasLoginAccount: false,
              loginAccount: null,
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ employees: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    renderWithQuery(<EmployeesScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'إضافة موظف' }));

    fireEvent.change(screen.getByLabelText(/اسم الموظف/), { target: { value: 'أحمد علي' } });
    fireEvent.change(screen.getByLabelText(/الوظيفة/), { target: { value: 'فني صيانة' } });
    fireEvent.change(screen.getByLabelText(/نسبة العمولة/), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الموظف' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/employees'),
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('PosScreen marks phone mandatory for CREDIT sales (OD-02) and hides commission labels (ERP-28)', () => {
    renderWithQuery(<PosScreen />);
    expect(screen.getByLabelText(/رقم التليفون \(اختياري\)/)).toBeDefined();

    fireEvent.change(screen.getByLabelText(/طريقة الدفع/), { target: { value: 'CREDIT' } });
    expect(screen.getByLabelText(/رقم التليفون \(إجباري للآجل\)/)).toBeDefined();
    expect(screen.getByText('فاتورة مبيعات (معاينة)')).toBeDefined();
    expect(screen.queryByText(/عمولة الموظف/)).toBeNull();
  });

  it('MaintenanceIntakeScreen keeps customer phone off the physical device tag preview (FR-MNT-02)', () => {
    renderWithQuery(<MaintenanceIntakeScreen />);
    fireEvent.change(screen.getByLabelText(/اسم العميل/), { target: { value: 'محمد حسن' } });
    fireEvent.change(screen.getByLabelText(/رقم التليفون/), { target: { value: '01234567890' } });
    fireEvent.change(screen.getByLabelText(/نوع وموديل الجهاز/), {
      target: { value: 'كمبروسر ALFA 50L' },
    });

    expect(screen.getByText('محمد حسن')).toBeDefined();
    expect(screen.getByText('كمبروسر ALFA 50L')).toBeDefined();
    // Phone number must NOT appear inside the exposed physical device tag preview text
    expect(screen.queryByText('01234567890')).toBeNull();
  });

  it('TreasuryScreen displays CASH_MAIN, VODAFONE_CASH, and INSTAPAY separately (FR-FIN-02)', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          balances: { CASH_MAIN: 1500, VODAFONE_CASH: 750, INSTAPAY: 300 },
          activeShift: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderWithQuery(<TreasuryScreen />);
    await waitFor(() => {
      expect(screen.getByText('درج النقدية الرئيسي')).toBeDefined();
      expect(screen.getByText('فودافون كاش (منفصل عن الدرج)')).toBeDefined();
      expect(screen.getByText('إنستا باي (منفصل عن الدرج)')).toBeDefined();
      expect(screen.getByRole('button', { name: 'فتح وردية جديدة' })).toBeDefined();
    });
  });
});
