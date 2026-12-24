import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Boxes, ShoppingBag, Truck } from 'lucide-react';
import type { ProductDto } from '@modern-store/shared-types';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { FormField } from '@/components/shared/form-field';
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

const MOVEMENT_TYPE_AR: Record<string, string> = {
  OPENING: 'رصيد بداية',
  PURCHASE_RECEIPT: 'شراء بضاعة',
  PURCHASE_RETURN: 'مرتجع لمورد',
  SALE_ISSUE: 'بيع للعميل',
  SALES_RETURN: 'مرتجع سليم',
  SALES_RETURN_QUARANTINE: 'مرتجع تالف (عزل)',
  ASSEMBLY_COMPONENT_ISSUE: 'صرف لتجميع جهاز',
  ASSEMBLY_OUTPUT_RECEIPT: 'استلام جهاز مجمّع',
  MAINTENANCE_PART_ISSUE: 'صرف قطعة لصيانة',
  MAINTENANCE_PART_RETURN: 'إرجاع قطعة من صيانة',
  STOCKTAKE_ADJUSTMENT: 'تسوية جرد',
  LOCATION_TRANSFER_OUT: 'تحويل لمكان آخر',
  LOCATION_TRANSFER_IN: 'استلام من مكان آخر',
};

const LOCATION_AR: Record<string, string> = {
  SHOWROOM: 'المعرض',
  WAREHOUSE: 'المخزن الرئيسي',
  WORKSHOP: 'الورشة',
};
interface BalanceRow {
  productId: string;
  productNameAr: string;
  locationCode: string;
  onHandQty: number;
  reservedQty: number;
  availableQty: number;
  mwaCost: number | null;
}

interface MovementRow {
  id: string;
  productId: string;
  movementType: string;
  qtyDelta: number;
  balanceAfter: number;
  unitCost: number;
  referenceCode: string;
  createdAt: string;
}

export function InventoryBalancesScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const role = useAuthStore((state) => state.user?.role ?? 'STAFF');

  const balancesQuery = useQuery({
    queryKey: ['inventory-balances', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ balances: BalanceRow[] }>('/inventory/balances', { token });
      return data.balances;
    },
  });

  const columns: DataTableColumn<BalanceRow>[] = [
    {
      key: 'name',
      header: 'الصنف',
      cell: (r) => <span className="font-bold">{r.productNameAr}</span>,
    },
    {
      key: 'loc',
      header: 'الموقع',
      align: 'center',
      cell: (r) => <Badge variant="neutral">{LOCATION_AR[r.locationCode] ?? r.locationCode}</Badge>,
    },
    {
      key: 'onHand',
      header: 'الفعلي',
      align: 'center',
      cell: (r) => <span className="tabular-nums">{r.onHandQty}</span>,
    },
    {
      key: 'reserved',
      header: 'المحجوز',
      align: 'center',
      cell: (r) => <span className="tabular-nums">{r.reservedQty}</span>,
    },
    {
      key: 'available',
      header: 'المتاح',
      align: 'center',
      cell: (r) => (
        <Badge variant={r.availableQty <= 0 ? 'danger' : 'success'}>{r.availableQty}</Badge>
      ),
    },
    ...(role === 'OWNER'
      ? [
          {
            key: 'mwa',
            header: 'متوسط التكلفة (MWA)',
            align: 'left' as const,
            cell: (r: BalanceRow) => (r.mwaCost !== null ? formatCurrencyEgp(r.mwaCost) : '—'),
          },
        ]
      : []),
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <Boxes className="h-6 w-6 text-primary" />
          <span>أرصدة المخزون حسب الموقع</span>
        </CardTitle>
        <CardDescription>
          المتاح = الفعلي ناقص المحجوز. يُمنع الرصيد السالب والتعديل المباشر للأرصدة (FR-INV-01).
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!token ? (
          <EmptyState
            icon={Boxes}
            title="سجّل الدخول لعرض الأرصدة"
            description="تظهر هنا أرصدة المعرض والمخزن الرئيسي وورشة الصيانة بعد تسجيل الدخول."
          />
        ) : balancesQuery.isLoading ? (
          <LoadingState label="جارٍ تحميل أرصدة المخزون..." />
        ) : balancesQuery.isError ? (
          <ErrorState
            title="تعذر تحميل أرصدة المخزون"
            message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
            onRetry={() => void balancesQuery.refetch()}
          />
        ) : balancesQuery.data && balancesQuery.data.length > 0 ? (
          <DataTable
            columns={columns}
            data={balancesQuery.data}
            rowKey={(r) => `${r.productId}-${r.locationCode}`}
          />
        ) : (
          <EmptyState
            icon={Boxes}
            title="لا توجد أرصدة مخزون مسجلة بعد"
            description="تظهر هنا أرصدة المعرض والمخزن الرئيسي وورشة الصيانة فور إدخال الرصيد الافتتاحي أو تسجيل فاتورة شراء."
          />
        )}
      </CardContent>
    </Card>
  );
}

