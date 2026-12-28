// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProductFormScreen } from './features/catalog/product-form-screen';
import { ProductsScreen } from './features/catalog/products-screen';

describe('Phase 04 Catalog Arabic RTL UI', () => {
  it('ProductFormScreen uses progressive disclosure (optional specs collapsed by default)', () => {
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <ProductFormScreen />
      </QueryClientProvider>,
    );

    expect(screen.getByLabelText(/اسم المنتج/)).toBeDefined();
    expect(screen.queryByLabelText('الماركة')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /تفاصيل ومواصفات إضافية/ }));
    expect(screen.getByLabelText('الماركة')).toBeDefined();
  });

  it('ProductsScreen hides purchase cost column for STAFF role', () => {
    const sample = [
      {
        id: '1',
        internalCode: 'PRD-1',
        nameAr: 'طنبورة كمبروسر',
        nameEn: null,
        productType: 'SPARE_PART' as const,
        categoryId: 'cat-1',
        categoryNameAr: 'قطع غيار ميكانيكية للضواغط',
        unit: 'PIECE' as const,
        brand: null,
        model: null,
        storageNote: null,
        purchaseCost: 100,
        movingAvgCost: 100,
        retailPrice: 180,
        wholesalePrice: null,
        minStockAlert: 1,
        availableQty: 4,
        isActive: true,
        notes: null,
        attributes: [],
      },
    ];

    const queryClient = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <ProductsScreen role="OWNER" products={sample} />
      </QueryClientProvider>,
    );
    expect(screen.getByText('متوسط التكلفة (MWA)')).toBeDefined();

    rerender(
      <QueryClientProvider client={queryClient}>
        <ProductsScreen role="STAFF" products={sample} />
      </QueryClientProvider>,
    );
    expect(screen.queryByText('متوسط التكلفة (MWA)')).toBeNull();
  });
});
