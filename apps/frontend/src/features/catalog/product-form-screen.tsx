import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PackagePlus } from 'lucide-react';
import type {
  CategoryDto,
  MeasurementUnit,
  ProductDto,
  ProductType,
} from '@modern-store/shared-types';
import { createProductSchema } from '@modern-store/validation';
import { CollapsibleSection } from '@/components/shared/collapsible-section';
import { FormField } from '@/components/shared/form-field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { apiRequest } from '@/lib/api-client';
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

  const categoryOptions = React.useMemo(() => {
    if (categoriesQuery.data && categoriesQuery.data.length > 0) {
      return categoriesQuery.data.map((c) => ({ value: c.id, label: c.nameAr }));
    }
    return SEEDED_CATEGORY_CHOICES;
  }, [categoriesQuery.data]);

  const [internalCode, setInternalCode] = React.useState('');
  const [nameAr, setNameAr] = React.useState('');
  const [productType, setProductType] = React.useState<ProductType>('SPARE_PART');
  const [categoryId, setCategoryId] = React.useState('');
  const [unit, setUnit] = React.useState<MeasurementUnit>('PIECE');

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
  const [errorAr, setErrorAr] = React.useState<string | null>(null);

  const isService = productType === 'SERVICE';

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiRequest<{ product: ProductDto }>('/catalog/products', {
        method: 'POST',
        token,
        body: JSON.stringify(payload),
      }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      pushToast({
        title: `تم حفظ المنتج: ${data.product.nameAr}`,
        description: 'تم تسجيل المنتج وحركة الرصيد الافتتاحي في قاعدة البيانات بنجاح.',
        variant: 'success',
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

            <FormField id="pf-code" label="الكود الداخلي" required>
              <Input
                id="pf-code"
                dir="ltr"
                value={internalCode}
                onChange={(e) => setInternalCode(e.target.value)}
                placeholder="PRD-0001"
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
                hint="تُسجّل كحركة OPENING في سجل المخزون"
              >
                <Input
                  id="pf-opening"
                  type="number"
                  min="0"
                  step="any"
                  value={openingQty}
                  onChange={(e) => setOpeningQty(e.target.value)}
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
