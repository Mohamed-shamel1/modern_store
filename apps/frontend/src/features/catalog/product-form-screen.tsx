import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, PackagePlus, Trash2 } from 'lucide-react';
import type {
  CategoryDto,
  MeasurementUnit,
  ProductDto,
  ProductType,
} from '@modern-store/shared-types';
import { createProductSchema } from '@modern-store/validation';
import { CollapsibleSection } from '@/components/shared/collapsible-section';
import { FormField } from '@/components/shared/form-field';
import { NumberStepper } from '@/components/shared/number-stepper';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { apiRequest } from '@/lib/api-client';
import { fileToCompressedBase64, uploadProductImage } from '@/lib/product-images';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

const SEEDED_CATEGORY_CHOICES = [
  { value: 'CAT_COMP_READY', label: 'ضواغط هواء جاهزة' },
  { value: 'CAT_COMP_ASM', label: 'ضواغط هواء مجمّعة' },
  { value: 'CAT_HEADS', label: 'رؤوس ضواغط الهواء' },
  { value: 'CAT_MOTORS', label: 'مواتير كهربائية' },
  { value: 'CAT_TANKS', label: 'خزانات هواء وخزانات فوم' },
  { value: 'CAT_SPARES_MECH', label: 'قطع غيار ميكانيكية للضواغط' },
  { value: 'CAT_VALVES_GAUGES', label: 'مفاتيح ضغط وعدادات وصمامات' },
  { value: 'CAT_BELTS_HOSES', label: 'سيور وخراطيم ووصلات' },
  { value: 'CAT_WASH_EQUIP', label: 'طلمبات ومعدات غسيل السيارات' },
  { value: 'CAT_DETAILING_TOOLS', label: 'عدد وأدوات تفصيل السيارات' },
  { value: 'CAT_CHEMICALS', label: 'مواد ومستلزمات تنظيف وتلميع' },
  { value: 'CAT_SERVICES', label: 'خدمات الصيانة والتجميع والمصنعية' },
];

/**
 * Screen #08: Simple Progressive-Disclosure Product Creation Form (Arabic RTL).
 * Only essential fields are shown upfront; brand/model/location/min-stock/notes
 * remain collapsed by default per Section 07 & Section 10 UX standards.
 */
const PRODUCT_CODE_PREFIX: Record<ProductType, string> = {
  READY_GOOD: 'RDY',
  ASSEMBLED_GOOD: 'ASM',
  SPARE_PART: 'PRT',
  SERVICE: 'SRV',
};

function generateNextProductCode(products: ProductDto[], productType: ProductType): string {
  const prefix = PRODUCT_CODE_PREFIX[productType];
  const regex = new RegExp(`^${prefix}-(\\d+)$`, 'i');
  let maxSeq = 0;
  for (const p of products) {
    const match = regex.exec(p.internalCode.trim());
    if (match?.[1]) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) {
        maxSeq = n;
      }
    }
  }
  return `${prefix}-${String(maxSeq + 1).padStart(5, '0')}`;
}

