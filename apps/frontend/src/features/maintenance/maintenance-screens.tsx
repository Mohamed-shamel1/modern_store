import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer, Tag, Wrench } from 'lucide-react';
import type { ProductDto } from '@modern-store/shared-types';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { FormField } from '@/components/shared/form-field';
import {
  DeviceStickerLabel,
  StandardThermalReceipt,
  ThermalPreviewFrame,
} from '@/components/shared/print-preview-frames';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { apiRequest } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

interface MaintenanceOrderRow {
  id: string;
  code: string;
  customerName: string;
  deviceTypeAr: string;
  deviceBrandModel: string | null;
  reportedDefectAr: string;
  status: string;
  intakeDateIso: string;
  usedParts?: Array<{
    id: string;
    nameAr: string;
    usedQty: number;
    chargedUnitPrice: number;
    lineTotal: number;
  }>;
  serviceLines?: Array<{ descriptionAr: string; laborCharge: number }>;
  invoiceCode: string | null;
  invoiceTotal: number | null;
}

const MAINTENANCE_STATUS_OPTIONS = [
  { value: 'RECEIVED', label: 'تم الاستلام' },
  { value: 'INSPECTING', label: 'تحت الفحص' },
  { value: 'IN_REPAIR', label: 'جاري الإصلاح' },
  { value: 'AWAITING_PARTS', label: 'بانتظار قطع غيار' },
  { value: 'COMPLETED', label: 'تم التصليح / جاهز للتسليم' },
  { value: 'DELIVERED', label: 'تم التسليم للعميل' },
  { value: 'CANCELLED', label: 'ملغي / بدون إصلاح' },
];

