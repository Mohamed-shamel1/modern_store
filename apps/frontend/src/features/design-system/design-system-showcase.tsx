import * as React from 'react';
import { PackagePlus, Printer, ShieldCheck, Trash2, Wrench } from 'lucide-react';
import { APPROVED_ARABIC_TERMS } from '@modern-store/shared-config';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { CollapsibleSection } from '@/components/shared/collapsible-section';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { FormField } from '@/components/shared/form-field';
import { A4PreviewFrame, ThermalPreviewFrame } from '@/components/shared/print-preview-frames';
import { SearchableCombobox } from '@/components/shared/searchable-combobox';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { useToastStore } from '@/stores/toast.store';

interface ComponentCatalogRow {
  id: string;
  name: string;
  usageAr: string;
  statusLabel: string;
  statusVariant: 'success' | 'info' | 'warning';
}

const DESIGN_SPEC_ROWS: ComponentCatalogRow[] = [
  {
    id: 'row-button',
    name: 'الأزرار القياسية (Button)',
    usageAr: 'ارتفاع 44–56px مع نص عربي بجانب الأيقونة',
    statusLabel: 'معتمد',
    statusVariant: 'success',
  },
  {
    id: 'row-input',
    name: 'حقول الإدخال والقوائم (Input / Select)',
    usageAr: 'حدود واضحة 2px ورسائل خطأ عربية مباشرة',
    statusLabel: 'معتمد',
    statusVariant: 'success',
  },
  {
    id: 'row-thermal',
    name: 'معاينة الإيصال الحراري (80mm)',
    usageAr: 'خط Cairo محلي بدون إظهار عمولة الموظف أو التكلفة',
    statusLabel: 'جاهز للربط',
    statusVariant: 'info',
  },
];

const CATEGORY_PREVIEW_OPTIONS = [
  { value: 'comp', label: 'ضواغط هواء جاهزة', hint: 'CAT-COMP' },
  { value: 'asm', label: 'ضواغط هواء مجمّعة', hint: 'CAT-ASM' },
  { value: 'spares', label: 'قطع غيار ميكانيكية للضواغط', hint: 'CAT-SPARE' },
  { value: 'wash', label: 'طلمبات ومعدات غسيل السيارات', hint: 'CAT-WASH' },
];

/**
 * Phase 01 interactive UI design-system showcase.
 * Strictly zero fabricated stock quantities, customer debts, or invoice prices (ERP-19).
 */
