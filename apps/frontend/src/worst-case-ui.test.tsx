// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PinLoginScreen } from './features/auth/pin-login-screen';
import { InventoryMovementsScreen } from './features/inventory/inventory-screens';
import { CreditInvoicesScreen, DailySalesScreen } from './features/sales/sales-screens';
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

describe('Worst-Case & Live UX Verification (Frontend)', () => {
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

  it('PinLoginScreen supports physical keyboard input and show/hide PIN toggle', () => {
    render(<PinLoginScreen onAuthenticated={vi.fn()} />);
    const input = screen.getByLabelText('رمز الدخول المدخل') as HTMLInputElement;
    expect(input.type).toBe('password');

    // Ignores non-digits typed on keyboard
    fireEvent.change(input, { target: { value: '12ab34' } });
    expect(input.value).toBe('1234');

    // Toggle reveal PIN
    fireEvent.click(screen.getByRole('button', { name: 'إظهار رمز الدخول' }));
    expect(input.type).toBe('text');

    fireEvent.click(screen.getByRole('button', { name: 'إخفاء رمز الدخول' }));
    expect(input.type).toBe('password');
  });

  it('InventoryMovementsScreen translates raw movement codes into plain Arabic', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          movements: [
            {
              id: 'm-1',
              productId: 'p-1',
              movementType: 'SALE_ISSUE',
              qtyDelta: -2,
              balanceAfter: 8,
              unitCost: 150,
              referenceCode: 'INV-000001',
              createdAt: new Date().toISOString(),
            },
            {
              id: 'm-2',
              productId: 'p-2',
              movementType: 'ASSEMBLY_COMPONENT_ISSUE',
              qtyDelta: -1,
              balanceAfter: 4,
              unitCost: 2000,
              referenceCode: 'ASM-000001',
              createdAt: new Date().toISOString(),
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderWithQuery(<InventoryMovementsScreen />);
    await waitFor(() => {
      expect(screen.getByText('بيع للعميل')).toBeDefined();
      expect(screen.getByText('صرف لتجميع جهاز')).toBeDefined();
    });
  });

  it('DailySalesScreen shows both POS sale and maintenance invoices with badges and print button', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          date: '2026-12-24',
          totals: {
            invoiceCount: 2,
            salesCount: 1,
            maintenanceCount: 1,
            totalAmount: 1850,
            paidAmount: 1350,
            remainingAmount: 500,
          },
          invoices: [
            {
              id: 'inv-1',
              code: 'INV-000001',
              sourceType: 'POS_SALE',
              status: 'CONFIRMED',
              customerName: 'أحمد سامي',
              paidAmount: 1000,
              remainingAmount: 500,
              paymentMethod: 'CREDIT',
              totals: {
                customerPayable: 1500,
                lines: [
                  {
                    id: 'l-1',
                    descriptionAr: 'موتور',
                    qty: 1,
                    customerUnitPrice: 1500,
                    customerLineTotal: 1500,
                  },
                ],
              },
            },
            {
              id: 'inv-2',
              code: 'INV-000002',
              sourceType: 'MAINTENANCE',
              status: 'CONFIRMED',
              customerName: 'محمود علي',
              paidAmount: 350,
              remainingAmount: 0,
              paymentMethod: 'CASH',
              totals: {
                customerPayable: 350,
                lines: [
                  {
                    id: 'l-2',
                    descriptionAr: 'مصنعية صيانة',
                    qty: 1,
                    customerUnitPrice: 350,
                    customerLineTotal: 350,
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderWithQuery(<DailySalesScreen />);
    await waitFor(() => {
      expect(screen.getByText('أحمد سامي')).toBeDefined();
      expect(screen.getByText('محمود علي')).toBeDefined();
      expect(screen.getByText('بيع')).toBeDefined();
      expect(screen.getByText('صيانة')).toBeDefined();
      expect(screen.getAllByRole('button', { name: 'عرض / طباعة' }).length).toBe(2);
    });
  });

  it('CreditInvoicesScreen lists only unpaid credit invoices with full details and collection action', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          invoices: [
            {
              id: 'inv-paid',
              code: 'INV-000010',
              sourceType: 'POS_SALE',
              status: 'CONFIRMED',
              customerName: 'عميل مسدد',
              paidAmount: 500,
              remainingAmount: 0,
              paymentMethod: 'CASH',
              totals: { customerPayable: 500, lines: [] },
            },
            {
              id: 'inv-credit',
              code: 'INV-000011',
              sourceType: 'POS_SALE',
              status: 'CONFIRMED',
              customerName: 'خالد فوزي',
              customerPhone: '01011223344',
              paidAmount: 200,
              remainingAmount: 800,
              paymentMethod: 'CREDIT',
              totals: {
                customerPayable: 1000,
                lines: [
                  {
                    id: 'l-1',
                    descriptionAr: 'رأس كمبروسر',
                    qty: 1,
                    customerUnitPrice: 1000,
                    customerLineTotal: 1000,
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderWithQuery(<CreditInvoicesScreen />);
    await waitFor(() => {
      expect(screen.getByText('خالد فوزي')).toBeDefined();
      expect(screen.queryByText('عميل مسدد')).toBeNull();
      expect(screen.getByRole('button', { name: 'تفاصيل / تحصيل' })).toBeDefined();
    });
  });
});
