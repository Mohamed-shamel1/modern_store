import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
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

interface ReturnRow {
  id: string;
  code: string;
  invoiceCode: string;
  customerName: string;
  refundCustomerAmt: number;
  reversedBaseAmt: number;
  reversedCommission: number;
  reasonAr: string;
  createdAt: string;
}

export function ReturnsScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [invoiceCode, setInvoiceCode] = React.useState('');
  const [returnQty, setReturnQty] = React.useState('1');
  const [condition, setCondition] = React.useState<'SALEABLE' | 'DAMAGED_QUARANTINE'>('SALEABLE');
  const [reasonAr, setReasonAr] = React.useState('');

  const returnsQuery = useQuery({
    queryKey: ['sales-returns', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ returns: ReturnRow[] }>('/returns', { token });
      return data.returns;
    },
  });

  const confirmMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ code: string; messageAr: string }>('/returns/db-confirm', {
        method: 'POST',
        token,
        body: JSON.stringify({
          originalInvoiceCode: invoiceCode,
          returnQty: Number(returnQty),
          condition,
          reasonAr,
        }),
      }),
    onSuccess: (data) => {
      setInvoiceCode('');
      setReasonAr('');
      void queryClient.invalidateQueries({ queryKey: ['sales-returns'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      pushToast({ title: `${data.messageAr} (${data.code})`, variant: 'success' });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر تسجيل المرتجع', description: err.message, variant: 'danger' });
    },
  });

  const columns: DataTableColumn<ReturnRow>[] = [
    {
      key: 'code',
      header: 'رقم المرتجع',
      cell: (r) => (
        <span className="font-mono font-bold" dir="ltr">
          {r.code}
        </span>
      ),
    },
    {
      key: 'inv',
      header: 'الفاتورة الأصلية',
      cell: (r) => (
        <span className="font-mono" dir="ltr">
          {r.invoiceCode}
        </span>
      ),
    },
    { key: 'cust', header: 'العميل', cell: (r) => r.customerName },
    {
      key: 'refund',
      header: 'المردود للعميل',
      align: 'left',
      cell: (r) => formatCurrencyEgp(r.refundCustomerAmt),
    },
    {
      key: 'comm',
      header: 'عكس العمولة',
      align: 'left',
      cell: (r) => <Badge variant="warning">{formatCurrencyEgp(r.reversedCommission)}</Badge>,
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <RotateCcw className="h-6 w-6 text-primary" />
            <span>تسجيل مرتجع مبيعات مرتبط (OWNER فقط)</span>
          </CardTitle>
          <CardDescription>
            يُتحقق من الكمية القابلة للإرجاع ويُعكس نصيب العمولة تلقائياً من لقطة الفاتورة الأصلية.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <FormField id="ret-inv" label="رقم الفاتورة" required>
              <Input
                id="ret-inv"
                dir="ltr"
                value={invoiceCode}
                onChange={(e) => setInvoiceCode(e.target.value)}
                placeholder="INV-000001"
              />
            </FormField>
            <FormField id="ret-qty" label="الكمية المرتجعة" required>
              <Input
                id="ret-qty"
                type="number"
                min={0.001}
                step="any"
                value={returnQty}
                onChange={(e) => setReturnQty(e.target.value)}
              />
            </FormField>
            <FormField id="ret-cond" label="حالة الصنف">
              <Select
                id="ret-cond"
                value={condition}
                onChange={(e) => setCondition(e.target.value as 'SALEABLE' | 'DAMAGED_QUARANTINE')}
                options={[
                  { value: 'SALEABLE', label: 'صالح للبيع (يعود للمخزون)' },
                  { value: 'DAMAGED_QUARANTINE', label: 'تالف (يُعزل ولا يُباع)' },
                ]}
              />
            </FormField>
            <FormField id="ret-reason" label="سبب المرتجع" required>
              <Input
                id="ret-reason"
                value={reasonAr}
                onChange={(e) => setReasonAr(e.target.value)}
                placeholder="مثال: مقاس غير مناسب"
              />
            </FormField>
          </div>
          <div className="flex justify-end">
            <Button
              size="lg"
              disabled={!token || !invoiceCode || !reasonAr || confirmMutation.isPending}
              onClick={() => confirmMutation.mutate()}
            >
              تأكيد المرتجع
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>سجل المرتجعات المؤكدة</CardTitle>
        </CardHeader>
        <CardContent>
          {!token ? (
            <EmptyState
              icon={RotateCcw}
              title="يلزم تسجيل الدخول بحساب صاحب المحل"
              description="تأكيد واستعراض المرتجعات متاح لـ OWNER فقط."
            />
          ) : returnsQuery.isLoading ? (
            <LoadingState label="جارٍ تحميل سجل المرتجعات..." />
          ) : returnsQuery.isError ? (
            <ErrorState
              title="تعذر تحميل المرتجعات"
              message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
              onRetry={() => void returnsQuery.refetch()}
            />
          ) : returnsQuery.data && returnsQuery.data.length > 0 ? (
            <DataTable columns={columns} data={returnsQuery.data} rowKey={(r) => r.id} />
          ) : (
            <EmptyState
              icon={RotateCcw}
              title="لا توجد مرتجعات مسجلة بعد"
              description="أي مرتجع مؤكد سيظهر هنا مرتبطاً بالفاتورة الأصلية."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
