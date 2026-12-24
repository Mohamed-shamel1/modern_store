import * as React from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BarChart3, ClipboardCheck, FileSpreadsheet, Printer } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { A4PreviewFrame } from '@/components/shared/print-preview-frames';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest, getLocalApiBaseUrl } from '@/lib/api-client';
import { formatCurrencyEgp } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

interface StockBalanceForCount {
  productId: string;
  productNameAr: string;
  locationCode: string;
  onHandQty: number;
  availableQty: number;
}

export function StocktakingScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const [counts, setCounts] = React.useState<Record<string, string>>({});
  const [reasonAr, setReasonAr] = React.useState('مطابقة جرد فعلي');

  const balancesQuery = useQuery({
    queryKey: ['inventory-balances', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ balances: StockBalanceForCount[] }>('/inventory/balances', {
        token,
      });
      return data.balances;
    },
  });

  const approveMutation = useMutation({
    mutationFn: (row: StockBalanceForCount) => {
      const counted = Number(counts[`${row.productId}-${row.locationCode}`] ?? row.onHandQty);
      return apiRequest<{ approved: boolean; varianceQty: number }>('/reports/stocktake/approve', {
        method: 'POST',
        token,
        body: JSON.stringify({
          productNameAr: row.productNameAr,
          expectedQty: row.onHandQty,
          countedQty: counted,
          snapshotLastMovementAt: null,
          currentLastMovementAt: null,
          reasonAr,
        }),
      });
    },
    onSuccess: (data, row) => {
      pushToast({
        title: `تم اعتماد جرد "${row.productNameAr}"`,
        description: `الفرق المسجل: ${data.varianceQty}`,
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر اعتماد الجرد', description: err.message, variant: 'danger' });
    },
  });

  const columns: DataTableColumn<StockBalanceForCount>[] = [
    {
      key: 'name',
      header: 'الصنف',
      cell: (r) => <span className="font-bold">{r.productNameAr}</span>,
    },
    {
      key: 'expected',
      header: 'المتوقع بالنظام',
      align: 'center',
      cell: (r) => <span className="tabular-nums">{r.onHandQty}</span>,
    },
    {
      key: 'counted',
      header: 'العد الفعلي',
      align: 'center',
      cell: (r) => {
        const key = `${r.productId}-${r.locationCode}`;
        return (
          <Input
            type="number"
            min={0}
            step="any"
            className="mx-auto w-24 text-center"
            value={counts[key] ?? String(r.onHandQty)}
            onChange={(e) => setCounts((prev) => ({ ...prev, [key]: e.target.value }))}
          />
        );
      },
    },
    {
      key: 'diff',
      header: 'الفرق',
      align: 'center',
      cell: (r) => {
        const key = `${r.productId}-${r.locationCode}`;
        const counted = Number(counts[key] ?? r.onHandQty);
        const diff = Number((counted - r.onHandQty).toFixed(3));
        return (
          <Badge variant={diff === 0 ? 'success' : 'warning'} dir="ltr">
            {diff > 0 ? `+${diff}` : diff}
          </Badge>
        );
      },
    },
    {
      key: 'action',
      header: 'اعتماد',
      align: 'center',
      cell: (r) => (
        <Button
          size="sm"
          variant="outline"
          disabled={approveMutation.isPending}
          onClick={() => approveMutation.mutate(r)}
        >
          اعتماد الفرق
        </Button>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <ClipboardCheck className="h-6 w-6 text-primary" />
          <span>الجرد الفعلي والتسويات (OWNER فقط)</span>
        </CardTitle>
        <CardDescription>
          قارن الرصيد المتوقع بالعد الفعلي واحسب الفروق مع منع الاعتماد إذا حدثت حركات جديدة
          (FR-INV-04).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-w-md space-y-1">
          <label htmlFor="stk-reason" className="text-sm font-semibold">
            سبب تسوية الجرد
          </label>
          <Input
            id="stk-reason"
            value={reasonAr}
            onChange={(e) => setReasonAr(e.target.value)}
            placeholder="مثال: مطابقة جرد فعلي"
          />
        </div>
        {!token ? (
          <EmptyState
            icon={ClipboardCheck}
            title="سجّل الدخول بحساب صاحب المحل"
            description="اعتماد الجرد الفعلي متاح لـ OWNER فقط."
          />
        ) : balancesQuery.isLoading ? (
          <LoadingState label="جارٍ تحميل أرصدة الجرد..." />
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
            icon={ClipboardCheck}
            title="لا توجد أصناف لجردها بعد"
            description="أضف منتجات وأرصدة افتتاحية أولاً لبدء الجرد الفعلي."
          />
        )}
      </CardContent>
    </Card>
  );
}

interface LiveProfitResponse {
  invoiceCount: number;
  report: {
    netBaseRevenue: number;
    cogsFrozenIssueCost: number;
    grossProfit: number;
    operatingExpenses: number;
    netOperationalProfit: number;
  };
}

export function ReportsScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);

  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');

  const profitQuery = useQuery({
    queryKey: ['reports-live-profit', fromDate, toDate, token],
    enabled: Boolean(token),
    queryFn: () => {
      const qs = new URLSearchParams();
      if (fromDate) qs.set('from', fromDate);
      if (toDate) qs.set('to', toDate);
      const query = qs.toString() ? `?${qs.toString()}` : '';
      return apiRequest<LiveProfitResponse>(`/reports/live-profit${query}`, { token });
    },
  });

  const handleDownloadTemplate = async () => {
    if (!token) {
      pushToast({
        title: 'يتطلب تسجيل دخول صاحب المحل',
        description: 'افتح شاشة الدخول برمز PIN أولاً لتحميل قالب Excel.',
        variant: 'warning',
      });
      return;
    }
    const response = await fetch(`${getLocalApiBaseUrl()}/reports/export-template-xlsx`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return;
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modern-store-opening-template.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  const report = profitQuery.data?.report;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2.5">
              <BarChart3 className="h-6 w-6 text-primary" />
              <span>مركز التقارير التشغيلية (OWNER فقط)</span>
            </CardTitle>
            <CardDescription>
              أرقام حية من PostgreSQL بدون إنترنت — صافي الربح يحسب تكلفة البضاعة المباعة فقط بدون
              ازدواج حساب المشتريات (FR-REP-03).
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" variant="outline" onClick={() => void handleDownloadTemplate()}>
              <FileSpreadsheet className="h-5 w-5" />
              <span>تحميل قالب Excel</span>
            </Button>
            <Button size="lg" onClick={() => window.print()}>
              <Printer className="h-5 w-5" />
              <span>طباعة التقرير</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <label htmlFor="rep-from" className="text-sm font-semibold">
                من تاريخ
              </label>
              <Input
                id="rep-from"
                type="date"
                dir="ltr"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-44"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="rep-to" className="text-sm font-semibold">
                إلى تاريخ
              </label>
              <Input
                id="rep-to"
                type="date"
                dir="ltr"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-44"
              />
            </div>
          </div>

          <A4PreviewFrame
            title="تقرير الأرباح التشغيلية والملخص الدوري"
            subtitle={`عدد الفواتير المؤكدة: ${profitQuery.data?.invoiceCount ?? 0}`}
          >
            {!token ? (
              <p className="text-sm text-slate-700">
                سجّل الدخول بحساب صاحب المحل لعرض تقرير الأرباح الحي.
              </p>
            ) : profitQuery.isLoading ? (
              <LoadingState label="جارٍ احتساب الأرباح التشغيلية..." />
            ) : profitQuery.isError ? (
              <ErrorState
                title="تعذر تحميل التقرير"
                message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
                onRetry={() => void profitQuery.refetch()}
              />
            ) : report ? (
              <div className="space-y-3 text-sm">
                <div className="flex justify-between border-b border-slate-200 pb-2">
                  <span>صافي إيرادات المبيعات والصيانة (الأساسي)</span>
                  <span className="font-bold">{formatCurrencyEgp(report.netBaseRevenue)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-200 pb-2">
                  <span>تكلفة البضاعة المباعة (COGS مجمّدة)</span>
                  <span className="font-bold text-red-700">
                    - {formatCurrencyEgp(report.cogsFrozenIssueCost)}
                  </span>
                </div>
                <div className="flex justify-between border-b border-slate-300 pb-2 text-base font-bold">
                  <span>مجمل الربح</span>
                  <span>{formatCurrencyEgp(report.grossProfit)}</span>
                </div>
                <div className="flex justify-between border-b border-slate-200 pb-2">
                  <span>المصروفات التشغيلية (إيجار، كهرباء، نثريات...)</span>
                  <span className="font-bold text-red-700">
                    - {formatCurrencyEgp(report.operatingExpenses)}
                  </span>
                </div>
                <div className="flex justify-between rounded-lg bg-slate-100 p-3 text-lg font-extrabold">
                  <span>صافي الربح التشغيلي</span>
                  <span>{formatCurrencyEgp(report.netOperationalProfit)}</span>
                </div>
              </div>
            ) : null}
          </A4PreviewFrame>
        </CardContent>
      </Card>
    </div>
  );
}
