import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ImagePlus, Package, PackagePlus, Printer, Search, Tag } from 'lucide-react';
import type { FixedUserRole, ProductDto, ProductType } from '@modern-store/shared-types';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { DeviceStickerLabel } from '@/components/shared/print-preview-frames';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { apiRequest } from '@/lib/api-client';
import {
  fileToCompressedBase64,
  getProductImageUrl,
  uploadProductImage,
} from '@/lib/product-images';
import { formatCurrencyEgp } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  READY_GOOD: 'جهاز جاهز',
  ASSEMBLED_GOOD: 'جهاز مجمّع',
  SPARE_PART: 'قطعة غيار',
  SERVICE: 'خدمة / مصنعية',
};

const UNIT_LABELS: Record<string, string> = {
  PIECE: 'قطعة',
  SET: 'طقم',
  METER: 'متر',
  LITER: 'لتر',
  CARTON: 'كرتونة',
};

/**
 * Screen #07: Products Catalog (Arabic RTL) with clickable Product Detail Sub-Page,
 * offline Base64 image storage/preview, and printable Device/Warranty Sticker.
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
  const pushToast = useToastStore((state) => state.pushToast);
  const [search, setSearch] = React.useState('');
  const [typeFilter, setTypeFilter] = React.useState<string>('ALL');
  const [selectedProduct, setSelectedProduct] = React.useState<ProductDto | null>(null);
  const [imageVersion, setImageVersion] = React.useState(0);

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

  // Product Detail Sub-Page
  if (selectedProduct) {
    const currentImage = getProductImageUrl(selectedProduct.id, imageVersion);

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button variant="outline" onClick={() => setSelectedProduct(null)}>
            <ArrowRight className="h-4 w-4" />
            <span>العودة لقائمة المنتجات</span>
          </Button>
          <Badge variant="info">{PRODUCT_TYPE_LABELS[selectedProduct.productType]}</Badge>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-2xl">
                <Package className="h-6 w-6 text-primary" />
                <span>{selectedProduct.nameAr}</span>
              </CardTitle>
              <CardDescription>
                كود داخلي:{' '}
                <span className="font-mono font-bold" dir="ltr">
                  {selectedProduct.internalCode}
                </span>{' '}
                — التصنيف: {selectedProduct.categoryNameAr}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap items-start gap-5">
                <img
                  src={currentImage}
                  alt={selectedProduct.nameAr}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="h-40 w-40 rounded-xl border border-border object-cover shadow-sm"
                />

                <div className="min-w-[200px] flex-1 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-border bg-background p-3">
                      <p className="text-xs text-muted-foreground">سعر البيع</p>
                      <p className="mt-1 text-xl font-black text-primary tabular-nums">
                        {formatCurrencyEgp(selectedProduct.retailPrice)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-background p-3">
                      <p className="text-xs text-muted-foreground">المتاح بالمخزن</p>
                      <p className="mt-1 text-xl font-black tabular-nums">
                        {selectedProduct.productType === 'SERVICE'
                          ? 'خدمة'
                          : `${selectedProduct.availableQty} ${UNIT_LABELS[selectedProduct.unit] ?? ''}`}
                      </p>
                    </div>
                    {role === 'OWNER' &&
                    (selectedProduct.movingAvgCost !== null ||
                      selectedProduct.purchaseCost !== null) ? (
                      <div className="rounded-xl border border-border bg-background p-3">
                        <p className="text-xs text-muted-foreground">
                          متوسط التكلفة (MWA — المستخدم بالتقارير)
                        </p>
                        <p className="mt-1 text-lg font-bold tabular-nums">
                          {formatCurrencyEgp(
                            selectedProduct.movingAvgCost ?? selectedProduct.purchaseCost ?? 0,
                          )}
                        </p>
                        {selectedProduct.purchaseCost !== null &&
                        selectedProduct.movingAvgCost !== null &&
                        selectedProduct.purchaseCost !== selectedProduct.movingAvgCost ? (
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            آخر سعر شراء: {formatCurrencyEgp(selectedProduct.purchaseCost)}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="rounded-xl border border-border bg-background p-3">
                      <p className="text-xs text-muted-foreground">حد التنبيه للنواقص</p>
                      <p className="mt-1 text-lg font-bold tabular-nums">
                        {selectedProduct.minStockAlert}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold hover:bg-muted">
                      <ImagePlus className="h-4 w-4 text-primary" />
                      <span>{currentImage ? 'تغيير الصورة' : 'رفع صورة (Base64)'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          try {
                            const dataUrl = await fileToCompressedBase64(file);
                            await uploadProductImage(selectedProduct.id, dataUrl, token);
                            setImageVersion((v) => v + 1);
                            pushToast({
                              title: 'تم حفظ صورة المنتج على الخادم المحلي',
                              description:
                                'تم تخزين الصورة في مجلد product-images وقاعدة البيانات.',
                              variant: 'success',
                              impacts: [
                                {
                                  area: 'عرض المنتج',
                                  detail: 'تظهر الصورة الآن في الكتالوج وشاشة البيع الجديد',
                                },
                              ],
                            });
                          } catch (err) {
                            pushToast({
                              title: 'تعذر حفظ الصورة',
                              description: err instanceof Error ? err.message : 'ملف غير مدعوم',
                              variant: 'danger',
                            });
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Tag className="h-5 w-5 text-primary" />
                <span>ملصق الجهاز والضمان</span>
              </CardTitle>
              <CardDescription>
                اطبع الملصق وألصقه على المعدة لتسهيل ربطها عند الصيانة لاحقاً.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col items-center gap-4">
              <DeviceStickerLabel
                productName={selectedProduct.nameAr}
                productCode={selectedProduct.internalCode}
              />
              <Button className="w-full" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                <span>طباعة ملصق الجهاز</span>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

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
      cell: (row) => {
        const thumb = getProductImageUrl(row.id);
        return (
          <div className="flex items-center gap-3">
            <img
              src={thumb}
              alt={row.nameAr}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="h-10 w-10 shrink-0 rounded-lg border border-border object-cover"
            />
            <div className="min-w-0">
              <div className="truncate font-bold">{row.nameAr}</div>
              <div className="text-xs text-muted-foreground">{row.categoryNameAr}</div>
            </div>
          </div>
        );
      },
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
            header: 'متوسط التكلفة (MWA)',
            align: 'left' as const,
            cell: (row: ProductDto) => {
              const effectiveCost = row.movingAvgCost ?? row.purchaseCost;
              if (effectiveCost === null) return '—';
              return (
                <div>
                  <div className="font-semibold tabular-nums">
                    {formatCurrencyEgp(effectiveCost)}
                  </div>
                  {row.purchaseCost !== null &&
                  row.movingAvgCost !== null &&
                  row.purchaseCost !== row.movingAvgCost ? (
                    <div className="text-[11px] text-muted-foreground tabular-nums">
                      آخر شراء: {formatCurrencyEgp(row.purchaseCost)}
                    </div>
                  ) : null}
                </div>
              );
            },
          },
        ]
      : []),
    {
      key: 'retail',
      header: 'سعر البيع',
      align: 'left',
      cell: (row) => {
        const effectiveCost = row.movingAvgCost ?? row.purchaseCost;
        const isBelowCost =
          role === 'OWNER' &&
          row.productType !== 'SERVICE' &&
          effectiveCost !== null &&
          row.retailPrice < effectiveCost;
        return (
          <div>
            <span className="font-bold tabular-nums">{formatCurrencyEgp(row.retailPrice)}</span>
            {isBelowCost ? (
              <div className="mt-0.5">
                <Badge variant="danger">أقل من التكلفة</Badge>
              </div>
            ) : null}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'التفاصيل',
      align: 'center',
      cell: (row) => (
        <Button size="sm" variant="outline" onClick={() => setSelectedProduct(row)}>
          عرض التفاصيل
        </Button>
      ),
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
            اضغط &quot;عرض التفاصيل&quot; لأي صنف لفتح صفحته الكاملة مع الصورة وملصق الجهاز.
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