export function DesignSystemShowcase(): React.JSX.Element {
  const pushToast = useToastStore((state) => state.pushToast);
  const [selectedCategory, setSelectedCategory] = React.useState('comp');
  const [confirmOpen, setConfirmOpen] = React.useState(false);

  const columns: DataTableColumn<ComponentCatalogRow>[] = [
    {
      key: 'name',
      header: 'العنصر التصميمي',
      cell: (row) => <span className="font-bold">{row.name}</span>,
    },
    {
      key: 'usage',
      header: 'معيار الاستخدام',
      cell: (row) => <span className="text-muted-foreground">{row.usageAr}</span>,
    },
    {
      key: 'status',
      header: 'الحالة',
      align: 'center',
      cell: (row) => <Badge variant={row.statusVariant}>{row.statusLabel}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Buttons & Badges */}
      <Card>
        <CardHeader>
          <CardTitle>الأزرار والشارات التشغيلية</CardTitle>
          <CardDescription>
            مقاسات كبيرة ومريحة لشاشات المحل (1366×768 و 1920×1080) مع نص عربي واضح بجانب كل أيقونة.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="xl"
              onClick={() =>
                pushToast({
                  title: 'تمت تجربة الإشعار بنجاح',
                  description: 'سيظهر هذا التنبيه عند حفظ الفواتير أو تنفيذ العمليات.',
                  variant: 'success',
                })
              }
            >
              <ShieldCheck className="h-5 w-5" />
              <span>{APPROVED_ARABIC_TERMS.newSale}</span>
            </Button>
            <Button variant="secondary" size="lg">
              <PackagePlus className="h-5 w-5" />
              <span>{APPROVED_ARABIC_TERMS.addProduct}</span>
            </Button>
            <Button variant="outline" size="lg">
              <Wrench className="h-5 w-5" />
              <span>{APPROVED_ARABIC_TERMS.maintenanceIntake}</span>
            </Button>
            <Button variant="destructive" size="lg" onClick={() => setConfirmOpen(true)}>
              <Trash2 className="h-5 w-5" />
              <span>معاينة مربع التأكيد</span>
            </Button>
          </div>

          <Separator />

          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant="success">متوفر بالمخزن</Badge>
            <Badge variant="info">جاري التجميع / الإصلاح</Badge>
            <Badge variant="warning">مسودة / متبقي مبلغ</Badge>
            <Badge variant="danger">رصيد منخفض</Badge>
            <Badge variant="neutral">غير نشط</Badge>
          </div>
        </CardContent>
      </Card>

      {/* 2. Progressive-Disclosure Form Primitives */}
      <Card>
        <CardHeader>
          <CardTitle>نماذج الإدخال المبسّطة (Progressive Disclosure)</CardTitle>
          <CardDescription>
            الحقول الأساسية فقط ظاهرة للمستخدم، والمواصفات المتقدمة داخل قسم قابل للفتح عند الحاجة.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <FormField
              id="ds-search"
              label="بحث سريع داخل القوائم (لوحة المفاتيح)"
              hint="استخدم الأسهم و Enter للاختيار السريع"
            >
              <SearchableCombobox
                id="ds-search"
                options={CATEGORY_PREVIEW_OPTIONS}
                value={selectedCategory}
                onChange={setSelectedCategory}
              />
            </FormField>

            <FormField id="ds-select" label="وحدة القياس" required>
              <Select
                id="ds-select"
                defaultValue="piece"
                options={[
                  { value: 'piece', label: 'قطعة' },
                  { value: 'set', label: 'طقم' },
                  { value: 'meter', label: 'متر' },
                  { value: 'liter', label: 'لتر' },
                  { value: 'carton', label: 'كرتونة' },
                ]}
              />
            </FormField>
          </div>

          <CollapsibleSection
            title="تفاصيل ومواصفات إضافية — اختياري"
            subtitle="الماركة، الموديل، مكان التخزين، حد التنبيه للنواقص، وملاحظات"
          >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField id="ds-location" label="مكان التخزين">
                <Input id="ds-location" placeholder="مثال: المعرض / المخزن / الورشة" />
              </FormField>
              <FormField id="ds-notes" label="ملاحظات">
                <Textarea id="ds-notes" placeholder="أي ملاحظة فنية اختيارية..." />
              </FormField>
            </div>
          </CollapsibleSection>
        </CardContent>
      </Card>

      {/* 3. Data Table */}
      <Card>
        <CardHeader>
          <CardTitle>معاينة الجدول العربي القياسي (DataTable)</CardTitle>
        </CardHeader>
        <CardContent>
          <DataTable
            columns={columns}
            data={DESIGN_SPEC_ROWS}
            rowKey={(row) => row.id}
            onRowClick={(row) =>
              pushToast({
                title: row.name,
                description: row.usageAr,
                variant: 'info',
              })
            }
          />
        </CardContent>
      </Card>

      {/* 4. Print Preview Frames (80mm Thermal & A4) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <Printer className="h-6 w-6 text-primary" />
            <span>إطارات معاينة الطباعة المحلية (80mm حراري و A4)</span>
          </CardTitle>
          <CardDescription>
            معاينة الهيكل فقط (بدون أرقام مبيعات وهمية). تُستخدم نفس الطابعة الحرارية 80mm لإيصالات
            البيع وملصقات أجهزة الصيانة (`OD-06`).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
            <ThermalPreviewFrame title="معاينة إيصال حراري / ملصق صيانة (80mm)">
              <div className="space-y-1.5 text-right">
                <div className="flex justify-between">
                  <span className="font-bold">رقم المستند:</span>
                  <span dir="ltr">INV-XXXXXX</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-bold">التاريخ:</span>
                  <span>يُعرض بتوقيت القاهرة</span>
                </div>
                <Separator className="my-2 border-dashed bg-slate-400" />
                <p className="text-center text-xs text-slate-600">
                  تظهر هنا البنود والأسعار النهائية للعميل فقط — بدون أي عمولات موظفين أو تكاليف
                  شراء داخلية.
                </p>
              </div>
            </ThermalPreviewFrame>

            <A4PreviewFrame
              title="قالب معاينة التقارير (A4)"
              subtitle="يعمل بالكامل بدون إنترنت — PDF وطباعة مباشرة"
            >
              <p className="text-sm leading-relaxed text-slate-700">
                يُستخدم هذا الإطار لمعاينة تقارير المبيعات والمشتريات وكشوف حسابات العملاء والموردين
                والجرد قبل التصدير إلى PDF أو Excel في المرحلة 11.
              </p>
            </A4PreviewFrame>
          </div>
        </CardContent>
      </Card>

      {/* 5. Empty, Loading & Error States */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <EmptyState
          title="لا توجد بيانات بعد"
          description="هذا شكل الحالة الفارغة مع إجراء واحد واضح للمستخدم."
          actionLabel="إضافة عنصر"
          onAction={() => pushToast({ title: 'إجراء الحالة الفارغة', variant: 'info' })}
        />
        <LoadingState label="مثال حالة التحميل..." rows={3} />
        <ErrorState
          title="مثال حالة الخطأ"
          message="رسالة خطأ عربية واضحة وهادئة مع زر لإعادة المحاولة."
          onRetry={() => pushToast({ title: 'جاري إعادة المحاولة', variant: 'warning' })}
        />
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="تأكيد الإجراء"
        description="هذا مثال لمربع التأكيد الذي يظهر قبل حذف المسودات أو تأكيد الفواتير النهائية."
        confirmLabel="نعم، تأكيد"
        variant="destructive"
        onConfirm={() => {
          setConfirmOpen(false);
          pushToast({ title: 'تم تأكيد المثال بنجاح', variant: 'warning' });
        }}
      />
    </div>
  );
}