export function InventoryMovementsScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);

  const movementsQuery = useQuery({
    queryKey: ['inventory-movements', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ movements: MovementRow[] }>('/inventory/movements', {
        token,
      });
      return data.movements;
    },
  });

  const columns: DataTableColumn<MovementRow>[] = [
    {
      key: 'ref',
      header: 'المرجع',
      cell: (r) => (
        <span className="font-mono text-sm" dir="ltr">
          {r.referenceCode || '—'}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'نوع الحركة',
      align: 'center',
      cell: (r) => (
        <Badge variant="info">{MOVEMENT_TYPE_AR[r.movementType] ?? r.movementType}</Badge>
      ),
    },
    {
      key: 'delta',
      header: 'التغير',
      align: 'center',
      cell: (r) => (
        <span
          className={r.qtyDelta >= 0 ? 'font-bold text-success' : 'font-bold text-destructive'}
          dir="ltr"
        >
          {r.qtyDelta >= 0 ? `+${r.qtyDelta}` : r.qtyDelta}
        </span>
      ),
    },
    {
      key: 'after',
      header: 'الرصيد بعد',
      align: 'center',
      cell: (r) => <span className="tabular-nums">{r.balanceAfter}</span>,
    },
    {
      key: 'cost',
      header: 'التكلفة المجمّدة',
      align: 'left',
      cell: (r) => formatCurrencyEgp(r.unitCost),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <ArrowLeftRight className="h-6 w-6 text-primary" />
          <span>سجل حركات المخزون (للقراءة فقط)</span>
        </CardTitle>
        <CardDescription>
          كل حركة (افتتاحي، شراء، بيع، تجميع، صيانة، مرتجع، جرد) موثّقة بتكلفة الوحدة المجمّدة.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!token ? (
          <EmptyState
            icon={ArrowLeftRight}
            title="سجّل الدخول بحساب صاحب المحل"
            description="دفتر حركات المخزون متاح لصاحب المحل فقط."
          />
        ) : movementsQuery.isLoading ? (
          <LoadingState label="جارٍ تحميل سجل الحركات..." />
        ) : movementsQuery.isError ? (
          <ErrorState
            title="تعذر تحميل سجل الحركات"
            message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
            onRetry={() => void movementsQuery.refetch()}
          />
        ) : movementsQuery.data && movementsQuery.data.length > 0 ? (
          <DataTable columns={columns} data={movementsQuery.data} rowKey={(r) => r.id} />
        ) : (
          <EmptyState
            icon={ArrowLeftRight}
            title="سجل الحركات فارغ حالياً"
            description="أي عملية توريد أو بيع أو صرف قطع غيار سيتم تسجيلها هنا تلقائياً بدون إمكانية الحذف أو التعديل."
          />
        )}
      </CardContent>
    </Card>
  );
}

interface PurchaseInvoiceSummaryRow {
  id: string;
  code: string;
  supplierName: string;
  locationCode: string;
  lineCount: number;
  landedCostAmount: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  createdAt: string;
}

export function PurchasesHistoryScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);

  const purchasesQuery = useQuery({
    queryKey: ['inventory-purchases', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ purchases: PurchaseInvoiceSummaryRow[] }>(
        '/inventory/purchases',
        { token },
      );
      return data.purchases;
    },
  });

  const columns: DataTableColumn<PurchaseInvoiceSummaryRow>[] = [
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
      key: 'supplier',
      header: 'المورد',
      cell: (r) => <span className="font-bold">{r.supplierName}</span>,
    },
    {
      key: 'date',
      header: 'التاريخ',
      cell: (r) => <span dir="ltr">{r.createdAt.slice(0, 10)}</span>,
    },
    {
      key: 'lines',
      header: 'الأصناف',
      align: 'center',
      cell: (r) => <span className="tabular-nums">{r.lineCount}</span>,
    },
    {
      key: 'total',
      header: 'الإجمالي',
      align: 'left',
      cell: (r) => formatCurrencyEgp(r.totalAmount),
    },
    { key: 'paid', header: 'المدفوع', align: 'left', cell: (r) => formatCurrencyEgp(r.paidAmount) },
    {
      key: 'rem',
      header: 'المتبقي للمورد',
      align: 'left',
      cell: (r) =>
        r.remainingAmount > 0 ? (
          <Badge variant="warning">{formatCurrencyEgp(r.remainingAmount)}</Badge>
        ) : (
          <Badge variant="success">خالص</Badge>
        ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <ShoppingBag className="h-6 w-6 text-primary" />
          <span>سجل فواتير الشراء المؤكدة</span>
        </CardTitle>
        <CardDescription>
          كل فواتير التوريد المستلمة من الموردين (للقراءة فقط). لإضافة فاتورة جديدة استخدم تبويب
          &quot;تسجيل فاتورة شراء&quot;.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!token ? (
          <EmptyState
            icon={ShoppingBag}
            title="سجّل الدخول بحساب صاحب المحل"
            description="عرض فواتير الشراء متاح لـ OWNER فقط."
          />
        ) : purchasesQuery.isLoading ? (
          <LoadingState label="جارٍ تحميل فواتير الشراء..." />
        ) : purchasesQuery.isError ? (
          <ErrorState
            title="تعذر تحميل فواتير الشراء"
            message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
            onRetry={() => void purchasesQuery.refetch()}
          />
        ) : purchasesQuery.data && purchasesQuery.data.length > 0 ? (
          <DataTable columns={columns} data={purchasesQuery.data} rowKey={(r) => r.id} />
        ) : (
          <EmptyState
            icon={ShoppingBag}
            title="لا توجد فواتير شراء مسجلة بعد"
            description="انتقل إلى تبويب تسجيل فاتورة شراء لاستلام أول توريد وتحديث المخزون."
          />
        )}
      </CardContent>
    </Card>
  );
}

