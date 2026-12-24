import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Printer, ReceiptText, ShoppingCart, Trash2, Users } from 'lucide-react';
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
import { Separator } from '@/components/ui/separator';
import { apiRequest } from '@/lib/api-client';
import { formatCurrencyEgp } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

interface CartLine {
  productId: string;
  descriptionAr: string;
  qty: number;
  baseUnitPrice: number;
}

/**
 * Screen #03: Fast Arabic RTL POS / New Sale (`بيع جديد`).
 * Connected to PostgreSQL via GET /catalog/products and POST /sales/invoices.
 * Enforces OD-02 (phone mandatory on credit) and ERP-28 (hides commission/cost on customer receipt).
 */
export function PosScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [customerName, setCustomerName] = React.useState('');
  const [customerPhone, setCustomerPhone] = React.useState('');
  const [paymentMethod, setPaymentMethod] = React.useState<
    'CASH' | 'VODAFONE_CASH' | 'INSTAPAY' | 'CREDIT'
  >('CASH');
  const [paidAmountInput, setPaidAmountInput] = React.useState('');
  const [selectedProductId, setSelectedProductId] = React.useState('');
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [lastReceiptText, setLastReceiptText] = React.useState<string | null>(null);
  const isCredit = paymentMethod === 'CREDIT';

  const productsQuery = useQuery({
    queryKey: ['catalog-products', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ products: ProductDto[] }>('/catalog/products', { token });
      return data.products;
    },
  });

  const products = React.useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const subtotal = React.useMemo(
    () => cart.reduce((sum, line) => sum + line.qty * line.baseUnitPrice, 0),
    [cart],
  );

  const addProductToCart = () => {
    const product = products.find((p) => p.id === selectedProductId);
    if (!product) return;
    setCart((prev) => {
      const existing = prev.find((l) => l.productId === product.id);
      if (existing) {
        return prev.map((l) => (l.productId === product.id ? { ...l, qty: l.qty + 1 } : l));
      }
      return [
        ...prev,
        {
          productId: product.id,
          descriptionAr: product.nameAr,
          qty: 1,
          baseUnitPrice: product.retailPrice,
        },
      ];
    });
  };

  const saleMutation = useMutation({
    mutationFn: (confirmNow: boolean) => {
      const computedPaid = isCredit
        ? Number(paidAmountInput || 0)
        : paidAmountInput !== ''
          ? Number(paidAmountInput)
          : subtotal;

      return apiRequest<{ invoice: { code: string; customerReceiptText: string } }>(
        '/sales/invoices',
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            idempotencyKey: confirmNow
              ? `pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
              : undefined,
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim() || null,
            paymentMethod,
            paidAmount: computedPaid,
            sellerCommissionRatePct: 0,
            confirmNow,
            lines: cart.map((l) => ({
              id: l.productId,
              descriptionAr: l.descriptionAr,
              qty: l.qty,
              baseUnitPrice: l.baseUnitPrice,
            })),
          }),
        },
      );
    },
    onSuccess: (data, confirmNow) => {
      setLastReceiptText(data.invoice.customerReceiptText);
      setCart([]);
      setPaidAmountInput('');
      void queryClient.invalidateQueries({ queryKey: ['sales-invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-customers'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      pushToast({
        title: confirmNow
          ? `تم تأكيد الفاتورة ${data.invoice.code}`
          : `تم حفظ المسودة ${data.invoice.code}`,
        description: confirmNow
          ? 'تم خصم المخزون وتحديث الحسابات بنجاح.'
          : 'يمكنك مراجعة المسودة لاحقاً قبل التأكيد.',
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر حفظ الفاتورة',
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
            <ShoppingCart className="h-6 w-6 text-primary" />
            <span>بيع جديد (نقطة البيع)</span>
          </CardTitle>
          <CardDescription>
            اسم العميل إجباري دائماً، ورقم التليفون إجباري في البيع الآجل (OD-02). العمولة تُحسب
            داخلياً ولا تظهر على إيصال العميل (ERP-28).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <FormField id="pos-customer" label="اسم العميل" required>
              <Input
                id="pos-customer"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="اكتب اسم العميل..."
              />
            </FormField>
            <FormField
              id="pos-phone"
              label={isCredit ? 'رقم التليفون (إجباري للآجل)' : 'رقم التليفون (اختياري)'}
              required={isCredit}
            >
              <Input
                id="pos-phone"
                dir="ltr"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
              />
            </FormField>
            <FormField id="pos-pay" label="طريقة الدفع" required>
              <Select
                id="pos-pay"
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(
                    e.target.value as 'CASH' | 'VODAFONE_CASH' | 'INSTAPAY' | 'CREDIT',
                  )
                }
                options={[
                  { value: 'CASH', label: 'نقدي (Cash)' },
                  { value: 'VODAFONE_CASH', label: 'فودافون كاش' },
                  { value: 'INSTAPAY', label: 'إنستا باي' },
                  { value: 'CREDIT', label: 'آجل (فلوس عند العميل)' },
                ]}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="md:col-span-3">
              <Select
                aria-label="اختر منتجاً لإضافته للسلة"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                options={[
                  { value: '', label: 'اختر منتجاً أو قطعة غيار أو خدمة...' },
                  ...products.map((p) => ({
                    value: p.id,
                    label: `${p.nameAr} — ${formatCurrencyEgp(p.retailPrice)}${
                      p.productType === 'SERVICE' ? '' : ` (متاح: ${p.availableQty})`
                    }`,
                  })),
                ]}
              />
            </div>
            <Button
              type="button"
              size="lg"
              variant="outline"
              disabled={!selectedProductId}
              onClick={addProductToCart}
            >
              <Plus className="h-5 w-5" />
              <span>إضافة للسلة</span>
            </Button>
          </div>

          {cart.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="السلة فارغة"
              description="اختر منتجاً من القائمة أعلاه لإضافته للفاتورة."
            />
          ) : (
            <div className="space-y-3 rounded-xl border border-border p-4">
              {cart.map((line) => (
                <div
                  key={line.productId}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2 last:border-b-0 last:pb-0"
                >
                  <div className="min-w-[160px] flex-1">
                    <div className="font-bold">{line.descriptionAr}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatCurrencyEgp(line.baseUnitPrice)} / للوحدة
                    </div>
                  </div>
                  <Input
                    type="number"
                    min={1}
                    step="1"
                    className="w-24 text-center"
                    value={line.qty}
                    onChange={(e) => {
                      const nextQty = Math.max(1, Number(e.target.value) || 1);
                      setCart((prev) =>
                        prev.map((l) =>
                          l.productId === line.productId ? { ...l, qty: nextQty } : l,
                        ),
                      );
                    }}
                  />
                  <div className="w-28 text-left font-bold tabular-nums">
                    {formatCurrencyEgp(line.qty * line.baseUnitPrice)}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setCart((prev) => prev.filter((l) => l.productId !== line.productId))
                    }
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <FormField id="pos-paid" label="المبلغ المدفوع (اختياري)">
                  <Input
                    id="pos-paid"
                    type="number"
                    min={0}
                    step="0.01"
                    className="w-40"
                    value={paidAmountInput}
                    onChange={(e) => setPaidAmountInput(e.target.value)}
                    placeholder={isCredit ? '0.00' : String(subtotal)}
                  />
                </FormField>
                <div className="text-left">
                  <div className="text-sm text-muted-foreground">إجمالي الفاتورة</div>
                  <div className="text-2xl font-extrabold tabular-nums">
                    {formatCurrencyEgp(subtotal)}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-3">
            <Button
              variant="outline"
              size="lg"
              disabled={
                !token ||
                cart.length === 0 ||
                customerName.trim().length < 2 ||
                saleMutation.isPending
              }
              onClick={() => saleMutation.mutate(false)}
            >
              حفظ كمسودة
            </Button>
            <Button
              size="xl"
              disabled={
                !token ||
                cart.length === 0 ||
                customerName.trim().length < 2 ||
                saleMutation.isPending
              }
              onClick={() => saleMutation.mutate(true)}
            >
              {saleMutation.isPending ? 'جارٍ التأكيد...' : 'تأكيد الفاتورة وطباعة الإيصال'}
            </Button>
          </div>
        </CardContent>
      </Card>

      <ThermalPreviewFrame title="معاينة الإيصال الحراري للعميل (80mm)">
        {lastReceiptText ? (
          <pre className="whitespace-pre-wrap text-right font-sans text-xs leading-relaxed">
            {lastReceiptText}
          </pre>
        ) : (
          <div className="space-y-1.5 text-right">
            <div className="flex justify-between">
              <span className="font-bold">العميل:</span>
              <span>{customerName || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-bold">طريقة الدفع:</span>
              <span>
                {paymentMethod === 'CASH'
                  ? 'نقدي'
                  : paymentMethod === 'VODAFONE_CASH'
                    ? 'فودافون كاش'
                    : paymentMethod === 'INSTAPAY'
                      ? 'إنستا باي'
                      : 'آجل'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="font-bold">الإجمالي:</span>
              <span>{formatCurrencyEgp(subtotal)}</span>
            </div>
            <Separator className="my-2 border-dashed bg-slate-400" />
            <p className="text-center text-xs text-slate-600">
              تظهر هنا أسعار البيع النهائية للعميل فقط — بدون أي عمولات موظفين أو تكاليف شراء.
            </p>
          </div>
        )}
      </ThermalPreviewFrame>
    </div>
  );
}

interface SaleInvoiceRow {
  id: string;
  code: string;
  sourceType?: 'POS_SALE' | 'MAINTENANCE';
  status: 'DRAFT' | 'CONFIRMED';
  customerName: string;
  customerPhone?: string | null;
  paidAmount: number;
  remainingAmount: number;
  paymentMethod: string;
  customerReceiptText?: string;
  totals: {
    customerPayable: number;
    lines?: Array<{
      id: string;
      descriptionAr: string;
      qty: number;
      customerUnitPrice: number;
      customerLineTotal: number;
    }>;
  };
}

function InvoiceThermalPanel({
  invoice,
  onClose,
  onCollected,
}: {
  invoice: SaleInvoiceRow;
  onClose: () => void;
  onCollected: (updated: SaleInvoiceRow) => void;
}): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();
  const [collectAmt, setCollectAmt] = React.useState(String(invoice.remainingAmount || ''));
  const [collectAccount, setCollectAccount] = React.useState<
    'CASH_MAIN' | 'VODAFONE_CASH' | 'INSTAPAY'
  >('CASH_MAIN');

  React.useEffect(() => {
    setCollectAmt(invoice.remainingAmount > 0 ? String(invoice.remainingAmount) : '');
  }, [invoice.id, invoice.remainingAmount]);

  const collectMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ messageAr: string; invoice: SaleInvoiceRow }>(
        `/sales/invoices/${invoice.id}/collect`,
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            amount: Number(collectAmt),
            accountCode: collectAccount,
          }),
        },
      ),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['sales-invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-customers'] });
      void queryClient.invalidateQueries({ queryKey: ['customer-invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['treasury-balances'] });
      onCollected(data.invoice);
      pushToast({ title: data.messageAr, variant: 'success' });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر تحصيل الدفعة', description: err.message, variant: 'danger' });
    },
  });

  return (
    <div className="space-y-4">
      <ThermalPreviewFrame
        title={`إيصال ${invoice.sourceType === 'MAINTENANCE' ? 'صيانة' : 'بيع'} — ${invoice.code}`}
      >
        {invoice.customerReceiptText ? (
          <pre className="whitespace-pre-wrap text-right font-sans text-xs leading-relaxed">
            {invoice.customerReceiptText}
          </pre>
        ) : (
          <div className="space-y-1.5 text-right text-xs">
            <div className="flex justify-between">
              <span className="font-bold">الفاتورة:</span>
              <span dir="ltr">{invoice.code}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-bold">العميل:</span>
              <span>{invoice.customerName}</span>
            </div>
            <Separator className="my-2 border-dashed bg-slate-400" />
            {(invoice.totals.lines ?? []).map((l) => (
              <div key={l.id} className="flex justify-between">
                <span>
                  {l.descriptionAr} × {l.qty}
                </span>
                <span>{formatCurrencyEgp(l.customerLineTotal)}</span>
              </div>
            ))}
            <Separator className="my-2 border-dashed bg-slate-400" />
            <div className="flex justify-between font-bold">
              <span>الإجمالي:</span>
              <span>{formatCurrencyEgp(invoice.totals.customerPayable)}</span>
            </div>
            <div className="flex justify-between">
              <span>المدفوع:</span>
              <span>{formatCurrencyEgp(invoice.paidAmount)}</span>
            </div>
            {invoice.remainingAmount > 0 ? (
              <div className="flex justify-between font-bold">
                <span>المتبقي:</span>
                <span>{formatCurrencyEgp(invoice.remainingAmount)}</span>
              </div>
            ) : null}
          </div>
        )}
      </ThermalPreviewFrame>

      <div className="flex gap-2">
        <Button size="lg" className="flex-1" onClick={() => window.print()}>
          <Printer className="h-5 w-5" />
          <span>طباعة الإيصال</span>
        </Button>
        <Button size="lg" variant="outline" onClick={onClose}>
          إغلاق
        </Button>
      </div>

      {invoice.status === 'CONFIRMED' && invoice.remainingAmount > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">تحصيل دفعة من الآجل</CardTitle>
            <CardDescription>
              المتبقي: {formatCurrencyEgp(invoice.remainingAmount)} — يُسجّل مباشرة في الخزينة
              والوردية المفتوحة.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Select
              aria-label="حساب التحصيل"
              value={collectAccount}
              onChange={(e) =>
                setCollectAccount(e.target.value as 'CASH_MAIN' | 'VODAFONE_CASH' | 'INSTAPAY')
              }
              options={[
                { value: 'CASH_MAIN', label: 'درج النقدية الرئيسي (الوردية)' },
                { value: 'VODAFONE_CASH', label: 'فودافون كاش' },
                { value: 'INSTAPAY', label: 'إنستا باي' },
              ]}
            />
            <Input
              type="number"
              min={0.01}
              step="0.01"
              value={collectAmt}
              onChange={(e) => setCollectAmt(e.target.value)}
              placeholder="مبلغ التحصيل"
            />
            <Button
              size="lg"
              className="w-full"
              disabled={!token || Number(collectAmt) <= 0 || collectMutation.isPending}
              onClick={() => collectMutation.mutate()}
            >
              {collectMutation.isPending ? 'جارٍ التحصيل...' : 'تأكيد تحصيل الدفعة'}
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export function SalesInvoicesScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const [selectedInvoice, setSelectedInvoice] = React.useState<SaleInvoiceRow | null>(null);

  const invoicesQuery = useQuery({
    queryKey: ['sales-invoices', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ invoices: SaleInvoiceRow[] }>('/sales/invoices', { token });
      return data.invoices;
    },
  });

  const columns: DataTableColumn<SaleInvoiceRow>[] = [
    {
      key: 'code',
      header: 'رقم الفاتورة',
      cell: (r) => (
        <span className="font-mono text-sm font-bold" dir="ltr">
          {r.code}
        </span>
      ),
    },
    {
      key: 'source',
      header: 'النوع',
      align: 'center',
      cell: (r) => (
        <Badge variant={r.sourceType === 'MAINTENANCE' ? 'info' : 'neutral'}>
          {r.sourceType === 'MAINTENANCE' ? 'صيانة' : 'بيع'}
        </Badge>
      ),
    },
    {
      key: 'customer',
      header: 'العميل',
      cell: (r) => <span className="font-bold">{r.customerName}</span>,
    },
    {
      key: 'status',
      header: 'الحالة',
      align: 'center',
      cell: (r) => (
        <Badge variant={r.status === 'CONFIRMED' ? 'success' : 'neutral'}>
          {r.status === 'CONFIRMED' ? 'مؤكدة' : 'مسودة'}
        </Badge>
      ),
    },
    {
      key: 'total',
      header: 'الإجمالي',
      align: 'left',
      cell: (r) => <span className="font-bold">{formatCurrencyEgp(r.totals.customerPayable)}</span>,
    },
    {
      key: 'remaining',
      header: 'المتبقي',
      align: 'left',
      cell: (r) =>
        r.remainingAmount > 0 ? (
          <Badge variant="warning">{formatCurrencyEgp(r.remainingAmount)}</Badge>
        ) : (
          <Badge variant="success">خالص</Badge>
        ),
    },
    {
      key: 'actions',
      header: 'إيصال',
      align: 'center',
      cell: (r) => (
        <Button
          size="sm"
          variant={selectedInvoice?.id === r.id ? 'default' : 'outline'}
          onClick={() => setSelectedInvoice(r)}
        >
          <Printer className="h-4 w-4" />
          <span>عرض / طباعة</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <Card className={selectedInvoice ? 'xl:col-span-2' : 'xl:col-span-3'}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <ReceiptText className="h-6 w-6 text-primary" />
            <span>فواتير المبيعات</span>
          </CardTitle>
          <CardDescription>
            اضغط &quot;عرض / طباعة&quot; لفتح الإيصال الحراري أو تحصيل دفعة آجل (ERP-24).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!token ? (
            <EmptyState
              icon={ReceiptText}
              title="سجّل الدخول لعرض الفواتير"
              description="ستظهر هنا الفواتير المؤكدة والمسودات بعد تسجيل الدخول."
            />
          ) : invoicesQuery.isLoading ? (
            <LoadingState label="جارٍ تحميل فواتير المبيعات..." />
          ) : invoicesQuery.isError ? (
            <ErrorState
              title="تعذر تحميل الفواتير"
              message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
              onRetry={() => void invoicesQuery.refetch()}
            />
          ) : invoicesQuery.data && invoicesQuery.data.length > 0 ? (
            <DataTable columns={columns} data={invoicesQuery.data} rowKey={(r) => r.id} />
          ) : (
            <EmptyState
              icon={ReceiptText}
              title="لا توجد فواتير مبيعات بعد"
              description="ستظهر هنا الفواتير المؤكدة والمسودات مع إمكانية إعادة الطباعة أو تسجيل مرتجع مرتبط."
            />
          )}
        </CardContent>
      </Card>

      {selectedInvoice ? (
        <InvoiceThermalPanel
          invoice={selectedInvoice}
          onClose={() => setSelectedInvoice(null)}
          onCollected={(updated) => setSelectedInvoice(updated)}
        />
      ) : null}
    </div>
  );
}

interface CustomerSummaryRow {
  id: string;
  name: string;
  phone: string | null;
  invoiceCount: number;
  totalSales: number;
  remainingDebt: number;
}

interface DailySummaryResponse {
  date: string;
  totals: {
    invoiceCount: number;
    salesCount: number;
    maintenanceCount: number;
    totalAmount: number;
    paidAmount: number;
    remainingAmount: number;
  };
  invoices: SaleInvoiceRow[];
}

export function DailySalesScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const [date, setDate] = React.useState(() =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date()),
  );
  const [selectedInvoice, setSelectedInvoice] = React.useState<SaleInvoiceRow | null>(null);

  const summaryQuery = useQuery({
    queryKey: ['daily-sales-summary', date, token],
    enabled: Boolean(token),
    queryFn: () =>
      apiRequest<DailySummaryResponse>(`/sales/daily-summary?date=${encodeURIComponent(date)}`, {
        token,
      }),
  });

  const totals = summaryQuery.data?.totals ?? {
    invoiceCount: 0,
    salesCount: 0,
    maintenanceCount: 0,
    totalAmount: 0,
    paidAmount: 0,
    remainingAmount: 0,
  };

  const columns: DataTableColumn<SaleInvoiceRow>[] = [
    {
      key: 'code',
      header: 'رقم الفاتورة',
      cell: (r) => (
        <span className="font-mono text-sm font-bold" dir="ltr">
          {r.code}
        </span>
      ),
    },
    {
      key: 'source',
      header: 'النوع',
      align: 'center',
      cell: (r) => (
        <Badge variant={r.sourceType === 'MAINTENANCE' ? 'info' : 'neutral'}>
          {r.sourceType === 'MAINTENANCE' ? 'صيانة' : 'بيع'}
        </Badge>
      ),
    },
    {
      key: 'customer',
      header: 'العميل',
      cell: (r) => <span className="font-bold">{r.customerName}</span>,
    },
    {
      key: 'lines',
      header: 'البنود',
      align: 'center',
      cell: (r) => <span className="tabular-nums">{(r.totals.lines ?? []).length}</span>,
    },
    {
      key: 'total',
      header: 'الإجمالي',
      align: 'left',
      cell: (r) => <span className="font-bold">{formatCurrencyEgp(r.totals.customerPayable)}</span>,
    },
    { key: 'paid', header: 'المدفوع', align: 'left', cell: (r) => formatCurrencyEgp(r.paidAmount) },
    {
      key: 'rem',
      header: 'المتبقي',
      align: 'left',
      cell: (r) =>
        r.remainingAmount > 0 ? (
          <Badge variant="warning">{formatCurrencyEgp(r.remainingAmount)}</Badge>
        ) : (
          <Badge variant="success">خالص</Badge>
        ),
    },
    {
      key: 'print',
      header: 'عرض / طباعة',
      align: 'center',
      cell: (r) => (
        <Button
          size="sm"
          variant={selectedInvoice?.id === r.id ? 'default' : 'outline'}
          onClick={() => setSelectedInvoice(r)}
        >
          <Printer className="h-4 w-4" />
          <span>عرض / طباعة</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>إجمالي اليوم (بيع + صيانة)</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatCurrencyEgp(totals.totalAmount)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>المحصل اليوم</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-emerald-500">
              {formatCurrencyEgp(totals.paidAmount)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>المتبقي آجل</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-amber-500">
              {formatCurrencyEgp(totals.remainingAmount)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>عدد الفواتير</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {totals.invoiceCount}{' '}
              <span className="text-sm font-normal text-muted-foreground">
                ({totals.salesCount} بيع / {totals.maintenanceCount} صيانة)
              </span>
            </CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className={selectedInvoice ? 'xl:col-span-2' : 'xl:col-span-3'}>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2.5">
                <ReceiptText className="h-6 w-6 text-primary" />
                <span>مبيعات وصيانة اليوم ({date})</span>
              </CardTitle>
              <CardDescription>
                يعرض كل فواتير البيع والصيانة المؤكدة لهذا التاريخ بكامل تفاصيلها مع إمكانية إعادة
                الطباعة وتحصيل الآجل.
              </CardDescription>
            </div>
            <Input
              type="date"
              aria-label="اختر التاريخ"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setSelectedInvoice(null);
              }}
              className="w-44"
              dir="ltr"
            />
          </CardHeader>
          <CardContent>
            {!token ? (
              <EmptyState
                icon={ReceiptText}
                title="سجّل الدخول لعرض مبيعات اليوم"
                description="تظهر هنا كل فواتير البيع والصيانة المؤكدة لهذا اليوم."
              />
            ) : summaryQuery.isLoading ? (
              <LoadingState label="جارٍ تحميل مبيعات اليوم..." />
            ) : summaryQuery.isError ? (
              <ErrorState
                title="تعذر تحميل مبيعات اليوم"
                message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
                onRetry={() => void summaryQuery.refetch()}
              />
            ) : summaryQuery.data && summaryQuery.data.invoices.length > 0 ? (
              <DataTable columns={columns} data={summaryQuery.data.invoices} rowKey={(r) => r.id} />
            ) : (
              <EmptyState
                icon={ReceiptText}
                title="لا توجد فواتير مسجلة لهذا التاريخ"
                description="جرّب اختيار تاريخ آخر أو تأكيد فاتورة بيع أو صيانة جديدة."
              />
            )}
          </CardContent>
        </Card>

        {selectedInvoice ? (
          <InvoiceThermalPanel
            invoice={selectedInvoice}
            onClose={() => setSelectedInvoice(null)}
            onCollected={(updated) => setSelectedInvoice(updated)}
          />
        ) : null}
      </div>
    </div>
  );
}

export function CreditInvoicesScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const [selectedInvoice, setSelectedInvoice] = React.useState<SaleInvoiceRow | null>(null);

  const invoicesQuery = useQuery({
    queryKey: ['sales-invoices', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ invoices: SaleInvoiceRow[] }>('/sales/invoices', { token });
      return data.invoices.filter((inv) => inv.status === 'CONFIRMED' && inv.remainingAmount > 0);
    },
  });

  const creditInvoices = invoicesQuery.data ?? [];
  const totalRemaining = creditInvoices.reduce((sum, inv) => sum + inv.remainingAmount, 0);

  const columns: DataTableColumn<SaleInvoiceRow>[] = [
    {
      key: 'code',
      header: 'رقم الفاتورة',
      cell: (r) => (
        <span className="font-mono text-sm font-bold" dir="ltr">
          {r.code}
        </span>
      ),
    },
    {
      key: 'source',
      header: 'النوع',
      align: 'center',
      cell: (r) => (
        <Badge variant={r.sourceType === 'MAINTENANCE' ? 'info' : 'neutral'}>
          {r.sourceType === 'MAINTENANCE' ? 'صيانة' : 'بيع'}
        </Badge>
      ),
    },
    {
      key: 'customer',
      header: 'العميل',
      cell: (r) => <span className="font-bold">{r.customerName}</span>,
    },
    {
      key: 'phone',
      header: 'التليفون',
      cell: (r) => <span dir="ltr">{r.customerPhone || '—'}</span>,
    },
    {
      key: 'lines',
      header: 'البنود',
      align: 'center',
      cell: (r) => <span className="tabular-nums">{(r.totals.lines ?? []).length}</span>,
    },
    {
      key: 'total',
      header: 'الإجمالي',
      align: 'left',
      cell: (r) => formatCurrencyEgp(r.totals.customerPayable),
    },
    { key: 'paid', header: 'المدفوع', align: 'left', cell: (r) => formatCurrencyEgp(r.paidAmount) },
    {
      key: 'rem',
      header: 'المتبقي آجل',
      align: 'left',
      cell: (r) => <Badge variant="warning">{formatCurrencyEgp(r.remainingAmount)}</Badge>,
    },
    {
      key: 'actions',
      header: 'تحصيل / طباعة',
      align: 'center',
      cell: (r) => (
        <Button
          size="sm"
          variant={selectedInvoice?.id === r.id ? 'default' : 'outline'}
          onClick={() => setSelectedInvoice(r)}
        >
          <Printer className="h-4 w-4" />
          <span>تفاصيل / تحصيل</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>إجمالي الآجل المتبقي (فلوس عند العملاء)</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-amber-500">
              {formatCurrencyEgp(totalRemaining)}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>عدد الفواتير الآجلة المفتوحة</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{creditInvoices.length}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className={selectedInvoice ? 'xl:col-span-2' : 'xl:col-span-3'}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5">
              <ReceiptText className="h-6 w-6 text-primary" />
              <span>كل فواتير الآجل (بيع + صيانة)</span>
            </CardTitle>
            <CardDescription>
              اضغط &quot;تفاصيل / تحصيل&quot; لعرض كل تفاصيل البيعة، طباعة الإيصال، أو تحصيل دفعة
              تُضاف فوراً للخزينة والوردية.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!token ? (
              <EmptyState
                icon={ReceiptText}
                title="سجّل الدخول لعرض فواتير الآجل"
                description="تظهر هنا كل الفواتير التي عليها مبالغ متبقية عند العملاء."
              />
            ) : invoicesQuery.isLoading ? (
              <LoadingState label="جارٍ تحميل فواتير الآجل..." />
            ) : invoicesQuery.isError ? (
              <ErrorState
                title="تعذر تحميل فواتير الآجل"
                message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
                onRetry={() => void invoicesQuery.refetch()}
              />
            ) : creditInvoices.length > 0 ? (
              <DataTable columns={columns} data={creditInvoices} rowKey={(r) => r.id} />
            ) : (
              <EmptyState
                icon={ReceiptText}
                title="لا توجد فواتير آجلة مفتوحة"
                description="جميع الفواتير المؤكدة مسددة بالكامل."
              />
            )}
          </CardContent>
        </Card>

        {selectedInvoice ? (
          <InvoiceThermalPanel
            invoice={selectedInvoice}
            onClose={() => setSelectedInvoice(null)}
            onCollected={(updated) =>
              setSelectedInvoice(updated.remainingAmount > 0 ? updated : null)
            }
          />
        ) : null}
      </div>
    </div>
  );
}

export function CustomersScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const [selectedCustomer, setSelectedCustomer] = React.useState<CustomerSummaryRow | null>(null);
  const [selectedCustomerInvoice, setSelectedCustomerInvoice] =
    React.useState<SaleInvoiceRow | null>(null);

  const customersQuery = useQuery({
    queryKey: ['sales-customers', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ customers: CustomerSummaryRow[] }>('/sales/customers', {
        token,
      });
      return data.customers;
    },
  });

  const customerInvoicesQuery = useQuery({
    queryKey: ['customer-invoices', selectedCustomer?.id, token],
    enabled: Boolean(token) && Boolean(selectedCustomer?.id),
    queryFn: async () => {
      const data = await apiRequest<{ invoices: SaleInvoiceRow[] }>(
        `/sales/customers/${selectedCustomer!.id}/invoices`,
        { token },
      );
      return data.invoices;
    },
  });

  const columns: DataTableColumn<CustomerSummaryRow>[] = [
    { key: 'name', header: 'اسم العميل', cell: (r) => <span className="font-bold">{r.name}</span> },
    {
      key: 'phone',
      header: 'رقم التليفون',
      cell: (r) => <span dir="ltr">{r.phone || '—'}</span>,
    },
    {
      key: 'count',
      header: 'عدد الفواتير',
      align: 'center',
      cell: (r) => <span className="tabular-nums">{r.invoiceCount}</span>,
    },
    {
      key: 'total',
      header: 'إجمالي المبيعات',
      align: 'left',
      cell: (r) => formatCurrencyEgp(r.totalSales),
    },
    {
      key: 'debt',
      header: 'فلوس عند العميل',
      align: 'left',
      cell: (r) =>
        r.remainingDebt > 0 ? (
          <Badge variant="warning">{formatCurrencyEgp(r.remainingDebt)}</Badge>
        ) : (
          <Badge variant="success">خالص</Badge>
        ),
    },
    {
      key: 'history',
      header: 'السجل',
      align: 'center',
      cell: (r) => (
        <Button
          size="sm"
          variant={selectedCustomer?.id === r.id ? 'default' : 'outline'}
          onClick={() => setSelectedCustomer((prev) => (prev?.id === r.id ? null : r))}
        >
          عرض الفواتير
        </Button>
      ),
    },
  ];

  const invoiceColumns: DataTableColumn<SaleInvoiceRow>[] = [
    {
      key: 'code',
      header: 'رقم الفاتورة',
      cell: (r) => (
        <span className="font-mono font-bold" dir="ltr">
          {r.code}
        </span>
      ),
    },
    {
      key: 'source',
      header: 'النوع',
      align: 'center',
      cell: (r) => (
        <Badge variant={r.sourceType === 'MAINTENANCE' ? 'info' : 'neutral'}>
          {r.sourceType === 'MAINTENANCE' ? 'صيانة' : 'بيع'}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: 'الحالة',
      align: 'center',
      cell: (r) => (
        <Badge variant={r.status === 'CONFIRMED' ? 'success' : 'neutral'}>
          {r.status === 'CONFIRMED' ? 'مؤكدة' : 'مسودة'}
        </Badge>
      ),
    },
    {
      key: 'total',
      header: 'الإجمالي',
      align: 'left',
      cell: (r) => formatCurrencyEgp(r.totals.customerPayable),
    },
    { key: 'paid', header: 'المدفوع', align: 'left', cell: (r) => formatCurrencyEgp(r.paidAmount) },
    {
      key: 'rem',
      header: 'المتبقي',
      align: 'left',
      cell: (r) =>
        r.remainingAmount > 0 ? (
          <Badge variant="warning">{formatCurrencyEgp(r.remainingAmount)}</Badge>
        ) : (
          <Badge variant="success">خالص</Badge>
        ),
    },
    {
      key: 'print',
      header: 'إيصال',
      align: 'center',
      cell: (r) => (
        <Button
          size="sm"
          variant={selectedCustomerInvoice?.id === r.id ? 'default' : 'outline'}
          onClick={() => setSelectedCustomerInvoice(r)}
        >
          <Printer className="h-4 w-4" />
          <span>عرض / طباعة</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <Users className="h-6 w-6 text-primary" />
            <span>العملاء وفلوس عند العملاء</span>
          </CardTitle>
          <CardDescription>
            اضغط &quot;عرض الفواتير&quot; بجانب أي عميل لعرض كل فواتيره السابقة وحالة السداد.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!token ? (
            <EmptyState
              icon={Users}
              title="سجّل الدخول لعرض دليل العملاء"
              description="تظهر هنا حسابات العملاء والآجل بعد تسجيل الدخول."
            />
          ) : customersQuery.isLoading ? (
            <LoadingState label="جارٍ تحميل بيانات العملاء..." />
          ) : customersQuery.isError ? (
            <ErrorState
              title="تعذر تحميل العملاء"
              message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
              onRetry={() => void customersQuery.refetch()}
            />
          ) : customersQuery.data && customersQuery.data.length > 0 ? (
            <DataTable columns={columns} data={customersQuery.data} rowKey={(r) => r.id} />
          ) : (
            <EmptyState
              icon={Users}
              title="لا يوجد عملاء مسجلون بعد"
              description="يمكن إضافة العميل مباشرة من شاشة البيع الجديد أو من هنا لمتابعة الحسابات والآجل."
            />
          )}
        </CardContent>
      </Card>

      {selectedCustomer ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <Card className={selectedCustomerInvoice ? 'xl:col-span-2' : 'xl:col-span-3'}>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>كل فواتير العميل: {selectedCustomer.name}</CardTitle>
                <CardDescription>
                  إجمالي المبيعات: {formatCurrencyEgp(selectedCustomer.totalSales)} — المتبقي:{' '}
                  {formatCurrencyEgp(selectedCustomer.remainingDebt)}
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedCustomer(null);
                  setSelectedCustomerInvoice(null);
                }}
              >
                إغلاق
              </Button>
            </CardHeader>
            <CardContent>
              {customerInvoicesQuery.isLoading ? (
                <LoadingState label="جارٍ تحميل فواتير العميل..." />
              ) : customerInvoicesQuery.data && customerInvoicesQuery.data.length > 0 ? (
                <DataTable
                  columns={invoiceColumns}
                  data={customerInvoicesQuery.data}
                  rowKey={(r) => r.id}
                />
              ) : (
                <EmptyState
                  icon={ReceiptText}
                  title="لا توجد فواتير لهذا العميل بعد"
                  description="ستظهر هنا كل فاتورة بيع مؤكدة أو مسودة مسجلة باسم هذا العميل."
                />
              )}
            </CardContent>
          </Card>

          {selectedCustomerInvoice ? (
            <InvoiceThermalPanel
              invoice={selectedCustomerInvoice}
              onClose={() => setSelectedCustomerInvoice(null)}
              onCollected={(updated) => setSelectedCustomerInvoice(updated)}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
