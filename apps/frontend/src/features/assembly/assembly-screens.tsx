import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Plus, Printer, Trash2, Wrench, X } from 'lucide-react';
import type { ProductDto } from '@modern-store/shared-types';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { FormField } from '@/components/shared/form-field';
import { ThermalPreviewFrame } from '@/components/shared/print-preview-frames';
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
  const [compProductId, setCompProductId] = React.useState('');
  const [compQty, setCompQty] = React.useState('1');
  const [componentsCart, setComponentsCart] = React.useState<AssemblyCartItem[]>([]);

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

  const products = productsQuery.data ?? [];

  const addComponentToCart = () => {
    const prod = products.find((p) => p.id === compProductId);
    if (!prod) return;
    const qtyToAdd = Math.max(0.001, Number(compQty) || 1);
    setComponentsCart((prev) => {
      const existing = prev.find((c) => c.productId === prod.id);
      if (existing) {
        return prev.map((c) =>
          c.productId === prod.id ? { ...c, actualQty: c.actualQty + qtyToAdd } : c,
        );
      }
      return [...prev, { productId: prod.id, productNameAr: prod.nameAr, actualQty: qtyToAdd }];
    });
    setCompProductId('');
    setCompQty('1');
  };

  const completeMutation = useMutation({
    mutationFn: () => {
      const finished = products.find((p) => p.id === finishedProductId);
      return apiRequest<{ order: AssemblyOrderRow }>('/assembly/orders/complete', {
        method: 'POST',
        token,
        body: JSON.stringify({
          idempotencyKey: `asm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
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
      void queryClient.invalidateQueries({ queryKey: ['assembly-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
      pushToast({
        title: `تم إتمام أمر التجميع ${data.order.code}`,
        description:
          'تم فتح سند التجميع جاهزاً للطباعة. عند بيع الجهاز المجمّع يظهر في مبيعات اليوم (ERP-21).',
        variant: 'success',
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
          {showNewOrder ? (
            <div className="space-y-4 rounded-xl border border-border bg-background p-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <FormField id="asm-fin" label="المنتج النهائي المجمّع" required>
                  <Select
                    id="asm-fin"
                    value={finishedProductId}
                    onChange={(e) => setFinishedProductId(e.target.value)}
                    options={[
                      { value: '', label: 'اختر المنتج النهائي...' },
                      ...products.map((p) => ({
                        value: p.id,
                        label: `${p.nameAr} (${p.internalCode})`,
                      })),
                    ]}
                  />
                </FormField>
                <FormField id="asm-out-qty" label="الكمية المنتجة" required>
                  <Input
                    id="asm-out-qty"
                    type="number"
                    min={1}
                    step="1"
                    value={outputQty}
                    onChange={(e) => setOutputQty(e.target.value)}
                  />
                </FormField>
                <FormField id="asm-labor" label="تكلفة مصنعية التجميع (ج.م)">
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

              <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 md:grid-cols-4">
                <div className="md:col-span-2">
                  <Select
                    aria-label="اختر مكوّناً لإضافته"
                    value={compProductId}
                    onChange={(e) => setCompProductId(e.target.value)}
                    options={[
                      { value: '', label: 'اختر مكوّناً لإضافته لسلة التجميع...' },
                      ...products.map((p) => ({
                        value: p.id,
                        label: `${p.nameAr} (متاح: ${p.availableQty})`,
                      })),
                    ]}
                  />
                </div>
                <Input
                  type="number"
                  min={0.001}
                  step="any"
                  value={compQty}
                  onChange={(e) => setCompQty(e.target.value)}
                  placeholder="الكمية"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!compProductId}
                  onClick={addComponentToCart}
                >
                  <Plus className="h-4 w-4" />
                  <span>إضافة مكوّن</span>
                </Button>
              </div>

              {componentsCart.length > 0 ? (
                <div className="space-y-2 rounded-lg border border-border p-3 text-sm">
                  <div className="font-bold">
                    مكونات التجميع المختارة ({componentsCart.length}):
                  </div>
                  {componentsCart.map((c) => (
                    <div key={c.productId} className="flex items-center justify-between gap-2">
                      <span>{c.productNameAr}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant="neutral">الكمية: {c.actualQty}</Badge>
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
              ) : null}

              <div className="flex justify-end">
                <Button
                  size="lg"
                  disabled={
                    !finishedProductId || componentsCart.length === 0 || completeMutation.isPending
                  }
                  onClick={() => completeMutation.mutate()}
                >
                  {completeMutation.isPending
                    ? 'جارٍ التجميع...'
                    : 'تأكيد إتمام التجميع وإصدار السند'}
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
          <ThermalPreviewFrame title={`سند / فاتورة تجميع — ${selectedOrder.code}`}>
            <div className="space-y-1.5 text-right text-xs">
              <div className="flex justify-between">
                <span className="font-bold">رقم الأمر:</span>
                <span dir="ltr">{selectedOrder.code}</span>
              </div>
              <div className="flex justify-between">
                <span className="font-bold">الكمية المنتجة:</span>
                <span>{selectedOrder.outputQty}</span>
              </div>
              <div className="my-2 border-t border-dashed border-slate-400" />
              <div className="font-bold">المكونات المصروفة:</div>
              {selectedOrder.components.map((c, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>
                    {c.productNameAr} × {c.actualQty}
                  </span>
                  {role === 'OWNER' && c.lineCost !== undefined ? (
                    <span>{formatCurrencyEgp(c.lineCost)}</span>
                  ) : null}
                </div>
              ))}
              {role === 'OWNER' ? (
                <>
                  <div className="my-2 border-t border-dashed border-slate-400" />
                  <div className="flex justify-between">
                    <span>مصنعية التجميع:</span>
                    <span>{formatCurrencyEgp(selectedOrder.laborCostAmount)}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>إجمالي التكلفة:</span>
                    <span>{formatCurrencyEgp(selectedOrder.totalOutputCost)}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>تكلفة الوحدة:</span>
                    <span>{formatCurrencyEgp(selectedOrder.unitOutputCost)}</span>
                  </div>
                </>
              ) : null}
            </div>
          </ThermalPreviewFrame>
          <div className="flex gap-2">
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

interface BomTemplateRow {
  id: string;
  nameAr: string;
  finishedProductNameAr: string;
  version: number;
  isActive: boolean;
  lines: Array<{ componentNameAr: string; standardQty: number }>;
}

export function BomTemplatesScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [showForm, setShowForm] = React.useState(false);
  const [nameAr, setNameAr] = React.useState('');
  const [finishedProductId, setFinishedProductId] = React.useState('');
  const [compProductId, setCompProductId] = React.useState('');
  const [compQty, setCompQty] = React.useState('1');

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

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ messageAr: string }>('/assembly/templates', {
        method: 'POST',
        token,
        body: JSON.stringify({
          nameAr: nameAr.trim(),
          finishedProductId,
          lines: [{ componentProductId: compProductId, standardQty: Number(compQty) || 1 }],
        }),
      }),
    onSuccess: (data) => {
      setShowForm(false);
      setNameAr('');
      setFinishedProductId('');
      setCompProductId('');
      setCompQty('1');
      void queryClient.invalidateQueries({ queryKey: ['bom-templates'] });
      pushToast({ title: data.messageAr, variant: 'success' });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر حفظ القالب', description: err.message, variant: 'danger' });
    },
  });

  const products = productsQuery.data ?? [];
  const columns: DataTableColumn<BomTemplateRow>[] = [
    {
      key: 'name',
      header: 'اسم القالب',
      cell: (r) => <span className="font-bold">{r.nameAr}</span>,
    },
    { key: 'fin', header: 'المنتج النهائي', cell: (r) => r.finishedProductNameAr },
    {
      key: 'ver',
      header: 'الإصدار',
      align: 'center',
      cell: (r) => <Badge variant="info">v{r.version}</Badge>,
    },
    {
      key: 'lines',
      header: 'عدد المكونات',
      align: 'center',
      cell: (r) => <span className="tabular-nums">{r.lines.length}</span>,
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2.5">
            <Layers className="h-6 w-6 text-primary" />
            <span>مكونات التجميع (قوالب BOM)</span>
          </CardTitle>
          <CardDescription>
            قوالب مرقّمة بإصدارات (مثل كمبروسر مودرن 200 لتر). تعديل القالب لا يؤثر أبداً على أوامر
            التجميع السابقة.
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
        {showForm ? (
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-background p-4 md:grid-cols-2">
            <FormField id="bom-name" label="اسم القالب" required>
              <Input
                id="bom-name"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="مثال: قالب كمبروسر مودرن 200 لتر"
              />
            </FormField>
            <FormField id="bom-fin" label="المنتج النهائي" required>
              <Select
                id="bom-fin"
                value={finishedProductId}
                onChange={(e) => setFinishedProductId(e.target.value)}
                options={[
                  { value: '', label: 'اختر المنتج النهائي...' },
                  ...products.map((p) => ({ value: p.id, label: p.nameAr })),
                ]}
              />
            </FormField>
            <FormField id="bom-comp" label="مكوّن قياسي" required>
              <Select
                id="bom-comp"
                value={compProductId}
                onChange={(e) => setCompProductId(e.target.value)}
                options={[
                  { value: '', label: 'اختر المكوّن...' },
                  ...products.map((p) => ({ value: p.id, label: p.nameAr })),
                ]}
              />
            </FormField>
            <FormField id="bom-qty" label="الكمية القياسية" required>
              <Input
                id="bom-qty"
                type="number"
                min={0.001}
                step="any"
                value={compQty}
                onChange={(e) => setCompQty(e.target.value)}
              />
            </FormField>
            <div className="flex justify-end md:col-span-2">
              <Button
                size="lg"
                disabled={
                  nameAr.trim().length < 2 ||
                  !finishedProductId ||
                  !compProductId ||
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
