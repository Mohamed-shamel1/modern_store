import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Package, PackagePlus, Search } from 'lucide-react';
import type { FixedUserRole, ProductDto, ProductType } from '@modern-store/shared-types';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { apiRequest } from '@/lib/api-client';
import { formatCurrencyEgp } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';

const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  READY_GOOD: 'جهاز جاهز',
  ASSEMBLED_GOOD: 'جهاز مجمّع',
  SPARE_PART: 'قطعة غيار',
  SERVICE: 'خدمة / مصنعية',
};

/**
 * Screen #07: Products Catalog (Arabic RTL).
 * Fetches live products from PostgreSQL via /api/v1/catalog/products when authenticated.
 * Strictly hides purchase/inventory cost columns when role === 'STAFF' (OD-03).
 */
export function ProductsScreen({
  role,
  products: providedProducts,
  onAddProduct,
}: {
  role: FixedUserRole;
  products?: ProductDto[];
  onAddProduct?: () => void;
}): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const [search, setSearch] = React.useState('');
  const [typeFilter, setTypeFilter] = React.useState<string>('ALL');

  const productsQuery = useQuery({
    queryKey: ['catalog-products', token],
    enabled: Boolean(token) && !providedProducts,
    queryFn: async () => {
      const data = await apiRequest<{ products: ProductDto[] }>('/catalog/products', { token });
      return data.products;
    },
  });

  const filtered = React.useMemo(() => {
    const products = providedProducts ?? productsQuery.data ?? [];
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (typeFilter !== 'ALL' && p.productType !== typeFilter) return false;
      if (!q) return true;
      return (
        p.nameAr.toLowerCase().includes(q) ||
        (p.nameEn?.toLowerCase().includes(q) ?? false) ||
        p.internalCode.toLowerCase().includes(q)
      );
    });
  }, [providedProducts, productsQuery.data, search, typeFilter]);

  const columns: DataTableColumn<ProductDto>[] = [
    {
      key: 'code',
      header: 'الكود',
      cell: (row) => (
        <span className="font-mono text-sm font-semibold text-muted-foreground" dir="ltr">
          {row.internalCode}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'اسم المنتج',
      cell: (row) => (
        <div>
          <div className="font-bold">{row.nameAr}</div>
          <div className="text-xs text-muted-foreground">{row.categoryNameAr}</div>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'النوع',
      align: 'center',
      cell: (row) => <Badge variant="info">{PRODUCT_TYPE_LABELS[row.productType]}</Badge>,
    },
    {
      key: 'stock',
      header: 'المتاح',
      align: 'center',
      cell: (row) =>
        row.productType === 'SERVICE' ? (
          <span className="text-sm text-muted-foreground">—</span>
        ) : (
          <Badge variant={row.availableQty <= row.minStockAlert ? 'warning' : 'success'}>
            {row.availableQty}
          </Badge>
        ),
    },
    ...(role === 'OWNER'
      ? [
          {
            key: 'cost',
            header: 'تكلفة الشراء',
            align: 'left' as const,
            cell: (row: ProductDto) =>
              row.purchaseCost !== null ? formatCurrencyEgp(row.purchaseCost) : '—',
          },
        ]
      : []),
    {
      key: 'retail',
      header: 'سعر البيع',
      align: 'left',
      cell: (row) => <span className="font-bold">{formatCurrencyEgp(row.retailPrice)}</span>,
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2.5">
            <Package className="h-6 w-6 text-primary" />
            <span>المنتجات وقطع الغيار والخدمات</span>
          </CardTitle>
          <CardDescription>
            بحث سريع بالاسم العربي/الإنجليزي أو الكود الداخلي (بدون حاجة لباركود).
          </CardDescription>
        </div>
        {role === 'OWNER' && onAddProduct ? (
          <Button size="lg" onClick={onAddProduct}>
            <PackagePlus className="h-5 w-5" />
            <span>إضافة منتج</span>
          </Button>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="relative md:col-span-2">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو الكود الداخلي..."
              className="pr-11"
            />
          </div>
          <Select
            aria-label="تصفية حسب النوع"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            options={[
              { value: 'ALL', label: 'كل الأنواع' },
              { value: 'READY_GOOD', label: 'أجهزة جاهزة' },
              { value: 'ASSEMBLED_GOOD', label: 'أجهزة مجمّعة' },
              { value: 'SPARE_PART', label: 'قطع غيار' },
              { value: 'SERVICE', label: 'خدمات ومصنعية' },
            ]}
          />
        </div>

        {!providedProducts && productsQuery.isLoading ? (
          <LoadingState label="جارٍ تحميل المنتجات..." />
        ) : !providedProducts && productsQuery.isError ? (
          <ErrorState
            title="تعذر تحميل المنتجات"
            message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
            onRetry={() => void productsQuery.refetch()}
          />
        ) : (
          <DataTable
            columns={columns}
            data={filtered}
            rowKey={(row) => row.id}
            emptySlot={
              <EmptyState
                icon={Package}
                title="لا توجد منتجات مسجلة بعد"
                description="لا يتم إدخال أي منتجات أو كميات وهمية تلقائياً (ERP-19). أضف منتجاتك الحقيقية يدوياً أو عبر استيراد Excel."
                actionLabel={role === 'OWNER' && onAddProduct ? 'إضافة أول منتج' : undefined}
                onAction={role === 'OWNER' ? onAddProduct : undefined}
              />
            }
          />
        )}
      </CardContent>
    </Card>
  );
}
