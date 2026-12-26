// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PowerBiDashboard } from './features/dashboard/power-bi-dashboard';
import { useAuthStore } from './stores/auth.store';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('PowerBiDashboard (Offline Recharts Analytics)', () => {
  beforeEach(() => {
    globalThis.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    useAuthStore.setState({
      token: 'owner-token',
      user: {
        userId: 'u-owner',
        employeeId: 'e-owner',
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

  it('renders 3-bar daily chart, Power BI visuals, KPIs, and reloads when switching days', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            analytics: {
              periodDays: 30,
              kpis: {
                totalRevenue: 15000,
                totalSalesRevenue: 12000,
                totalMaintenanceRevenue: 3000,
                totalExpenses: 2000,
                netOperationalProfit: 5500,
                customerReceivables: 1800,
                supplierPayables: 900,
                inventoryValuation: 42000,
                invoiceCount: 10,
                lowStockCount: 1,
                averageTransactionValue: 1500,
                grossMarginPct: 50,
              },
              dailyTrend: [
                {
                  date: '2026-12-20',
                  sales: 5000,
                  maintenance: 1000,
                  grossProfit: 2500,
                  expenses: 500,
                  profit: 2000,
                },
              ],
              sourceBreakdown: [
                { name: 'مبيعات', value: 12000 },
                { name: 'صيانة', value: 3000 },
              ],
              profitWaterfall: [
                { name: 'الإيرادات', value: 15000, fill: '#2563EB' },
                { name: 'تكلفة البضاعة', value: -7500, fill: '#F59E0B' },
                { name: 'المصروفات', value: -2000, fill: '#DC2626' },
                { name: 'صافي الربح', value: 5500, fill: '#10B981' },
              ],
              arAging: [
                { label: '0–30 يوم', amount: 1800, count: 2 },
                { label: '31–60 يوم', amount: 0, count: 0 },
              ],
              expensesBreakdown: [{ name: 'كهرباء', value: 2000 }],
              employeePerformance: [{ name: 'أحمد علي', sales: 12000, commissions: 240 }],
              treasuryBreakdown: [
                { code: 'CASH_MAIN', name: 'درج النقدية الرئيسي', balance: 6000 },
              ],
              maintenanceByStatus: [{ status: 'IN_REPAIR', label: 'جاري الإصلاح', count: 2 }],
              topProducts: [{ nameAr: 'كمبروسر مودرن 200 لتر', revenue: 9000, qty: 2 }],
              lowStockItems: [
                {
                  id: 'p-low',
                  internalCode: 'PRD-009',
                  nameAr: 'سير كمبروسر A42',
                  availableQty: 1,
                  minStockAlert: 3,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    const onNavigate = vi.fn();
    renderWithQuery(<PowerBiDashboard onNavigate={onNavigate} />);

    await waitFor(() => {
      expect(
        screen.getByText('مقارنة اليوم: مكسب اليوم / مصروفات اليوم / المتبقي لليوم'),
      ).toBeDefined();
      expect(screen.getByText('فلوسك راحت فين؟ (من البيع لحد صافي جيبك)')).toBeDefined();
      expect(screen.getByText('الآجل القديم عند العملاء — مين متأخر؟')).toBeDefined();
      expect(screen.getByText('توزيع المصروفات')).toBeDefined();
      expect(screen.getByText('مين بيّع أكتر وليه عمولة؟')).toBeDefined();
      expect(screen.getByText('الأجهزة واقفة فين في الورشة؟')).toBeDefined();
      expect(screen.getByText('سير كمبروسر A42')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: 'آخر 7 أيام' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/reports/dashboard-analytics?days=7'),
        expect.anything(),
      );
    });
  });
});
