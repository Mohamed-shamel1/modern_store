// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProductFormScreen } from './features/catalog/product-form-screen';
import { ProductsScreen } from './features/catalog/products-screen';

describe('Phase 04 Catalog Arabic RTL UI', () => {
  it('ProductFormScreen uses progressive disclosure (optional specs collapsed by default)', () => {
    render(<ProductFormScreen />);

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

    const { rerender } = render(<ProductsScreen role="OWNER" products={sample} />);
    expect(screen.getByText('تكلفة الشراء')).toBeDefined();

    rerender(<ProductsScreen role="STAFF" products={sample} />);
    expect(screen.queryByText('تكلفة الشراء')).toBeNull();
  });
});
