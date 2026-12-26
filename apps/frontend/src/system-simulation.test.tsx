// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProductDto } from '@modern-store/shared-types';
import { NumberStepper } from './components/shared/number-stepper';
import {
  DeviceStickerLabel,
  StandardThermalReceipt,
} from './components/shared/print-preview-frames';
import { ProductPickerGrid } from './components/shared/product-picker-grid';
import { ToastContainer } from './components/shared/toast-container';
import { AssemblyOrdersScreen, BomTemplatesScreen } from './features/assembly/assembly-screens';
import { ProductsScreen } from './features/catalog/products-screen';
import { ReportsScreen } from './features/reports/reports-screens';
import { CustomersScreen } from './features/sales/sales-screens';
import { useAuthStore } from './stores/auth.store';
import { useToastStore } from './stores/toast.store';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

/**
 * Isolated realistic in-memory fixtures (NOT written to PostgreSQL, respecting ERP-19).
 * Simulates a real Egyptian air-compressor, car-wash, assembly, and maintenance shop.
 */
function buildRealisticCatalog(count = 250): ProductDto[] {
  const categories = ['ضواغط هواء', 'قطع غيار ميكانيكية', 'طلمبات غسيل', 'سيور وخراطيم'];
  return Array.from({ length: count }, (_, idx) => {
    const seq = String(idx + 1).padStart(5, '0');
    const isAssembled = idx % 10 === 0;
    const isSpare = idx % 3 === 0;
    const type = isAssembled ? 'ASSEMBLED_GOOD' : isSpare ? 'SPARE_PART' : 'READY_GOOD';
    const prefix = type === 'ASSEMBLED_GOOD' ? 'ASM' : type === 'SPARE_PART' ? 'PRT' : 'RDY';
    return {
      id: `prod-${seq}`,
      internalCode: `${prefix}-${seq}`,
      nameAr:
        idx === 141
          ? 'طقم جوانات رأس كمبروسر 200 لتر'
          : idx === 0
            ? 'كمبروسر مودرن 200 لتر مجمّع'
            : `صنف معدات رقم ${idx + 1}`,
      nameEn: null,
      productType: type,
      categoryId: `cat-${idx % categories.length}`,
      categoryNameAr: categories[idx % categories.length]!,
      unit: 'PIECE',
      purchaseCost: 500 + idx * 5,
      movingAvgCost: 500 + idx * 5,
      retailPrice: 800 + idx * 10,
      wholesalePrice: 720 + idx * 9,
      minStockAlert: 3,
      brand: 'MODERN',
      model: `M-${idx + 1}`,
      storageNote: 'المعرض',
      notes: null,
      isActive: true,
      availableQty: idx === 141 ? 2 : 10 + (idx % 15),
      attributes: [],
    };
  });
}

