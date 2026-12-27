import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Printer, ReceiptText, Search, ShoppingCart, Tag, Trash2, Users } from 'lucide-react';
import type { ProductDto } from '@modern-store/shared-types';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { FormField } from '@/components/shared/form-field';
import { NumberStepper } from '@/components/shared/number-stepper';
import {
  DeviceStickerLabel,
  StandardThermalReceipt,
} from '@/components/shared/print-preview-frames';
import { StaffNameInput } from '@/components/shared/staff-name-input';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { apiRequest } from '@/lib/api-client';
import { getProductImageUrl } from '@/lib/product-images';
import { formatCurrencyEgp } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

interface CartLine {
  productId: string;
  descriptionAr: string;
  qty: number;
  baseUnitPrice: number;
  discountAmount: number;
}

/**
 * Screen #03: Fast Arabic RTL POS / New Sale (`بيع جديد`).
 * Connected to PostgreSQL via GET /catalog/products and POST /sales/invoices.
 * Enforces OD-02 (phone mandatory on credit) and ERP-28 (hides commission/cost on customer receipt).
 */
export function PosScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const currentUser = useAuthStore((state) => state.user);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [customerName, setCustomerName] = React.useState('');
  const [customerPhone, setCustomerPhone] = React.useState('');
  const [operatorName, setOperatorName] = React.useState(currentUser?.displayNameAr ?? '');
  const [paymentMethod, setPaymentMethod] = React.useState<
    'CASH' | 'VODAFONE_CASH' | 'INSTAPAY' | 'CREDIT'
  >('CASH');
  const [paidAmountInput, setPaidAmountInput] = React.useState('');
  const [productSearch, setProductSearch] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState('ALL');
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [idempotencyKey, setIdempotencyKey] = React.useState(
    () => `pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
  const [lastInvoiceMeta, setLastInvoiceMeta] = React.useState<{
    code: string;
    customerName: string;
    paymentMethodLabel: string;
    items: Array<{ name: string; qty: number; unitPrice: number; lineTotal: number }>;
    discountAmount?: number;
    totalAmount: number;
    paidAmount: number;
    remainingAmount: number;
    operatorName: string;
    createdAt: string;
    firstProductCode?: string;
    firstProductName?: string;
  } | null>(null);
  const [showStickerPreview, setShowStickerPreview] = React.useState(false);
  const isCredit = paymentMethod === 'CREDIT';

  const paymentLabelMap: Record<'CASH' | 'VODAFONE_CASH' | 'INSTAPAY' | 'CREDIT', string> = {
    CASH: 'نقدي',
    VODAFONE_CASH: 'فودافون كاش',
    INSTAPAY: 'إنستا باي',
    CREDIT: 'آجل (فلوس عند العميل)',
  };

  const productsQuery = useQuery({
    queryKey: ['catalog-products', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ products: ProductDto[] }>('/catalog/products', { token });
      return data.products;
    },
  });

  const products = React.useMemo(() => productsQuery.data ?? [], [productsQuery.data]);
  const categories = React.useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.categoryNameAr) set.add(p.categoryNameAr);
    });
    return Array.from(set);
  }, [products]);

  const visibleProducts = React.useMemo(() => {
    const q = productSearch.trim().toLowerCase();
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
      .slice(0, 60);
  }, [products, productSearch, categoryFilter]);

  const isOwner = currentUser?.role === 'OWNER';
  const grossSubtotal = React.useMemo(
    () => cart.reduce((sum, line) => sum + line.qty * line.baseUnitPrice, 0),
    [cart],
  );
  const totalDiscount = React.useMemo(
    () =>
      cart.reduce(
        (sum, line) =>
          sum + Math.min(line.qty * line.baseUnitPrice, Math.max(0, line.discountAmount)),
        0,
      ),
    [cart],
  );
  const subtotal = Math.max(0, grossSubtotal - totalDiscount);

  const addProductDirect = (product: ProductDto) => {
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
          discountAmount: 0,
        },
      ];
    });
  };

  const saleMutation = useMutation({
    mutationFn: (confirmNow: boolean) => {
      const explicitPaid = isCredit
        ? Number(paidAmountInput || 0)
        : paidAmountInput !== ''
          ? Number(paidAmountInput)
          : undefined;

      return apiRequest<{ invoice: SaleInvoiceRow }>('/sales/invoices', {
        method: 'POST',
        token,
        body: JSON.stringify({
          idempotencyKey: confirmNow ? idempotencyKey : undefined,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim() || null,
          paymentMethod,
          ...(explicitPaid !== undefined ? { paidAmount: explicitPaid } : {}),
          confirmNow,
          lines: cart.map((l) => ({
            id: l.productId,
            descriptionAr: l.descriptionAr,
            qty: l.qty,
            baseUnitPrice: l.baseUnitPrice,
            ...(isOwner && l.discountAmount > 0 ? { discountAmount: l.discountAmount } : {}),
          })),
        }),
      });
    },
    onSuccess: (data, confirmNow) => {
      const saved = data.invoice;
      const savedLines = saved.totals?.lines ?? [];
      const savedTotal = saved.totals?.customerPayable ?? 0;
      const savedPaid = saved.paidAmount ?? 0;
      const savedRemaining = saved.remainingAmount ?? 0;
      const firstProduct = products.find((p) => p.id === cart[0]?.productId);

      setLastInvoiceMeta({
        code: saved.code,
        customerName: saved.customerName,
        paymentMethodLabel: paymentLabelMap[paymentMethod],
        items: savedLines.map((l) => ({
          name: l.descriptionAr,
          qty: l.qty,
          unitPrice: l.customerUnitPrice ?? (l.qty > 0 ? l.customerLineTotal / l.qty : 0),
          lineTotal: l.customerLineTotal,
        })),
        discountAmount: saved.totals?.discountAmount ?? 0,
        totalAmount: savedTotal,
        paidAmount: savedPaid,
        remainingAmount: savedRemaining,
        operatorName:
          (saved as { sellerName?: string }).sellerName ||
          operatorName.trim() ||
          currentUser?.displayNameAr ||
          'موظف المحل',
        createdAt: (saved as { createdAt?: string }).createdAt || new Date().toISOString(),
        firstProductCode: firstProduct?.internalCode,
        firstProductName: savedLines[0]?.descriptionAr ?? firstProduct?.nameAr,
      });
      setCart([]);
      setPaidAmountInput('');
      setIdempotencyKey(`pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      void queryClient.invalidateQueries({ queryKey: ['sales-invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-customers'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      pushToast({
        title: confirmNow ? `تم تأكيد الفاتورة ${saved.code}` : `تم حفظ المسودة ${saved.code}`,
        description: confirmNow
          ? 'تم تنفيذ العملية وحفظها من السيرفر بنجاح.'
          : 'يمكنك مراجعة المسودة لاحقاً قبل التأكيد.',
        variant: 'success',
        impacts: confirmNow
          ? [
              { area: 'المخزون', detail: 'تم خصم الكميات المباعة وتسجيل حركة بيع لكل صنف' },
              {
                area: savedRemaining > 0 ? 'حساب العميل (آجل)' : 'الخزينة',
                detail:
                  savedRemaining > 0
                    ? `تم تسجيل مديونية ${formatCurrencyEgp(savedRemaining)} على ${saved.customerName}`
                    : `تم توريد ${formatCurrencyEgp(savedPaid)} إلى ${paymentLabelMap[paymentMethod]}`,
              },
              { area: 'الفواتير ومبيعات اليوم', detail: `أضيفت برقم تلقائي ${saved.code}` },
            ]
          : [{ area: 'المسودات', detail: 'لم يُخصم مخزون أو أموال حتى يتم التأكيد' }],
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
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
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
            <FormField id="pos-operator" label="القائم بالبيع / المستلم">
              <StaffNameInput
                id="pos-operator"
                value={operatorName}
                onChange={setOperatorName}
                placeholder="اختر موظفاً أو اكتب الاسم..."
              />
            </FormField>
          </div>

          {/* Professional Searchable POS Product Picker (scales to 200+ items cleanly) */}
          <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-[220px] flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  aria-label="ابحث في الأصناف لإضافتها للسلة"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="ابحث بالاسم أو الكود لإضافة الصنف فوراً..."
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
              <div className="grid max-h-[300px] grid-cols-1 gap-2.5 overflow-y-auto pl-1 sm:grid-cols-2 lg:grid-cols-3">
                {visibleProducts.map((product) => {
                  const thumb = getProductImageUrl(product.id);
                  const inCartQty = cart.find((c) => c.productId === product.id)?.qty ?? 0;
                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => addProductDirect(product)}
                      className={`group flex items-center gap-2.5 rounded-xl border p-2.5 text-right transition-all hover:border-primary hover:bg-primary/5 ${
                        inCartQty > 0
                          ? 'border-primary bg-primary/10 ring-1 ring-primary/30'
                          : 'border-border bg-background'
                      }`}
                    >
                      <img
                        src={thumb}
                        alt={product.nameAr}
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-bold">{product.nameAr}</div>
                        <div className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="font-bold text-primary tabular-nums">
                            {formatCurrencyEgp(product.retailPrice)}
                          </span>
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
                        {inCartQty > 0 ? (
                          <span className="text-xs font-black">{inCartQty}</span>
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
                  <NumberStepper
                    size="sm"
                    ariaLabel={`كمية ${line.descriptionAr}`}
                    min={1}
                    value={line.qty}
                    onChange={(nextQty) => {
                      setCart((prev) =>
                        prev.map((l) =>
                          l.productId === line.productId ? { ...l, qty: nextQty } : l,
                        ),
                      );
                    }}
                  />
                  <div className="w-28 text-left font-bold tabular-nums">
                    {formatCurrencyEgp(
                      Math.max(0, line.qty * line.baseUnitPrice - (line.discountAmount || 0)),
                    )}
                  </div>
                  {isOwner ? (
                    <div className="flex items-center gap-1">
                      <label
                        htmlFor={`disc-${line.productId}`}
                        className="text-[11px] font-semibold text-muted-foreground"
                      >
                        خصم:
                      </label>
                      <Input
                        id={`disc-${line.productId}`}
                        type="number"
                        min={0}
                        max={line.qty * line.baseUnitPrice}
                        step="0.01"
                        className="h-8 w-20 text-xs tabular-nums"
                        value={line.discountAmount > 0 ? String(line.discountAmount) : ''}
                        placeholder="0"
                        onChange={(e) => {
                          const raw = Math.max(0, Number(e.target.value) || 0);
                          const capped = Math.min(line.qty * line.baseUnitPrice, raw);
                          setCart((prev) =>
                            prev.map((l) =>
                              l.productId === line.productId ? { ...l, discountAmount: capped } : l,
                            ),
                          );
                        }}
                      />
                    </div>
                  ) : null}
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
                  {paidAmountInput !== '' && Number(paidAmountInput) > subtotal ? (
                    <p className="mt-1 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      الباقي للعميل: {formatCurrencyEgp(Number(paidAmountInput) - subtotal)}
                    </p>
                  ) : null}
                </FormField>
                <div className="text-left">
                  {totalDiscount > 0 ? (
                    <div className="text-xs font-bold text-amber-600 tabular-nums dark:text-amber-400">
                      إجمالي الخصم: -{formatCurrencyEgp(totalDiscount)}
                    </div>
                  ) : null}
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

      <div className="space-y-4">
        {lastInvoiceMeta ? (
          <>
            <div className="flex flex-wrap justify-center gap-2 print:hidden">
              <Button
                size="sm"
                variant={!showStickerPreview ? 'default' : 'outline'}
                onClick={() => setShowStickerPreview(false)}
              >
                <ReceiptText className="h-4 w-4" />
                <span>فاتورة العميل (80mm)</span>
              </Button>
              <Button
                size="sm"
                variant={showStickerPreview ? 'default' : 'outline'}
                onClick={() => setShowStickerPreview(true)}
              >
                <Tag className="h-4 w-4" />
                <span>ملصق الجهاز المرتبط</span>
              </Button>
            </div>
            {showStickerPreview ? (
              <DeviceStickerLabel
                productName={
                  lastInvoiceMeta.firstProductName ?? lastInvoiceMeta.items[0]?.name ?? 'معدة'
                }
                productCode={lastInvoiceMeta.firstProductCode ?? lastInvoiceMeta.code}
                invoiceCode={lastInvoiceMeta.code}
                saleDate={lastInvoiceMeta.createdAt}
              />
            ) : (
              <StandardThermalReceipt
                docTitle="فاتورة مبيعات"
                docCode={lastInvoiceMeta.code}
                dateTime={lastInvoiceMeta.createdAt}
                customerName={lastInvoiceMeta.customerName}
                paymentMethodLabel={lastInvoiceMeta.paymentMethodLabel}
                items={lastInvoiceMeta.items}
                discountAmount={lastInvoiceMeta.discountAmount}
                totalAmount={lastInvoiceMeta.totalAmount}
                paidAmount={lastInvoiceMeta.paidAmount}
                remainingAmount={lastInvoiceMeta.remainingAmount}
                operatorName={lastInvoiceMeta.operatorName}
                operatorLabel="البائع"
              />
            )}
            <Button className="w-full print:hidden" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              <span>{showStickerPreview ? 'طباعة ملصق الجهاز' : 'طباعة الإيصال'}</span>
            </Button>
          </>
        ) : (
          <StandardThermalReceipt
            previewTitle="معاينة الإيصال الحراري القياسي (80mm)"
            docTitle="فاتورة مبيعات (معاينة)"
            docCode="INV-تلقائي"
            customerName={customerName || '—'}
            paymentMethodLabel={paymentLabelMap[paymentMethod]}
            items={
              cart.length > 0
                ? cart.map((l) => ({
                    name: l.descriptionAr,
                    qty: l.qty,
                    unitPrice: l.baseUnitPrice,
                    lineTotal: Math.max(
                      0,
                      l.qty * l.baseUnitPrice - (isOwner ? l.discountAmount : 0),
                    ),
                  }))
                : [{ name: 'أضف أصنافاً للسلة للمعاينة', qty: 0, unitPrice: 0, lineTotal: 0 }]
            }
            discountAmount={isOwner ? totalDiscount : 0}
            totalAmount={subtotal}
            operatorName={operatorName.trim() || currentUser?.displayNameAr || '—'}
            operatorLabel="البائع"
          />
        )}
      </div>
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
    discountAmount?: number;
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
  const [collectIdempotencyKey, setCollectIdempotencyKey] = React.useState(
    () => `col-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );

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
            idempotencyKey: collectIdempotencyKey,
          }),
        },
      ),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['sales-invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-customers'] });
      void queryClient.invalidateQueries({ queryKey: ['customer-invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['treasury-balances'] });
      onCollected(data.invoice);
      setCollectIdempotencyKey(`col-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      pushToast({
        title: data.messageAr,
        variant: 'success',
        impacts: [
          {
            area: 'حساب العميل',
            detail: `المتبقي بعد التحصيل: ${formatCurrencyEgp(data.invoice.remainingAmount)}`,
          },
          {
            area: 'الخزينة ومبيعات اليوم',
            detail: `تم توريد دفعة ${formatCurrencyEgp(Number(collectAmt || 0))}`,
          },
        ],
      });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر تحصيل الدفعة', description: err.message, variant: 'danger' });
    },
  });

  const receiptItems = (invoice.totals.lines ?? []).map((l) => ({
    name: l.descriptionAr,
    qty: l.qty,
    unitPrice: l.qty > 0 ? l.customerLineTotal / l.qty : l.customerLineTotal,
    lineTotal: l.customerLineTotal,
  }));

  return (
    <div className="space-y-4">
      <StandardThermalReceipt
        previewTitle={`إيصال ${invoice.sourceType === 'MAINTENANCE' ? 'صيانة' : 'بيع'} — ${invoice.code}`}
        docTitle={invoice.sourceType === 'MAINTENANCE' ? 'فاتورة صيانة' : 'فاتورة مبيعات'}
        docCode={invoice.code}
        customerName={invoice.customerName}
        items={
          receiptItems.length > 0
            ? receiptItems
            : [
                {
                  name: invoice.sourceType === 'MAINTENANCE' ? 'خدمة صيانة' : 'مبيعات',
                  qty: 1,
                  unitPrice: invoice.totals.customerPayable,
                  lineTotal: invoice.totals.customerPayable,
                },
              ]
        }
        totalAmount={invoice.totals.customerPayable}
        paidAmount={invoice.paidAmount}
        remainingAmount={invoice.remainingAmount}
      />

      <div className="flex gap-2 print:hidden">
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
      header: 'ملف العميل',
      align: 'center',
      cell: (r) => (
        <Button size="sm" variant="outline" onClick={() => setSelectedCustomer(r)}>
          فتح صفحة العميل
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

  // Dedicated Customer Detail Sub-Page
  if (selectedCustomer) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="outline"
            onClick={() => {
              setSelectedCustomer(null);
              setSelectedCustomerInvoice(null);
            }}
          >
            العودة لقائمة العملاء
          </Button>
          <Badge variant={selectedCustomer.remainingDebt > 0 ? 'warning' : 'success'}>
            {selectedCustomer.remainingDebt > 0
              ? `فلوس عند العميل: ${formatCurrencyEgp(selectedCustomer.remainingDebt)}`
              : 'الحساب خالص'}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <Card className={selectedCustomerInvoice ? 'xl:col-span-2' : 'xl:col-span-3'}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-2xl">
                <Users className="h-6 w-6 text-primary" />
                <span>{selectedCustomer.name}</span>
              </CardTitle>
              <CardDescription>
                رقم التليفون: <span dir="ltr">{selectedCustomer.phone || 'غير مسجل'}</span>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-border bg-background p-3">
                  <p className="text-xs text-muted-foreground">عدد الفواتير</p>
                  <p className="mt-1 text-xl font-black tabular-nums">
                    {selectedCustomer.invoiceCount}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-background p-3">
                  <p className="text-xs text-muted-foreground">إجمالي التعاملات</p>
                  <p className="mt-1 text-xl font-black tabular-nums">
                    {formatCurrencyEgp(selectedCustomer.totalSales)}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                  <p className="text-xs text-amber-700 dark:text-amber-300">المتبقي (آجل)</p>
                  <p className="mt-1 text-xl font-black text-amber-700 tabular-nums dark:text-amber-300">
                    {formatCurrencyEgp(selectedCustomer.remainingDebt)}
                  </p>
                </div>
              </div>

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
                  description="ستظهر هنا كل فاتورة بيع أو صيانة مسجلة باسم هذا العميل."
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
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <Users className="h-6 w-6 text-primary" />
            <span>العملاء وفلوس عند العملاء</span>
          </CardTitle>
          <CardDescription>
            اضغط &quot;فتح صفحة العميل&quot; لعرض بياناته وكل فواتير البيع والصيانة وحالة السداد.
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
    </div>
  );
}
