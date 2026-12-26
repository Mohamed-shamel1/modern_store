import * as React from 'react';
import { Package, Plus, Search } from 'lucide-react';
import type { ProductDto } from '@modern-store/shared-types';
import { Input } from '@/components/ui/input';
import { getProductImageBase64 } from '@/lib/product-images';
import { formatCurrencyEgp } from '@/lib/utils';

export interface ProductPickerGridProps {
  products: ProductDto[];
  selectedCounts: Record<string, number>;
  onSelect: (product: ProductDto) => void;
  searchPlaceholder?: string;
  showPrice?: boolean;
  maxVisible?: number;
}

/**
 * Reusable searchable, category-filterable product picker grid (scales to 200+ SKUs cleanly).
 * Shows Base64 product thumbnail, stock badge, optional price, and current count in cart/list.
 */
export function ProductPickerGrid({
  products,
  selectedCounts,
  onSelect,
  searchPlaceholder = 'ابحث بالاسم أو الكود لإضافة الصنف فوراً...',
  showPrice = false,
  maxVisible = 60,
}: ProductPickerGridProps): React.JSX.Element {
  const [search, setSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState('ALL');

  const categories = React.useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.categoryNameAr) set.add(p.categoryNameAr);
    });
    return Array.from(set);
  }, [products]);

  const visibleProducts = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (categoryFilter !== 'ALL' && p.categoryNameAr !== categoryFilter) return false;
        if (!q) return true;
        return (
          p.nameAr.toLowerCase().includes(q) ||
          (p.nameEn?.toLowerCase().includes(q) ?? false) ||
          p.internalCode.toLowerCase().includes(q)
        );
      })
      .slice(0, maxVisible);
  }, [products, search, categoryFilter, maxVisible]);

  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label={searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={searchPlaceholder}
            className="pr-10"
          />
        </div>
        <span className="text-xs font-semibold text-muted-foreground">
          عرض {visibleProducts.length} من {products.length} صنف
        </span>
      </div>

      {categories.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
              categoryFilter === 'ALL'
                ? 'border-primary bg-primary text-white'
                : 'border-border bg-background hover:bg-muted'
            }`}
          >
            الكل
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
                categoryFilter === cat
                  ? 'border-primary bg-primary text-white'
                  : 'border-border bg-background hover:bg-muted'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      ) : null}

      {visibleProducts.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          لا توجد أصناف مطابقة للبحث.
        </p>
      ) : (
        <div className="grid max-h-[280px] grid-cols-1 gap-2.5 overflow-y-auto pl-1 sm:grid-cols-2 lg:grid-cols-3">
          {visibleProducts.map((product) => {
            const thumb =
              getProductImageBase64(product.id) ?? getProductImageBase64(product.internalCode);
            const qtySelected = selectedCounts[product.id] ?? 0;
            return (
              <button
                key={product.id}
                type="button"
                onClick={() => onSelect(product)}
                className={`group flex items-center gap-2.5 rounded-xl border p-2.5 text-right transition-all hover:border-primary hover:bg-primary/5 ${
                  qtySelected > 0
                    ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                    : 'border-border bg-background'
                }`}
              >
                {thumb ? (
                  <img
                    src={thumb}
                    alt={product.nameAr}
                    className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground">
                    <Package className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold">{product.nameAr}</div>
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    {showPrice ? (
                      <span className="font-bold text-primary tabular-nums">
                        {formatCurrencyEgp(product.retailPrice)}
                      </span>
                    ) : (
                      <span className="font-mono text-muted-foreground" dir="ltr">
                        {product.internalCode}
                      </span>
                    )}
                    {product.productType !== 'SERVICE' ? (
                      <span
                        className={
                          product.availableQty <= product.minStockAlert
                            ? 'font-semibold text-amber-500'
                            : 'text-muted-foreground'
                        }
                      >
                        متاح: {product.availableQty}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">خدمة</span>
                    )}
                  </div>
                </div>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary transition-colors group-hover:bg-primary group-hover:text-white">
                  {qtySelected > 0 ? (
                    <span className="text-xs font-black">{qtySelected}</span>
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