describe('System Design & Non-Technical Shop User Simulation', () => {
  beforeEach(() => {
    useAuthStore.setState({
      token: 'owner-sim-token',
      user: {
        userId: 'u-owner',
        employeeId: 'e-owner',
        username: 'owner',
        displayNameAr: 'الحاج محمود (صاحب المحل)',
        role: 'OWNER',
        mustChangePin: false,
      },
      isLockScreenOpen: false,
    });
    useToastStore.setState({ toasts: [] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('NumberStepper renders + on right, - on left, and clamps safely at min/max', () => {
    const onChange = vi.fn();
    render(<NumberStepper value={2} min={1} max={3} ariaLabel="كمية" onChange={onChange} />);

    const plusBtn = screen.getByRole('button', { name: 'زيادة كمية' });
    const minusBtn = screen.getByRole('button', { name: 'إنقاص كمية' });
    const wrapper = plusBtn.parentElement!;

    expect(wrapper.getAttribute('dir')).toBe('rtl');
    expect(wrapper.firstElementChild).toBe(plusBtn);
    expect(wrapper.lastElementChild).toBe(minusBtn);

    fireEvent.click(plusBtn);
    expect(onChange).toHaveBeenCalledWith(3);

    fireEvent.click(minusBtn);
    expect(onChange).toHaveBeenCalledWith(1);
  });

  it('ProductPickerGrid handles 250+ SKUs cleanly with instant search & category chips', () => {
    const catalog = buildRealisticCatalog(250);
    const onSelect = vi.fn();

    render(
      <ProductPickerGrid
        products={catalog}
        selectedCounts={{ 'prod-00001': 2 }}
        onSelect={onSelect}
        showPrice
      />,
    );

    expect(screen.getByText('عرض 60 من 250 صنف')).toBeDefined();

    // Non-technical user searches in plain Arabic for gasket kit
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'جوانات' } });
    expect(screen.getByText('طقم جوانات رأس كمبروسر 200 لتر')).toBeDefined();
    expect(screen.getByText('عرض 1 من 250 صنف')).toBeDefined();

    fireEvent.click(screen.getByText('طقم جوانات رأس كمبروسر 200 لتر'));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ internalCode: 'PRT-00142' }));
  });

  it('StandardThermalReceipt & DeviceStickerLabel match shop layout and hide commissions (ERP-28)', () => {
    render(
      <div>
        <StandardThermalReceipt
          docTitle="فاتورة مبيعات"
          docCode="INV-000125"
          customerName="ورشة النور لغسيل السيارات"
          paymentMethodLabel="نقدي"
          items={[
            { name: 'كمبروسر مودرن 200 لتر', qty: 1, unitPrice: 8500, lineTotal: 8500 },
            { name: 'طقم جوانات رأس', qty: 2, unitPrice: 150, lineTotal: 300 },
          ]}
          totalAmount={8800}
          paidAmount={8800}
          remainingAmount={0}
          operatorName="أحمد علي"
          operatorLabel="البائع"
        />
        <DeviceStickerLabel
          productName="كمبروسر مودرن 200 لتر"
          productCode="ASM-00001"
          invoiceCode="INV-000125"
        />
      </div>,
    );

    expect(screen.getByText('الصنف')).toBeDefined();
    expect(screen.getByText('إجمالي')).toBeDefined();
    expect(screen.getByText('أحمد علي')).toBeDefined();
    expect(screen.getAllByText('INV-000125').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('ملصق ضمان وصيانة — لا يُنزع')).toBeDefined();
    expect(screen.queryByText(/عمولة/)).toBeNull();
  });

  it('ToastContainer shows clear plain-Arabic action impact breakdown', () => {
    useToastStore.getState().pushToast({
      title: 'تم تأكيد الفاتورة INV-000125',
      variant: 'success',
      impacts: [
        { area: 'المخزون', detail: 'تم خصم كمبروسر واحد من المعرض' },
        { area: 'الخزينة', detail: 'تم توريد 8,800 ج.م إلى درج النقدية' },
      ],
    });
    render(<ToastContainer />);
    expect(screen.getByText('الأثر المسجّل:')).toBeDefined();
    expect(screen.getByText(/المخزون/)).toBeDefined();
    expect(screen.getByText(/الخزينة/)).toBeDefined();
  });

  it('ProductsScreen detail sub-page enforces OWNER vs STAFF cost visibility (OD-03)', () => {
    const sample = buildRealisticCatalog(1);
    const { rerender } = renderWithQuery(<ProductsScreen role="STAFF" products={sample} />);

    fireEvent.click(screen.getByRole('button', { name: 'عرض التفاصيل' }));
    expect(screen.getAllByText('كمبروسر مودرن 200 لتر مجمّع').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('طباعة ملصق الجهاز')).toBeDefined();
    expect(screen.queryByText(/تكلفة الشراء \(صاحب المحل\)/)).toBeNull();

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ProductsScreen role="OWNER" products={sample} />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/تكلفة الشراء \(صاحب المحل\)/)).toBeDefined();
  });

  it('CustomersScreen opens dedicated customer sub-page with sales & maintenance invoices', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/invoices')) {
        return new Response(
          JSON.stringify({
            invoices: [
              {
                id: 'inv-1',
                code: 'INV-000010',
                sourceType: 'POS_SALE',
                status: 'CONFIRMED',
                customerName: 'معلم طارق',
                paidAmount: 2000,
                remainingAmount: 1000,
                totals: { customerPayable: 3000, lines: [] },
              },
              {
                id: 'inv-2',
                code: 'INV-000011',
                sourceType: 'MAINTENANCE',
                status: 'CONFIRMED',
                customerName: 'معلم طارق',
                paidAmount: 500,
                remainingAmount: 0,
                totals: { customerPayable: 500, lines: [] },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          customers: [
            {
              id: 'cust-1',
              name: 'معلم طارق',
              phone: '01012345678',
              invoiceCount: 2,
              totalSales: 3500,
              remainingDebt: 1000,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    renderWithQuery(<CustomersScreen />);
    await waitFor(() => expect(screen.getByText('معلم طارق')).toBeDefined());

    fireEvent.click(screen.getByRole('button', { name: 'فتح صفحة العميل' }));
    await waitFor(() => {
      expect(screen.getByText('العودة لقائمة العملاء')).toBeDefined();
      expect(screen.getByText('INV-000010')).toBeDefined();
      expect(screen.getByText('INV-000011')).toBeDefined();
      expect(screen.getByText('صيانة')).toBeDefined();
      expect(screen.getByText('بيع')).toBeDefined();
    });
  });

  it('Assembly & BOM screens display plain-Arabic explanations and 3-step guided flow', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(JSON.stringify({ orders: [], templates: [], products: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    renderWithQuery(
      <div>
        <AssemblyOrdersScreen />
        <BomTemplatesScreen />
      </div>,
    );

    expect(screen.getByText(/يعني إيه "تجميع جهاز"؟/)).toBeDefined();
    expect(screen.getByText(/يعني إيه "قالب التجميع"؟/)).toBeDefined();
    expect(screen.getByText(/حفظ القالب لا يخصم أي مخزون/)).toBeDefined();
  });

  it('ReportsScreen updates plain-Arabic explanation across daily, monthly, and annual tabs', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            invoiceCount: 4,
            report: {
              netBaseRevenue: 12000,
              cogsFrozenIssueCost: 7000,
              grossProfit: 5000,
              operatingExpenses: 1000,
              netOperationalProfit: 4000,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    renderWithQuery(<ReportsScreen />);
    await waitFor(() => {
      expect(screen.getByText(/إزاي تقرأ تقرير الجرد والأرباح اليومي؟/)).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: 'جرد شهري' }));
    expect(screen.getByText(/إزاي تقرأ تقرير الجرد والأرباح الشهري؟/)).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'جرد سنوي' }));
    expect(screen.getByText(/إزاي تقرأ تقرير الجرد والأرباح السنوي؟/)).toBeDefined();
  });
});
