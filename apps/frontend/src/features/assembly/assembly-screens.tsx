import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Plus, Printer, Trash2, Wrench, X } from 'lucide-react';
import type { ProductDto } from '@modern-store/shared-types';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { FormField } from '@/components/shared/form-field';
import { NumberStepper } from '@/components/shared/number-stepper';
import { StandardThermalReceipt } from '@/components/shared/print-preview-frames';
import { ProductPickerGrid } from '@/components/shared/product-picker-grid';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { apiRequest } from '@/lib/api-client';
import { formatCurrencyEgp } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

interface BomTemplateRow {
  id: string;
  nameAr: string;
  finishedProductId: string;
  finishedProductNameAr: string;
  version: number;
  isActive: boolean;
  lines: Array<{ componentProductId: string; componentNameAr: string; standardQty: number }>;
}

interface AssemblyOrderRow {
  id: string;
  code: string;
  outputQty: number;
  laborCostAmount: number;
  totalOutputCost: number;
  unitOutputCost: number;
  status: string;
  components: Array<{
    productNameAr: string;
    actualQty: number;
    frozenUnitCost?: number;
    lineCost?: number;
  }>;
}

interface AssemblyCartItem {
  productId: string;
  productNameAr: string;
  actualQty: number;
}

export function AssemblyOrdersScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const role = useAuthStore((state) => state.user?.role ?? 'STAFF');
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [showNewOrder, setShowNewOrder] = React.useState(false);
  const [selectedOrder, setSelectedOrder] = React.useState<AssemblyOrderRow | null>(null);
  const [finishedProductId, setFinishedProductId] = React.useState('');
  const [outputQty, setOutputQty] = React.useState('1');
  const [laborCostAmount, setLaborCostAmount] = React.useState('0');
  const [componentsCart, setComponentsCart] = React.useState<AssemblyCartItem[]>([]);
  const [orderIdempotencyKey, setOrderIdempotencyKey] = React.useState(
    () => `asm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  );

  const ordersQuery = useQuery({
    queryKey: ['assembly-orders', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ orders: AssemblyOrderRow[] }>('/assembly/orders', { token });
      return data.orders;
    },
  });

  const productsQuery = useQuery({
    queryKey: ['catalog-products', token],
    enabled: Boolean(token) && showNewOrder,
    queryFn: async () => {
      const data = await apiRequest<{ products: ProductDto[] }>('/catalog/products', { token });
      return data.products.filter((p) => p.productType !== 'SERVICE');
    },
  });

  const templatesQuery = useQuery({
    queryKey: ['bom-templates', token],
    enabled: Boolean(token) && showNewOrder,
    queryFn: async () => {
      const data = await apiRequest<{ templates: BomTemplateRow[] }>('/assembly/templates', {
        token,
      });
      return data.templates;
    },
  });

  const [selectedTemplateId, setSelectedTemplateId] = React.useState('');

  const handleLoadTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = (templatesQuery.data ?? []).find((t) => t.id === templateId);
    if (!tpl) return;
    const multiplier = Math.max(1, Number(outputQty) || 1);
    setFinishedProductId(tpl.finishedProductId);
    setComponentsCart(
      tpl.lines.map((l) => ({
        productId: l.componentProductId,
        productNameAr: l.componentNameAr,
        actualQty: l.standardQty * multiplier,
      })),
    );
    pushToast({
      title: `تم تحميل القالب: ${tpl.nameAr}`,
      description: `تمت تعبئة الجهاز النهائي و(${tpl.lines.length}) مكوّن تلقائياً.`,
      variant: 'info',
      impacts: [
        { area: 'نموذج التجميع', detail: 'راجع الكميات واضغط "تم التجميع" للتنفيذ الفعلي' },
        { area: 'المخزون', detail: 'لم يُخصم أي مخزون بعد — الخصم يتم عند التأكيد فقط' },
      ],
    });
  };

  const products = productsQuery.data ?? [];

  const addComponentDirect = (prod: ProductDto) => {
    setComponentsCart((prev) => {
      const existing = prev.find((c) => c.productId === prod.id);
      if (existing) {
        return prev.map((c) =>
          c.productId === prod.id ? { ...c, actualQty: c.actualQty + 1 } : c,
        );
      }
      return [...prev, { productId: prod.id, productNameAr: prod.nameAr, actualQty: 1 }];
    });
  };

  const completeMutation = useMutation({
    mutationFn: () => {
      const finished = products.find((p) => p.id === finishedProductId);
      return apiRequest<{ order: AssemblyOrderRow }>('/assembly/orders/complete', {
        method: 'POST',
        token,
        body: JSON.stringify({
          idempotencyKey: orderIdempotencyKey,
          finishedProductId,
          finishedProductNameAr: finished?.nameAr ?? 'منتج مجمّع',
          outputQty: Number(outputQty) || 1,
          laborCostAmount: Number(laborCostAmount) || 0,
          components: componentsCart,
        }),
      });
    },
    onSuccess: (data) => {
      setShowNewOrder(false);
      setSelectedOrder(data.order);
      setFinishedProductId('');
      setComponentsCart([]);
      setOutputQty('1');
      setLaborCostAmount('0');
      setOrderIdempotencyKey(`asm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
      void queryClient.invalidateQueries({ queryKey: ['assembly-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
      pushToast({
        title: `تم إتمام أمر التجميع ${data.order.code}`,
        description: 'تم فتح سند التجميع جاهزاً للطباعة.',
        variant: 'success',
        impacts: [
          {
            area: 'مخزون المكونات',
            detail: 'تم خصم كل المكونات المستخدمة في التجميع مرة واحدة',
          },
          {
            area: 'مخزون الأجهزة المجمّعة',
            detail: `تمت إضافة (${data.order.outputQty}) جهاز مجمّع جاهز للبيع`,
          },
          {
            area: 'سند التجميع',
            detail: `تم توليد السند التلقائي برقم ${data.order.code}`,
          },
        ],
      });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر إتمام أمر التجميع', description: err.message, variant: 'danger' });
    },
  });

  const columns: DataTableColumn<AssemblyOrderRow>[] = [
    {
      key: 'code',
      header: 'رقم الأمر',
      cell: (r) => (
        <span className="font-mono font-bold" dir="ltr">
          {r.code}
        </span>
      ),
    },
    {
      key: 'qty',
      header: 'الكمية المنتجة',
      align: 'center',
      cell: (r) => <span className="tabular-nums">{r.outputQty}</span>,
    },
    {
      key: 'comps',
      header: 'المكونات',
      align: 'center',
      cell: (r) => <Badge variant="info">{r.components.length} مكون</Badge>,
    },
    ...(role === 'OWNER'
      ? [
          {
            key: 'cost',
            header: 'تكلفة الوحدة المجمّعة',
            align: 'left' as const,
            cell: (r: AssemblyOrderRow) => formatCurrencyEgp(r.unitOutputCost),
          },
        ]
      : []),
    {
      key: 'status',
      header: 'الحالة',
      align: 'center',
      cell: () => <Badge variant="success">مكتمل</Badge>,
    },
    {
      key: 'print',
      header: 'الفاتورة / السند',
      align: 'center',
      cell: (r) => (
        <Button
          size="sm"
          variant={selectedOrder?.id === r.id ? 'default' : 'outline'}
          onClick={() => setSelectedOrder((prev) => (prev?.id === r.id ? null : r))}
        >
          <Printer className="h-4 w-4" />
          <span>عرض / طباعة</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <Card className={selectedOrder ? 'xl:col-span-2' : 'xl:col-span-3'}>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2.5">
              <Wrench className="h-6 w-6 text-primary" />
              <span>أوامر التجميع (ضواغط ومعدات)</span>
            </CardTitle>
            <CardDescription>
              يمكنك إضافة أكثر من مكوّن لتجميع الجهاز الواحد، ويصدر له سند تجميع جاهز للطباعة مباشرة
              (ERP-21).
            </CardDescription>
          </div>
          {token ? (
            <Button size="lg" onClick={() => setShowNewOrder((p) => !p)}>
              {showNewOrder ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
              <span>{showNewOrder ? 'إلغاء' : 'أمر تجميع جديد'}</span>
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Plain-Arabic Explanation of What Assembly Does */}
          <div className="space-y-1.5 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
            <p className="font-bold text-primary">يعني إيه &quot;تجميع جهاز&quot;؟ (مثال بسيط)</p>
            <p className="text-foreground/90">
              مثلاً لو هتجمع <strong>كمبروسر هواء</strong> في الورشة من قطع عندك:{' '}
              <strong>رأس كمبروسر + موتور + خزان</strong>.
            </p>
            <p className="text-foreground/90">
              السيستم بيعمل حاجتين مرة واحدة: <strong>يخصم القطع دي من المخزن</strong>، و
              <strong>يزوّد لك كمبروسر جاهز للبيع</strong>. ولما تبيعه بعد كده، بيتخصم الكمبروسر
              الجاهز بس (عمر القطع ما تتخصم مرتين).
            </p>
          </div>

          {showNewOrder ? (
            <div className="space-y-5 rounded-xl border-2 border-primary/30 bg-background p-4">
              {/* Step 1: Finished Device (or load saved BOM template) */}
              <div className="space-y-3">
                <p className="flex items-center gap-2 text-base font-bold text-primary">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-white">
                    1
                  </span>
                  <span>اختار الجهاز النهائي اللي بتجمّعه (أو حمّل قالب جاهز)</span>
                </p>
                {(templatesQuery.data ?? []).length > 0 ? (
                  <FormField
                    id="asm-tpl"
                    label="تحميل سريع من قالب تجميع محفوظ (اختياري)"
                    hint="يملى الجهاز النهائي وكل مكوناته تلقائياً بضغطة واحدة"
                  >
                    <Select
                      id="asm-tpl"
                      value={selectedTemplateId}
                      onChange={(e) => handleLoadTemplate(e.target.value)}
                      options={[
                        { value: '', label: 'اختر قالباً محفوظاً لتعبئة المكونات تلقائياً...' },
                        ...(templatesQuery.data ?? []).map((t) => ({
                          value: t.id,
                          label: `${t.nameAr} (v${t.version}) — ${t.lines.length} مكونات`,
                        })),
                      ]}
                    />
                  </FormField>
                ) : null}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <FormField id="asm-fin" label="الجهاز النهائي (هيضاف للمخزن)" required>
                    <Select
                      id="asm-fin"
                      value={finishedProductId}
                      onChange={(e) => setFinishedProductId(e.target.value)}
                      options={[
                        { value: '', label: 'اختر الجهاز النهائي...' },
                        ...products.map((p) => ({
                          value: p.id,
                          label: `${p.nameAr} (${p.internalCode})`,
                        })),
                      ]}
                    />
                  </FormField>
                  <FormField id="asm-out-qty" label="عدد الأجهزة اللي هتتجمّع" required>
                    <NumberStepper
                      id="asm-out-qty"
                      ariaLabel="عدد الأجهزة المنتجة"
                      min={1}
                      value={Number(outputQty || 1)}
                      onChange={(next) => setOutputQty(String(next))}
                      className="w-full justify-between"
                    />
                  </FormField>
                  <FormField
                    id="asm-labor"
                    label="مصنعية التجميع (اختياري — ج.م)"
                    hint="تضاف على تكلفة الجهاز"
                  >
                    <Input
                      id="asm-labor"
                      type="number"
                      min={0}
                      step="0.01"
                      value={laborCostAmount}
                      onChange={(e) => setLaborCostAmount(e.target.value)}
                    />
                  </FormField>
                </div>
              </div>

              {/* Step 2: Searchable Product Picker Grid for Components */}
              <div className="space-y-3 border-t border-border pt-4">
                <p className="flex items-center gap-2 text-base font-bold text-primary">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-white">
                    2
                  </span>
                  <span>ابحث واضغط على القطع اللي ركبتها (هتتخصم من المخزن)</span>
                </p>

                <ProductPickerGrid
                  products={products}
                  selectedCounts={Object.fromEntries(
                    componentsCart.map((c) => [c.productId, c.actualQty]),
                  )}
                  onSelect={addComponentDirect}
                  searchPlaceholder="ابحث باسم القطعة أو الكود لإضافتها لأمر التجميع..."
                />

                {componentsCart.length > 0 ? (
                  <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-sm">
                    <div className="font-bold">
                      المكونات اللي هتتخصم من المخزن ({componentsCart.length}):
                    </div>
                    {componentsCart.map((c) => (
                      <div
                        key={c.productId}
                        className="flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="font-semibold">{c.productNameAr}</span>
                        <div className="flex items-center gap-2">
                          <NumberStepper
                            size="sm"
                            ariaLabel={`كمية ${c.productNameAr}`}
                            min={1}
                            value={c.actualQty}
                            onChange={(nextQty) =>
                              setComponentsCart((prev) =>
                                prev.map((item) =>
                                  item.productId === c.productId
                                    ? { ...item, actualQty: nextQty }
                                    : item,
                                ),
                              )
                            }
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setComponentsCart((prev) =>
                                prev.filter((item) => item.productId !== c.productId),
                              )
                            }
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    لم يتم إضافة مكونات بعد — اضغط على قطعة من الشبكة أعلاه.
                  </p>
                )}
              </div>

              {/* Step 3: Confirm */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <p className="flex items-center gap-2 text-sm font-bold text-foreground">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs text-white">
                    3
                  </span>
                  <span>اضغط للتنفيذ: خصم المكونات وإضافة ({outputQty || 1}) جهاز جاهز للمخزن</span>
                </p>
                <Button
                  size="lg"
                  disabled={
                    !finishedProductId || componentsCart.length === 0 || completeMutation.isPending
                  }
                  onClick={() => completeMutation.mutate()}
                >
                  {completeMutation.isPending
                    ? 'جارٍ التجميع...'
                    : 'تم التجميع — إضافة الجهاز وإصدار السند'}
                </Button>
              </div>
            </div>
          ) : null}

          {!token ? (
            <EmptyState
              icon={Wrench}
              title="سجّل الدخول لعرض أوامر التجميع"
              description="تظهر هنا أوامر تجميع الضواغط والمعدات المنفذة بالورشة."
            />
          ) : ordersQuery.isLoading ? (
            <LoadingState label="جارٍ تحميل أوامر التجميع..." />
          ) : ordersQuery.isError ? (
            <ErrorState
              title="تعذر تحميل أوامر التجميع"
              message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
              onRetry={() => void ordersQuery.refetch()}
            />
          ) : ordersQuery.data && ordersQuery.data.length > 0 ? (
            <DataTable columns={columns} data={ordersQuery.data} rowKey={(r) => r.id} />
          ) : (
            <EmptyState
              icon={Wrench}
              title="لا توجد أوامر تجميع مسجلة بعد"
              description="اضغط على أمر تجميع جديد لخصم المكونات وإضافة الجهاز المجمّع للمخزون."
            />
          )}
        </CardContent>
      </Card>

      {selectedOrder ? (
        <div className="space-y-4">
          <StandardThermalReceipt
            previewTitle={`سند / فاتورة تجميع — ${selectedOrder.code}`}
            docTitle="سند تجميع جهاز"
            docCode={selectedOrder.code}
            deviceSummary={`الكمية المنتجة: ${selectedOrder.outputQty}`}
            items={[
              ...selectedOrder.components.map((c) => ({
                name: c.productNameAr,
                qty: c.actualQty,
                unitPrice:
                  role === 'OWNER' && c.lineCost !== undefined && c.actualQty > 0
                    ? c.lineCost / c.actualQty
                    : 0,
                lineTotal: role === 'OWNER' && c.lineCost !== undefined ? c.lineCost : 0,
              })),
              ...(role === 'OWNER' && selectedOrder.laborCostAmount > 0
                ? [
                    {
                      name: 'مصنعية التجميع',
                      qty: 1,
                      unitPrice: selectedOrder.laborCostAmount,
                      lineTotal: selectedOrder.laborCostAmount,
                    },
                  ]
                : []),
            ]}
            totalAmount={role === 'OWNER' ? selectedOrder.totalOutputCost : 0}
            footerNote="تم صرف المكونات مرة واحدة وإضافة الجهاز المجمّع للمخزن جاهزاً للبيع."
          />
          <div className="flex gap-2 print:hidden">
            <Button size="lg" className="flex-1" onClick={() => window.print()}>
              <Printer className="h-5 w-5" />
              <span>طباعة السند</span>
            </Button>
            <Button size="lg" variant="outline" onClick={() => setSelectedOrder(null)}>
              إغلاق
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function BomTemplatesScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [showForm, setShowForm] = React.useState(false);
  const [nameAr, setNameAr] = React.useState('');
  const [finishedProductId, setFinishedProductId] = React.useState('');
  const [templateLines, setTemplateLines] = React.useState<
    Array<{ componentProductId: string; componentNameAr: string; standardQty: number }>
  >([]);

  const templatesQuery = useQuery({
    queryKey: ['bom-templates', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ templates: BomTemplateRow[] }>('/assembly/templates', {
        token,
      });
      return data.templates;
    },
  });

  const productsQuery = useQuery({
    queryKey: ['catalog-products', token],
    enabled: Boolean(token) && showForm,
    queryFn: async () => {
      const data = await apiRequest<{ products: ProductDto[] }>('/catalog/products', { token });
      return data.products.filter((p) => p.productType !== 'SERVICE');
    },
  });

  const products = productsQuery.data ?? [];

  const addTemplateLineDirect = (prod: ProductDto) => {
    setTemplateLines((prev) => {
      const existing = prev.find((l) => l.componentProductId === prod.id);
      if (existing) {
        return prev.map((l) =>
          l.componentProductId === prod.id ? { ...l, standardQty: l.standardQty + 1 } : l,
        );
      }
      return [
        ...prev,
        { componentProductId: prod.id, componentNameAr: prod.nameAr, standardQty: 1 },
      ];
    });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ messageAr: string }>('/assembly/templates', {
        method: 'POST',
        token,
        body: JSON.stringify({
          nameAr: nameAr.trim(),
          finishedProductId,
          lines: templateLines.map((l) => ({
            componentProductId: l.componentProductId,
            standardQty: l.standardQty,
          })),
        }),
      }),
    onSuccess: (data) => {
      const savedName = nameAr.trim();
      setShowForm(false);
      setNameAr('');
      setFinishedProductId('');
      setTemplateLines([]);
      void queryClient.invalidateQueries({ queryKey: ['bom-templates'] });
      pushToast({
        title: data.messageAr,
        variant: 'success',
        impacts: [
          {
            area: 'قوالب التجميع',
            detail: `تم حفظ قالب "${savedName}" ومتاح الآن للتحميل في أوامر التجميع`,
          },
          { area: 'المخزون', detail: 'لم يُخصم أي مخزون (القالب مجرد وصفة محفوظة)' },
        ],
      });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر حفظ القالب', description: err.message, variant: 'danger' });
    },
  });

  const columns: DataTableColumn<BomTemplateRow>[] = [
    {
      key: 'name',
      header: 'اسم القالب',
      cell: (r) => <span className="font-bold">{r.nameAr}</span>,
    },
    { key: 'fin', header: 'الجهاز النهائي', cell: (r) => r.finishedProductNameAr },
    {
      key: 'ver',
      header: 'الإصدار',
      align: 'center',
      cell: (r) => <Badge variant="info">v{r.version}</Badge>,
    },
    {
      key: 'lines',
      header: 'المكونات القياسية',
      cell: (r) => (
        <div className="text-xs text-muted-foreground">
          {r.lines.map((l) => `${l.standardQty} × ${l.componentNameAr}`).join(' • ')}
        </div>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2.5">
            <Layers className="h-6 w-6 text-primary" />
            <span>قوالب التجميع (مكونات الأجهزة — BOM)</span>
          </CardTitle>
          <CardDescription>
            &quot;دفتر وصفات&quot; محفوظ لكل جهاز بتجمّعه كتير — توفّر وقتك في صفحة أوامر التجميع.
          </CardDescription>
        </div>
        {token ? (
          <Button size="lg" onClick={() => setShowForm((p) => !p)}>
            {showForm ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
            <span>{showForm ? 'إلغاء' : 'قالب تجميع جديد'}</span>
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Plain-Arabic Explanation Banner */}
        <div className="space-y-1.5 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
          <p className="font-bold text-primary">يعني إيه &quot;قالب التجميع&quot;؟</p>
          <p className="text-foreground/90">
            بدل ما كل مرة تجمّع فيها نفس الكمبروسر تختار قطعه واحدة واحدة، بتحفظ{' '}
            <strong>الوصفة هنا مرة واحدة</strong> (مثال: كمبروسر مودرن 200 لتر = رأس + موتور + خزان
            + 2 سير).
          </p>
          <p className="text-foreground/90">
            • <strong>حفظ القالب لا يخصم أي مخزون</strong>.
            <br />• بعدين لما تروح لصفحة <strong>أوامر التجميع</strong> هتلاقي قائمة &quot;تحميل
            سريع من قالب محفوظ&quot; تملى لك كل القطع بضغطة واحدة!
          </p>
        </div>

        {showForm ? (
          <div className="space-y-4 rounded-xl border-2 border-primary/30 bg-background p-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <FormField id="bom-name" label="اسم القالب" required>
                <Input
                  id="bom-name"
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  placeholder="مثال: وصفة كمبروسر مودرن 200 لتر"
                />
              </FormField>
              <FormField id="bom-fin" label="الجهاز النهائي" required>
                <Select
                  id="bom-fin"
                  value={finishedProductId}
                  onChange={(e) => setFinishedProductId(e.target.value)}
                  options={[
                    { value: '', label: 'اختر الجهاز النهائي...' },
                    ...products.map((p) => ({ value: p.id, label: p.nameAr })),
                  ]}
                />
              </FormField>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-sm font-bold text-primary">
                ابحث واضغط على القطع اللي بتدخل في تركيب الجهاز:
              </p>
              <ProductPickerGrid
                products={products}
                selectedCounts={Object.fromEntries(
                  templateLines.map((l) => [l.componentProductId, l.standardQty]),
                )}
                onSelect={addTemplateLineDirect}
                searchPlaceholder="ابحث باسم القطعة أو الكود لإضافتها للقالب..."
              />
            </div>

            {templateLines.length > 0 ? (
              <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-sm">
                <div className="font-bold">
                  المكونات المحفوظة في القالب ({templateLines.length}):
                </div>
                {templateLines.map((l) => (
                  <div
                    key={l.componentProductId}
                    className="flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="font-semibold">{l.componentNameAr}</span>
                    <div className="flex items-center gap-2">
                      <NumberStepper
                        size="sm"
                        ariaLabel={`عدد ${l.componentNameAr} في القالب`}
                        min={1}
                        value={l.standardQty}
                        onChange={(nextQty) =>
                          setTemplateLines((prev) =>
                            prev.map((item) =>
                              item.componentProductId === l.componentProductId
                                ? { ...item, standardQty: nextQty }
                                : item,
                            ),
                          )
                        }
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setTemplateLines((prev) =>
                            prev.filter((item) => item.componentProductId !== l.componentProductId),
                          )
                        }
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">أضف مكوّناً واحداً أو أكثر لحفظ القالب.</p>
            )}

            <div className="flex justify-end">
              <Button
                size="lg"
                disabled={
                  nameAr.trim().length < 2 ||
                  !finishedProductId ||
                  templateLines.length === 0 ||
                  createMutation.isPending
                }
                onClick={() => createMutation.mutate()}
              >
                {createMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ القالب'}
              </Button>
            </div>
          </div>
        ) : null}

        {!token ? (
          <EmptyState
            icon={Layers}
            title="سجّل الدخول بحساب صاحب المحل"
            description="إدارة قوالب التجميع متاحة لـ OWNER فقط."
          />
        ) : templatesQuery.isLoading ? (
          <LoadingState label="جارٍ تحميل قوالب التجميع..." />
        ) : templatesQuery.isError ? (
          <ErrorState
            title="تعذر تحميل القوالب"
            message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
            onRetry={() => void templatesQuery.refetch()}
          />
        ) : templatesQuery.data && templatesQuery.data.length > 0 ? (
          <DataTable columns={columns} data={templatesQuery.data} rowKey={(r) => r.id} />
        ) : (
          <EmptyState
            icon={Layers}
            title="لا توجد قوالب تجميع معرّفة بعد"
            description="اضغط على قالب تجميع جديد لتسريع أوامر التجميع المتكررة."
          />
        )}
      </CardContent>
    </Card>
  );
}