export function ProductFormScreen({ onSaved }: { onSaved?: () => void }): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const categoriesQuery = useQuery({
    queryKey: ['catalog-categories', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ categories: CategoryDto[] }>('/catalog/categories', {
        token,
      });
      return data.categories;
    },
  });

  const existingProductsQuery = useQuery({
    queryKey: ['catalog-products', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ products: ProductDto[] }>('/catalog/products', { token });
      return data.products;
    },
  });

  const categoryOptions = React.useMemo(() => {
    if (categoriesQuery.data && categoriesQuery.data.length > 0) {
      return categoriesQuery.data.map((c) => ({ value: c.id, label: c.nameAr }));
    }
    return SEEDED_CATEGORY_CHOICES;
  }, [categoriesQuery.data]);

  const [nameAr, setNameAr] = React.useState('');
  const [productType, setProductType] = React.useState<ProductType>('SPARE_PART');
  const [categoryId, setCategoryId] = React.useState('');
  const [unit, setUnit] = React.useState<MeasurementUnit>('PIECE');

  const internalCode = React.useMemo(
    () => generateNextProductCode(existingProductsQuery.data ?? [], productType),
    [existingProductsQuery.data, productType],
  );

  React.useEffect(() => {
    if (!categoryId && categoryOptions.length > 0) {
      setCategoryId(categoryOptions[0]!.value);
    }
  }, [categoryId, categoryOptions]);
  const [openingQty, setOpeningQty] = React.useState('0');
  const [purchaseCost, setPurchaseCost] = React.useState('');
  const [retailPrice, setRetailPrice] = React.useState('');
  const [wholesalePrice, setWholesalePrice] = React.useState('');

  // Collapsed optional fields
  const [brand, setBrand] = React.useState('');
  const [model, setModel] = React.useState('');
  const [storageNote, setStorageNote] = React.useState('');
  const [minStockAlert, setMinStockAlert] = React.useState('0');
  const [notes, setNotes] = React.useState('');
  const [imageBase64, setImageBase64] = React.useState<string | null>(null);
  const [errorAr, setErrorAr] = React.useState<string | null>(null);

  const isService = productType === 'SERVICE';

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiRequest<{ product: ProductDto }>('/catalog/products', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    onSuccess: async (data) => {
      let imageSavedToServer = false;
      if (imageBase64 && token) {
        try {
          await uploadProductImage(data.product.id, imageBase64, token);
          imageSavedToServer = true;
        } catch {
          // Product creation succeeded; image upload can be retried from Product Detail page.
        }
      }
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      pushToast({
        title: `تم حفظ المنتج: ${data.product.nameAr}`,
        description: 'تمت إضافة الصنف بنجاح.',
        variant: 'success',
        impacts: [
          { area: 'المنتجات', detail: `تم إنشاء كود ${data.product.internalCode}` },
          {
            area: 'المخزون',
            detail: isService
              ? 'خدمة — لا يخصم أو يضيف رصيد مخزون'
              : `تم تسجيل رصيد افتتاحي (${openingQty || 0}) كحركة موثقة`,
          },
          ...(imageBase64
            ? [
                {
                  area: 'صورة المنتج',
                  detail: imageSavedToServer
                    ? 'تم حفظ الصورة على الخادم المحلي وقاعدة البيانات'
                    : 'تعذر رفع الصورة الآن — يمكنك رفعها من صفحة تفاصيل المنتج',
                },
              ]
            : []),
        ],
      });
      onSaved?.();
    },
    onError: (err: Error) => {
      setErrorAr(err.message);
      pushToast({
        title: 'تعذر حفظ المنتج',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = createProductSchema.safeParse({
      internalCode,
      nameAr,
      productType,
      categoryId,
      unit,
      purchaseCost: purchaseCost === '' ? 0 : Number(purchaseCost),
      retailPrice: retailPrice === '' ? -1 : Number(retailPrice),
      wholesalePrice: wholesalePrice === '' ? null : Number(wholesalePrice),
      openingQty: isService ? 0 : Number(openingQty || 0),
      minStockAlert: Number(minStockAlert || 0),
      brand: brand || null,
      model: model || null,
      storageNote: storageNote || null,
      notes: notes || null,
    });

    if (!parsed.success) {
      setErrorAr(parsed.error.issues[0]?.message ?? 'يرجى مراجعة بيانات المنتج');
      return;
    }

    setErrorAr(null);
    if (!token) {
      pushToast({
        title: 'يتطلب تسجيل الدخول بحساب صاحب المحل',
        description: 'سجّل الدخول بالرقم السري (PIN) لحفظ المنتج في PostgreSQL.',
        variant: 'warning',
      });
      return;
    }
    createMutation.mutate(parsed.data as unknown as Record<string, unknown>);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <PackagePlus className="h-6 w-6 text-primary" />
          <span>إضافة منتج جديد</span>
        </CardTitle>
        <CardDescription>
          أدخل البيانات الأساسية فقط — الرصيد الافتتاحي يُسجل تلقائياً كحركة مخزون موثّقة.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Primary Fields (Always Visible) */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <FormField id="pf-name" label="اسم المنتج" required>
              <Input
                id="pf-name"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="مثال: طقم جوانات رأس كمبروسر"
              />
            </FormField>

            <FormField
              id="pf-code"
              label="الكود الداخلي (تلقائي)"
              hint="يتولّد تلقائياً حسب نوع الصنف (RDY / ASM / PRT / SRV) بدون كتابة يدوية"
              required
            >
              <Input
                id="pf-code"
                dir="ltr"
                readOnly
                value={internalCode}
                className="cursor-not-allowed bg-muted/50 font-mono font-bold text-primary"
              />
            </FormField>

            <FormField id="pf-type" label="نوع الصنف" required>
              <Select
                id="pf-type"
                value={productType}
                onChange={(e) => setProductType(e.target.value as ProductType)}
                options={[
                  { value: 'READY_GOOD', label: 'جهاز جاهز للبيع' },
                  { value: 'ASSEMBLED_GOOD', label: 'جهاز مجمّع بالورشة' },
                  { value: 'SPARE_PART', label: 'قطعة غيار' },
                  { value: 'SERVICE', label: 'خدمة / مصنعية (بدون مخزون)' },
                ]}
              />
            </FormField>

            <FormField id="pf-cat" label="التصنيف" required>
              <Select
                id="pf-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                options={categoryOptions}
              />
            </FormField>

            <FormField id="pf-unit" label="وحدة القياس" required>
              <Select
                id="pf-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value as MeasurementUnit)}
                options={[
                  { value: 'PIECE', label: 'قطعة' },
                  { value: 'SET', label: 'طقم' },
                  { value: 'METER', label: 'متر' },
                  { value: 'LITER', label: 'لتر' },
                  { value: 'CARTON', label: 'كرتونة' },
                ]}
              />
            </FormField>

            {!isService ? (
              <FormField
                id="pf-opening"
                label="الكمية الافتتاحية"
                hint="تُسجّل تلقائياً كحركة رصيد افتتاحي في المخزون"
              >
                <NumberStepper
                  id="pf-opening"
                  ariaLabel="الكمية الافتتاحية"
                  value={Number(openingQty || 0)}
                  min={0}
                  onChange={(next) => setOpeningQty(String(next))}
                  className="w-full justify-between"
                />
              </FormField>
            ) : null}

            <FormField id="pf-cost" label="سعر الشراء / التكلفة (ج.م)" required>
              <Input
                id="pf-cost"
                type="number"
                min="0"
                step="0.01"
                value={purchaseCost}
                onChange={(e) => setPurchaseCost(e.target.value)}
                placeholder="0.00"
              />
            </FormField>

            <FormField id="pf-retail" label="سعر البيع القطاعي (ج.م)" required>
              <Input
                id="pf-retail"
                type="number"
                min="0"
                step="0.01"
                value={retailPrice}
                onChange={(e) => setRetailPrice(e.target.value)}
                placeholder="0.00"
              />
            </FormField>

            <FormField id="pf-wholesale" label="سعر الجملة (اختياري — ج.م)">
              <Input
                id="pf-wholesale"
                type="number"
                min="0"
                step="0.01"
                value={wholesalePrice}
                onChange={(e) => setWholesalePrice(e.target.value)}
                placeholder="اختياري"
              />
            </FormField>
          </div>

          {productType !== 'SERVICE' &&
          retailPrice !== '' &&
          purchaseCost !== '' &&
          Number(retailPrice) < Number(purchaseCost) ? (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm font-bold text-red-700 dark:text-red-300">
              تنبيه: سعر البيع ({retailPrice} ج.م) أقل من تكلفة الشراء ({purchaseCost} ج.م) — كل
              عملية بيع لهذا الصنف ستظهر كخسارة في تقارير الجرد والأرباح!
            </div>
          ) : null}

          {/* Product Image Upload (stored locally as compressed Base64 — 100% offline) */}
          <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4">
            <div className="flex flex-wrap items-center gap-4">
              {imageBase64 ? (
                <img
                  src={imageBase64}
                  alt="معاينة صورة المنتج"
                  className="h-24 w-24 rounded-xl border border-border object-cover shadow-sm"
                />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground">
                  <ImagePlus className="h-8 w-8" />
                </div>
              )}
              <div className="min-w-0 flex-1 space-y-2">
                <p className="font-bold">صورة المنتج (اختياري — تُخزن مضغوطة Base64 بدون إنترنت)</p>
                <p className="text-xs text-muted-foreground">
                  تُرفع الصورة مضغوطة وتُحفظ على الخادم المحلي (`product-images`) وتظهر في الكتالوج
                  وشاشة البيع الجديد والتجميع.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-semibold hover:bg-muted">
                    <ImagePlus className="h-4 w-4 text-primary" />
                    <span>{imageBase64 ? 'تغيير الصورة' : 'اختيار صورة من الجهاز'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const dataUrl = await fileToCompressedBase64(file);
                          setImageBase64(dataUrl);
                        } catch (err) {
                          pushToast({
                            title: 'تعذر قراءة الصورة',
                            description: err instanceof Error ? err.message : 'ملف غير مدعوم',
                            variant: 'danger',
                          });
                        }
                      }}
                    />
                  </label>
                  {imageBase64 ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setImageBase64(null)}
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>إزالة الصورة</span>
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>

          {/* Progressive Disclosure: Collapsed Advanced Specifications */}
          <CollapsibleSection
            title="تفاصيل ومواصفات إضافية — اختياري"
            subtitle="الماركة، الموديل، مكان التخزين، حد التنبيه للنواقص، وملاحظات"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField id="pf-brand" label="الماركة">
                <Input
                  id="pf-brand"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="مثال: ALFA / MODERN / SOLVAR"
                />
              </FormField>
              <FormField id="pf-model" label="الموديل">
                <Input
                  id="pf-model"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="مثال: Z2080 / 200L"
                />
              </FormField>
              <FormField id="pf-storage" label="مكان التخزين بالرف">
                <Input
                  id="pf-storage"
                  value={storageNote}
                  onChange={(e) => setStorageNote(e.target.value)}
                  placeholder="مثال: رف ب — درج أحمر 3"
                />
              </FormField>
              <FormField id="pf-min" label="حد التنبيه للنواقص">
                <Input
                  id="pf-min"
                  type="number"
                  min="0"
                  step="any"
                  value={minStockAlert}
                  onChange={(e) => setMinStockAlert(e.target.value)}
                />
              </FormField>
              <div className="md:col-span-2">
                <FormField id="pf-notes" label="ملاحظات">
                  <Textarea
                    id="pf-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="أي توافقات أو ملاحظات فنية..."
                  />
                </FormField>
              </div>
            </div>
          </CollapsibleSection>

          {errorAr ? (
            <p role="alert" className="text-sm font-semibold text-destructive">
              {errorAr}
            </p>
          ) : null}

          <div className="flex justify-end gap-3 pt-2">
            <Button type="submit" size="xl" disabled={createMutation.isPending}>
              <PackagePlus className="h-5 w-5" />
              <span>{createMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ المنتج'}</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
