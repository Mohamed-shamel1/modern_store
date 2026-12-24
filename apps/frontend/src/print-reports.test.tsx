// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BomTemplatesScreen } from './features/assembly/assembly-screens';
import { ReportsScreen, StocktakingScreen } from './features/reports/reports-screens';
import { A4PreviewFrame, ThermalPreviewFrame } from './components/shared/print-preview-frames';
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

describe('Print Isolation & Reports / Stocktake / BOM Unit Tests', () => {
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

  it('ThermalPreviewFrame and A4PreviewFrame expose print-target classes (prevents blank page print)', () => {
    const { container } = render(
      <div>
        <ThermalPreviewFrame title="إيصال">
          <p>محتوى حراري</p>
        </ThermalPreviewFrame>
        <A4PreviewFrame title="تقرير A4">
          <p>محتوى التقرير</p>
        </A4PreviewFrame>
      </div>,
    );
    expect(container.querySelector('.thermal-print-target')).not.toBeNull();
    expect(container.querySelector('.a4-print-target')).not.toBeNull();
  });

  it('ReportsScreen renders live operational profit inside printable A4 container', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          invoiceCount: 4,
          report: {
            netBaseRevenue: 10000,
            cogsFrozenIssueCost: 6000,
            grossProfit: 4000,
            operatingExpenses: 1000,
            netOperationalProfit: 3000,
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { container } = renderWithQuery(<ReportsScreen />);
    await waitFor(() => {
      expect(screen.getByText('صافي الربح التشغيلي')).toBeDefined();
      expect(screen.getByText('صافي إيرادات المبيعات والصيانة (الأساسي)')).toBeDefined();
      expect(container.querySelector('.a4-print-target')).not.toBeNull();
    });
  });

  it('StocktakingScreen calculates live variance when operator edits counted quantity', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          balances: [
            {
              productId: 'p-1',
              productNameAr: 'سير كمبروسر A42',
              locationCode: 'SHOWROOM',
              onHandQty: 10,
              availableQty: 10,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderWithQuery(<StocktakingScreen />);
    await waitFor(() => {
      expect(screen.getByText('سير كمبروسر A42')).toBeDefined();
    });

    const countInput = screen.getByDisplayValue('10');
    fireEvent.change(countInput, { target: { value: '8' } });
    expect(screen.getByText('-2')).toBeDefined();
  });

  it('BomTemplatesScreen lists versioned BOM templates from API', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          templates: [
            {
              id: 'bom-1',
              nameAr: 'قالب كمبروسر مودرن 200 لتر',
              finishedProductNameAr: 'كمبروسر مودرن 200 لتر',
              version: 2,
              isActive: true,
              lines: [{ componentNameAr: 'موتور 3 حصان', standardQty: 1 }],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderWithQuery(<BomTemplatesScreen />);
    await waitFor(() => {
      expect(screen.getByText('قالب كمبروسر مودرن 200 لتر')).toBeDefined();
      expect(screen.getByText('v2')).toBeDefined();
    });
  });
});