export function MaintenanceQueueScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();
  const [selectedOrderId, setSelectedOrderId] = React.useState<string | null>(null);
  const [showOrderSticker, setShowOrderSticker] = React.useState(false);
  const [partProductId, setPartProductId] = React.useState('');
  const [partQty, setPartQty] = React.useState('1');
  const [partPrice, setPartPrice] = React.useState('');
  const [laborDesc, setLaborDesc] = React.useState('مصنعية صيانة');
  const [laborCharge, setLaborCharge] = React.useState('');

  const ordersQuery = useQuery({
    queryKey: ['maintenance-orders', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ orders: MaintenanceOrderRow[] }>('/maintenance/orders', {
        token,
      });
      return data.orders;
    },
  });

  const productsQuery = useQuery({
    queryKey: ['catalog-products', token],
    enabled: Boolean(token) && Boolean(selectedOrderId),
    queryFn: async () => {
      const data = await apiRequest<{ products: ProductDto[] }>('/catalog/products', { token });
      return data.products.filter((p) => p.productType !== 'SERVICE');
    },
  });

  const issuePartMutation = useMutation({
    mutationFn: () => {
      const prod = (productsQuery.data ?? []).find((p) => p.id === partProductId);
      return apiRequest(`/maintenance/orders/${selectedOrderId}/issue-part`, {
        method: 'POST',
        token,
        body: JSON.stringify({
          idempotencyKey: `mp-${selectedOrderId}-${Date.now()}`,
          productId: partProductId,
          nameAr: prod?.nameAr ?? 'قطعة غيار',
          qty: Number(partQty) || 1,
          chargedUnitPrice: partPrice !== '' ? Number(partPrice) : (prod?.retailPrice ?? 0),
        }),
      });
    },
    onSuccess: () => {
      setPartProductId('');
      setPartQty('1');
      setPartPrice('');
      void queryClient.invalidateQueries({ queryKey: ['maintenance-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      pushToast({
        title: 'تم صرف قطعة الغيار من المخزون بنجاح',
        description: 'لن تُخصم مرة أخرى عند إصدار فاتورة الصيانة (ERP-29).',
        variant: 'success',
        impacts: [
          {
            area: 'المخزون',
            detail: 'تم خصم الكمية المصروفة من الورشة/المخزن وتسجيل حركة صيانة',
          },
          { area: 'تكلفة الصيانة', detail: 'أضيفت القطعة إلى حساب طلب الصيانة تلقائياً' },
        ],
      });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر صرف قطعة الغيار', description: err.message, variant: 'danger' });
    },
  });

  const invoiceMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ invoice: { invoiceCode: string; totalPayable: number } }>(
        `/maintenance/orders/${selectedOrderId}/generate-invoice`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            laborCharge: Number(laborCharge) || 0,
            laborDescriptionAr: laborDesc.trim() || 'مصنعية صيانة',
          }),
        },
      ),
    onSuccess: (data) => {
      setLaborCharge('');
      void queryClient.invalidateQueries({ queryKey: ['maintenance-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['daily-sales-summary'] });
      pushToast({
        title: `تم إصدار فاتورة الصيانة ${data.invoice.invoiceCode}`,
        description: `الإجمالي: ${data.invoice.totalPayable} ج.م (بدون خصم مخزون إضافي).`,
        variant: 'success',
        impacts: [
          { area: 'مبيعات اليوم والفواتير', detail: `أضيفت الفاتورة ${data.invoice.invoiceCode}` },
          { area: 'المخزون', detail: 'صفر خصم إضافي (القطع خُصمت فعلاً وقت الاستخدام)' },
        ],
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر إصدار فاتورة الصيانة',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  const selectedOrder = (ordersQuery.data ?? []).find((o) => o.id === selectedOrderId) ?? null;

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest<{ order: MaintenanceOrderRow; messageAr: string }>(
        `/maintenance/orders/${id}/status`,
        {
          method: 'PATCH',
          token,
          body: JSON.stringify({ status }),
        },
      ),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['maintenance-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['daily-sales-summary'] });
      if (
        (data.order.status === 'COMPLETED' || data.order.status === 'DELIVERED') &&
        !data.order.invoiceCode
      ) {
        setSelectedOrderId(data.order.id);
        pushToast({
          title: `${data.messageAr} (${data.order.code})`,
          description: 'اضغط "إصدار فاتورة الصيانة" لإضافتها إلى مبيعات اليوم وطباعتها للعميل.',
          variant: 'info',
        });
        return;
      }
      pushToast({
        title: `${data.messageAr} (${data.order.code})`,
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر تحديث حالة الصيانة',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  const columns: DataTableColumn<MaintenanceOrderRow>[] = [
    {
      key: 'code',
      header: 'رقم الصيانة',
      cell: (r) => (
        <span className="font-mono text-sm font-bold" dir="ltr">
          {r.code}
        </span>
      ),
    },
    {
      key: 'customer',
      header: 'العميل',
      cell: (r) => <span className="font-bold">{r.customerName}</span>,
    },
    {
      key: 'device',
      header: 'الجهاز',
      cell: (r) =>
        r.deviceBrandModel ? `${r.deviceTypeAr} (${r.deviceBrandModel})` : r.deviceTypeAr,
    },
    {
      key: 'status',
      header: 'الحالة (قابلة للتحديث)',
      align: 'center',
      cell: (r) => (
        <Select
          aria-label={`تحديث حالة ${r.code}`}
          value={r.status}
          disabled={statusMutation.isPending}
          onChange={(e) => statusMutation.mutate({ id: r.id, status: e.target.value })}
          options={MAINTENANCE_STATUS_OPTIONS}
        />
      ),
    },
    {
      key: 'inv',
      header: 'الفاتورة',
      align: 'center',
      cell: (r) =>
        r.invoiceCode ? (
          <Badge variant="success">{r.invoiceCode}</Badge>
        ) : (
          <span className="text-xs text-muted-foreground">لم تصدر بعد</span>
        ),
    },
    {
      key: 'manage',
      header: 'قطع الغيار / المصنعية',
      align: 'center',
      cell: (r) => (
        <Button
          size="sm"
          variant={selectedOrderId === r.id ? 'default' : 'outline'}
          onClick={() => {
            setSelectedOrderId((prev) => (prev === r.id ? null : r.id));
            setShowOrderSticker(false);
          }}
        >
          إدارة الطلب
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <Wrench className="h-6 w-6 text-primary" />
            <span>طلبات الصيانة بالورشة</span>
          </CardTitle>
          <CardDescription>
            أجهزة العملاء ليست مخزوناً للبيع. تُخصم قطع الغيار عند استخدامها الفعلي فقط ولا تُخصم مرة
            أخرى عند إصدار الفاتورة (ERP-29).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!token ? (
            <EmptyState
              icon={Wrench}
              title="سجّل الدخول لعرض طلبات الصيانة"
              description="تظهر هنا جميع أجهزة العملاء المفتوحة بالورشة."
            />
          ) : ordersQuery.isLoading ? (
            <LoadingState label="جارٍ تحميل طلبات الصيانة..." />
          ) : ordersQuery.isError ? (
            <ErrorState
              title="تعذر تحميل طلبات الصيانة"
              message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
              onRetry={() => void ordersQuery.refetch()}
            />
          ) : ordersQuery.data && ordersQuery.data.length > 0 ? (
            <DataTable columns={columns} data={ordersQuery.data} rowKey={(r) => r.id} />
          ) : (
            <EmptyState
              icon={Wrench}
              title="لا توجد طلبات صيانة مفتوحة حالياً"
              description="استخدم تبويب استلام جهاز للصيانة لإصدار إيصال العميل وملصق تعريف الجهاز (MNT-)."
            />
          )}
        </CardContent>
      </Card>

      {selectedOrder ? (
        <Card>
          <CardHeader>
            <CardTitle>
              إدارة قطع الغيار والمصنعية — {selectedOrder.code} ({selectedOrder.customerName})
            </CardTitle>
            <CardDescription>
              اختر أي قطعة غيار مستخدمة فعلياً لصرفها من المخزون وإضافتها للفاتورة، ثم حدد مصنعية
              الفني وأصدر الفاتورة (بدون خصم مزدوج ERP-29).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-background p-4 md:grid-cols-4">
              <FormField id="mp-prod" label="قطعة غيار من المخزون">
                <Select
                  id="mp-prod"
                  value={partProductId}
                  onChange={(e) => {
                    setPartProductId(e.target.value);
                    const found = (productsQuery.data ?? []).find((p) => p.id === e.target.value);
                    if (found) setPartPrice(String(found.retailPrice));
                  }}
                  options={[
                    { value: '', label: 'اختر قطعة غيار...' },
                    ...(productsQuery.data ?? []).map((p) => ({
                      value: p.id,
                      label: `${p.nameAr} (متاح: ${p.availableQty})`,
                    })),
                  ]}
                />
              </FormField>
              <FormField id="mp-qty" label="الكمية المستخدمة">
                <Input
                  id="mp-qty"
                  type="number"
                  min={0.001}
                  step="any"
                  value={partQty}
                  onChange={(e) => setPartQty(e.target.value)}
                />
              </FormField>
              <FormField id="mp-price" label="سعر البيع للعميل (ج.م)">
                <Input
                  id="mp-price"
                  type="number"
                  min={0}
                  step="0.01"
                  value={partPrice}
                  onChange={(e) => setPartPrice(e.target.value)}
                />
              </FormField>
              <div className="flex items-end">
                <Button
                  size="lg"
                  variant="outline"
                  className="w-full"
                  disabled={!partProductId || issuePartMutation.isPending}
                  onClick={() => issuePartMutation.mutate()}
                >
                  {issuePartMutation.isPending ? 'جارٍ الصرف...' : 'صرف قطعة غيار'}
                </Button>
              </div>
            </div>

            {(selectedOrder.usedParts ?? []).length > 0 ? (
              <div className="space-y-1.5 rounded-lg border border-border p-3 text-sm">
                <div className="font-bold">القطع المصروفة فعلياً:</div>
                {(selectedOrder.usedParts ?? []).map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span>
                      {p.nameAr} × {p.usedQty}
                    </span>
                    <span className="font-semibold tabular-nums">{p.lineTotal} ج.م</span>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-background p-4 md:grid-cols-3">
              <FormField id="mnt-labor-desc" label="وصف المصنعية">
                <Input
                  id="mnt-labor-desc"
                  value={laborDesc}
                  onChange={(e) => setLaborDesc(e.target.value)}
                />
              </FormField>
              <FormField id="mnt-labor-amt" label="قيمة المصنعية للفني (ج.م)">
                <Input
                  id="mnt-labor-amt"
                  type="number"
                  min={0}
                  step="0.01"
                  value={laborCharge}
                  onChange={(e) => setLaborCharge(e.target.value)}
                  placeholder="0.00"
                />
              </FormField>
              <div className="flex items-end">
                <Button
                  size="lg"
                  className="w-full"
                  disabled={invoiceMutation.isPending}
                  onClick={() => invoiceMutation.mutate()}
                >
                  {selectedOrder.invoiceCode
                    ? `عرض الفاتورة (${selectedOrder.invoiceCode})`
                    : invoiceMutation.isPending
                      ? 'جارٍ الإصدار...'
                      : 'إصدار فاتورة الصيانة'}
                </Button>
              </div>
            </div>

            <div className="flex flex-col items-center gap-3 rounded-xl border border-border bg-background p-4">
              {selectedOrder.invoiceCode ? (
                <div className="flex flex-wrap justify-center gap-2 print:hidden">
                  <Button
                    type="button"
                    size="sm"
                    variant={!showOrderSticker ? 'default' : 'outline'}
                    onClick={() => setShowOrderSticker(false)}
                  >
                    <Printer className="h-4 w-4" />
                    <span>فاتورة الصيانة ({selectedOrder.invoiceCode})</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={showOrderSticker ? 'default' : 'outline'}
                    onClick={() => setShowOrderSticker(true)}
                  >
                    <Tag className="h-4 w-4" />
                    <span>ملصق الجهاز ({selectedOrder.code})</span>
                  </Button>
                </div>
              ) : null}

              {showOrderSticker || !selectedOrder.invoiceCode ? (
                <>
                  <DeviceStickerLabel
                    title={`ملصق تعريف الجهاز — ${selectedOrder.code} (بدون تليفون)`}
                    productName={selectedOrder.deviceTypeAr}
                    productCode={selectedOrder.code}
                    invoiceCode={selectedOrder.invoiceCode ?? undefined}
                  />
                  <Button size="lg" className="print:hidden" onClick={() => window.print()}>
                    <Printer className="h-5 w-5" />
                    <span>طباعة ملصق الصيانة ({selectedOrder.code})</span>
                  </Button>
                </>
              ) : (
                <>
                  <StandardThermalReceipt
                    previewTitle={`فاتورة صيانة قياسية — ${selectedOrder.invoiceCode}`}
                    docTitle="فاتورة صيانة"
                    docCode={selectedOrder.invoiceCode!}
                    secondaryCodeLabel="رقم الصيانة"
                    secondaryCode={selectedOrder.code}
                    customerName={selectedOrder.customerName}
                    deviceSummary={selectedOrder.deviceTypeAr}
                    items={[
                      ...(selectedOrder.usedParts ?? []).map((p) => ({
                        name: p.nameAr,
                        qty: p.usedQty,
                        unitPrice: p.usedQty > 0 ? p.lineTotal / p.usedQty : p.lineTotal,
                        lineTotal: p.lineTotal,
                      })),
                      ...(selectedOrder.serviceLines ?? []).map((s) => ({
                        name: s.descriptionAr,
                        qty: 1,
                        unitPrice: s.laborCharge,
                        lineTotal: s.laborCharge,
                      })),
                    ]}
                    totalAmount={selectedOrder.invoiceTotal ?? 0}
                    footerNote="تمت الصيانة وتسليم الجهاز — يرجى الاحتفاظ بالفاتورة للضمان."
                  />
                  <Button size="lg" className="print:hidden" onClick={() => window.print()}>
                    <Printer className="h-5 w-5" />
                    <span>طباعة فاتورة الصيانة (80mm)</span>
                  </Button>
                </>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export function MaintenanceIntakeScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [customerName, setCustomerName] = React.useState('');
  const [customerPhone, setCustomerPhone] = React.useState('');
  const [deviceType, setDeviceType] = React.useState('');
  const [linkedInvoiceCode, setLinkedInvoiceCode] = React.useState('');
  const [defect, setDefect] = React.useState('');
  const [createdCode, setCreatedCode] = React.useState<string | null>(null);

  const intakeMutation = useMutation({
    mutationFn: async () =>
      apiRequest<{ order: MaintenanceOrderRow }>('/maintenance/orders', {
        method: 'POST',
        token,
        body: JSON.stringify({
          customerName,
          customerPhone,
          deviceTypeAr: deviceType,
          reportedDefectAr: linkedInvoiceCode.trim()
            ? `[فاتورة/ملصق مرتبط: ${linkedInvoiceCode.trim()}] ${defect}`
            : defect,
        }),
      }),
    onSuccess: (data) => {
      setCreatedCode(data.order.code);
      void queryClient.invalidateQueries({ queryKey: ['maintenance-orders'] });
      pushToast({
        title: `تم تسجيل طلب الصيانة ${data.order.code}`,
        description: 'ملصق تعريف الجهاز جاهز بدون رقم تليفون العميل لحماية الخصوصية.',
        variant: 'success',
        impacts: [
          { area: 'طلبات الصيانة', detail: `تم توليد رقم تلقائي ${data.order.code}` },
          { area: 'المخزون', detail: 'لم يُخصم أي مخزون عند الاستلام' },
          ...(linkedInvoiceCode.trim()
            ? [{ area: 'ربط الضمان', detail: `مرتبط بملصق/فاتورة ${linkedInvoiceCode.trim()}` }]
            : []),
        ],
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر حفظ طلب الصيانة',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <Wrench className="h-6 w-6 text-primary" />
            <span>استلام جهاز للصيانة</span>
          </CardTitle>
          <CardDescription>
            رقم تليفون العميل إجباري في الصيانة (OD-02)، ولا يُطبع على ملصق الجهاز المعلّق لحماية
            الخصوصية (FR-MNT-02).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormField id="mnt-cust" label="اسم العميل" required>
              <Input
                id="mnt-cust"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="اسم العميل..."
              />
            </FormField>
            <FormField id="mnt-phone" label="رقم التليفون" required>
              <Input
                id="mnt-phone"
                dir="ltr"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
              />
            </FormField>
            <FormField id="mnt-device" label="نوع وموديل الجهاز" required>
              <Input
                id="mnt-device"
                value={deviceType}
                onChange={(e) => setDeviceType(e.target.value)}
                placeholder="مثال: كمبروسر هواء ALFA 50L"
              />
            </FormField>
            <FormField
              id="mnt-sticker"
              label="رقم فاتورة البيع / ملصق الجهاز (اختياري)"
              hint="إذا كان الجهاز عليه ملصق مودرن أستور اكتبه هنا لربط الضمان"
            >
              <Input
                id="mnt-sticker"
                dir="ltr"
                value={linkedInvoiceCode}
                onChange={(e) => setLinkedInvoiceCode(e.target.value)}
                placeholder="INV-000001"
              />
            </FormField>
          </div>
          <FormField id="mnt-defect" label="وصف العطل والملحقات المستلمة" required>
            <Textarea
              id="mnt-defect"
              value={defect}
              onChange={(e) => setDefect(e.target.value)}
              placeholder="مثال: تسريب هواء من الرأس + وصل مع الجهاز خرطوم فقط"
            />
          </FormField>
          <div className="flex justify-end">
            <Button
              size="xl"
              disabled={!token || intakeMutation.isPending}
              onClick={() => intakeMutation.mutate()}
            >
              <Tag className="h-5 w-5" />
              <span>
                {intakeMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ وطباعة إيصال الاستلام والملصق'}
              </span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-col items-center gap-3">
        <ThermalPreviewFrame title="معاينة ملصق تعريف الجهاز (80mm — بدون تليفون)">
          <div className="space-y-1.5 text-right">
            <div className="flex justify-between">
              <span className="font-bold">رقم الصيانة:</span>
              <span dir="ltr">{createdCode ?? 'MNT-XXXXXX'}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-bold">العميل:</span>
              <span>{customerName || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-bold">الجهاز:</span>
              <span>{deviceType || '—'}</span>
            </div>
            {linkedInvoiceCode.trim() ? (
              <div className="flex justify-between">
                <span className="font-bold">فاتورة مرتبطة:</span>
                <span dir="ltr">{linkedInvoiceCode.trim()}</span>
              </div>
            ) : null}
            <div className="text-[11px] text-neutral-500">
              لا يُطبع رقم التليفون على الملصق الخارجي للجهاز (FR-MNT-02).
            </div>
          </div>
        </ThermalPreviewFrame>
        <Button
          type="button"
          size="lg"
          className="w-full max-w-[308px] print:hidden"
          onClick={() => window.print()}
        >
          <Printer className="h-5 w-5" />
          <span>طباعة ملصق الصيانة ({createdCode ?? 'MNT-'})</span>
        </Button>
      </div>
    </div>
  );
}