export function PurchasesScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [supplierName, setSupplierName] = React.useState('');
  const [productId, setProductId] = React.useState('');
  const [qty, setQty] = React.useState('1');
  const [unitCost, setUnitCost] = React.useState('');
  const [landedCostAmount, setLandedCostAmount] = React.useState('0');
  const [paidAmount, setPaidAmount] = React.useState('0');

  const productsQuery = useQuery({
    queryKey: ['catalog-products', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ products: ProductDto[] }>('/catalog/products', { token });
      return data.products.filter((p) => p.productType !== 'SERVICE');
    },
  });

  const suppliersQuery = useQuery({
    queryKey: ['inventory-suppliers', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ suppliers: SupplierRow[] }>('/inventory/suppliers', {
        token,
      });
      return data.suppliers;
    },
  });

  const confirmMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ receipt: { code: string; totalAmount: number; remainingAmount: number } }>(
        '/inventory/purchases/confirm',
        {
          method: 'POST',
          token,
          body: JSON.stringify({
            idempotencyKey: `pur-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            supplierName: supplierName.trim(),
            locationCode: 'WAREHOUSE',
            landedCostAmount: Number(landedCostAmount) || 0,
            paidAmount: Number(paidAmount) || 0,
            lines: [
              {
                productId,
                qty: Number(qty),
                unitCost: Number(unitCost),
              },
            ],
          }),
        },
      ),
    onSuccess: (data) => {
      setQty('1');
      setUnitCost('');
      setLandedCostAmount('0');
      setPaidAmount('0');
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-movements'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-suppliers'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      pushToast({
        title: `تم استلام فاتورة الشراء ${data.receipt.code}`,
        description: `الإجمالي: ${formatCurrencyEgp(data.receipt.totalAmount)} — المتبقي للمورد: ${formatCurrencyEgp(data.receipt.remainingAmount)}`,
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر تأكيد فاتورة الشراء',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  const products = productsQuery.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <ShoppingBag className="h-6 w-6 text-primary" />
          <span>تسجيل فاتورة شراء واستلام بضاعة (OWNER فقط)</span>
        </CardTitle>
        <CardDescription>
          يتم تحديث المخزون وحساب متوسط التكلفة المرجّح (MWA) وتوزيع مصاريف النقل مرة واحدة فقط عند
          تأكيد الاستلام.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <FormField id="pur-sup" label="اسم المورد (اختر أو اكتب جديد)" required>
            <>
              <Input
                id="pur-sup"
                list="suppliers-datalist"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="اختر مورداً أو اكتب اسماً جديداً..."
              />
              <datalist id="suppliers-datalist">
                {(suppliersQuery.data ?? []).map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
            </>
          </FormField>
          <FormField id="pur-prod" label="الصنف" required>
            <Select
              id="pur-prod"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              options={[
                { value: '', label: 'اختر الصنف...' },
                ...products.map((p) => ({ value: p.id, label: `${p.nameAr} (${p.internalCode})` })),
              ]}
            />
          </FormField>
          <FormField id="pur-qty" label="الكمية" required>
            <Input
              id="pur-qty"
              type="number"
              min={0.001}
              step="any"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </FormField>
          <FormField id="pur-cost" label="سعر الشراء للوحدة (ج.م)" required>
            <Input
              id="pur-cost"
              type="number"
              min={0}
              step="0.01"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
            />
          </FormField>
          <FormField id="pur-landed" label="مصاريف نقل وشحن (اختياري)">
            <Input
              id="pur-landed"
              type="number"
              min={0}
              step="0.01"
              value={landedCostAmount}
              onChange={(e) => setLandedCostAmount(e.target.value)}
            />
          </FormField>
          <FormField id="pur-paid" label="المدفوع للمورد (ج.م)">
            <Input
              id="pur-paid"
              type="number"
              min={0}
              step="0.01"
              value={paidAmount}
              onChange={(e) => setPaidAmount(e.target.value)}
            />
          </FormField>
        </div>
        <div className="flex justify-end">
          <Button
            size="xl"
            disabled={
              !token ||
              supplierName.trim().length < 2 ||
              !productId ||
              Number(qty) <= 0 ||
              unitCost === '' ||
              confirmMutation.isPending
            }
            onClick={() => confirmMutation.mutate()}
          >
            {confirmMutation.isPending ? 'جارٍ الاستلام...' : 'تأكيد الاستلام وتحديث المخزون'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

interface SupplierRow {
  id: string;
  name: string;
  phone: string | null;
  totalPurchased: number;
  totalPaid: number;
  remainingBalance: number;
}

export function SuppliersScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');

  const suppliersQuery = useQuery({
    queryKey: ['inventory-suppliers', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ suppliers: SupplierRow[] }>('/inventory/suppliers', {
        token,
      });
      return data.suppliers;
    },
  });

  const addMutation = useMutation({
    mutationFn: () =>
      apiRequest('/inventory/suppliers', {
        method: 'POST',
        token,
        body: JSON.stringify({ name, phone: phone || null }),
      }),
    onSuccess: () => {
      setName('');
      setPhone('');
      void queryClient.invalidateQueries({ queryKey: ['inventory-suppliers'] });
      pushToast({ title: 'تم إضافة المورد بنجاح', variant: 'success' });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر إضافة المورد', description: err.message, variant: 'danger' });
    },
  });

  const columns: DataTableColumn<SupplierRow>[] = [
    { key: 'name', header: 'اسم المورد', cell: (r) => <span className="font-bold">{r.name}</span> },
    { key: 'phone', header: 'التليفون', cell: (r) => <span dir="ltr">{r.phone || '—'}</span> },
    {
      key: 'total',
      header: 'إجمالي المشتريات',
      align: 'left',
      cell: (r) => formatCurrencyEgp(r.totalPurchased),
    },
    { key: 'paid', header: 'المدفوع', align: 'left', cell: (r) => formatCurrencyEgp(r.totalPaid) },
    {
      key: 'rem',
      header: 'فلوس للمورد',
      align: 'left',
      cell: (r) =>
        r.remainingBalance > 0 ? (
          <Badge variant="warning">{formatCurrencyEgp(r.remainingBalance)}</Badge>
        ) : (
          <Badge variant="success">خالص</Badge>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <Truck className="h-6 w-6 text-primary" />
            <span>الموردون وفلوس للموردين</span>
          </CardTitle>
          <CardDescription>
            كشوف حسابات الموردين والدفعات الجزئية ومرتجعات الشراء مرتبطة بفواتيرها الأصلية.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <FormField id="sup-name" label="اسم المورد" required>
              <Input
                id="sup-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="اسم الشركة أو المورد..."
              />
            </FormField>
            <FormField id="sup-phone" label="رقم التليفون">
              <Input
                id="sup-phone"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
              />
            </FormField>
            <div className="flex items-end">
              <Button
                size="lg"
                disabled={!token || name.trim().length < 2 || addMutation.isPending}
                onClick={() => addMutation.mutate()}
              >
                إضافة مورد جديد
              </Button>
            </div>
          </div>

          {!token ? (
            <EmptyState
              icon={Truck}
              title="سجّل الدخول بحساب صاحب المحل"
              description="إدارة الموردين ومديونياتهم متاحة لـ OWNER فقط."
            />
          ) : suppliersQuery.isLoading ? (
            <LoadingState label="جارٍ تحميل الموردين..." />
          ) : suppliersQuery.isError ? (
            <ErrorState
              title="تعذر تحميل الموردين"
              message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
              onRetry={() => void suppliersQuery.refetch()}
            />
          ) : suppliersQuery.data && suppliersQuery.data.length > 0 ? (
            <DataTable columns={columns} data={suppliersQuery.data} rowKey={(r) => r.id} />
          ) : (
            <EmptyState
              icon={Truck}
              title="لا يوجد موردون مسجلون بعد"
              description="أضف الموردين لمتابعة فواتير التوريد والدفعات والأرصدة المتبقية."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
