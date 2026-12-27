import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, CheckCircle2, ClipboardCheck, FileSpreadsheet, Printer } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { NumberStepper } from '@/components/shared/number-stepper';
import { A4PreviewFrame, formatCairoDateTime } from '@/components/shared/print-preview-frames';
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

interface ApprovedAdjustmentLog {
  id: string;
  productNameAr: string;
  locationCode: string;
  beforeQty: number;
  afterQty: number;
  varianceQty: number;
  reasonAr: string;
  at: string;
}

const LOCATION_LABELS: Record<string, string> = {
  SHOWROOM: 'المعرض',
  WAREHOUSE: 'المخزن الرئيسي',
  WORKSHOP: 'الورشة',
};

export function StocktakingScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();
  const [counts, setCounts] = React.useState<Record<string, number>>({});
  const [reasonAr, setReasonAr] = React.useState('مطابقة جرد فعلي');
  const [impactLog, setImpactLog] = React.useState<ApprovedAdjustmentLog[]>([]);
  // L3: One stable idempotencyKey per stocktake count sheet so retries never double-apply variance
  const [sheetKey, setSheetKey] = React.useState(
    () => `stk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  );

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

  const rows = React.useMemo(() => balancesQuery.data ?? [], [balancesQuery.data]);
  const summary = React.useMemo(() => {
    let changedItems = 0;
    let totalSurplus = 0;
    let totalShortage = 0;
    rows.forEach((r) => {
      const key = `${r.productId}-${r.locationCode}`;
      const counted = counts[key] ?? r.onHandQty;
      const diff = Number((counted - r.onHandQty).toFixed(3));
      if (diff !== 0) {
        changedItems += 1;
        if (diff > 0) totalSurplus += diff;
        else totalShortage += Math.abs(diff);
      }
    });
    return { changedItems, totalSurplus, totalShortage };
  }, [rows, counts]);

  const approveMutation = useMutation({
    mutationFn: (row: StockBalanceForCount) => {
      const key = `${row.productId}-${row.locationCode}`;
      const counted = counts[key] ?? row.onHandQty;
      return apiRequest<{
        approved: boolean;
        persisted?: boolean;
        sessionCode?: string;
        varianceQty: number;
        balanceBefore?: number;
        balanceAfter?: number;
      }>('/reports/stocktake/approve', {
        method: 'POST',
        token,
        body: JSON.stringify({
          productId: row.productId,
          locationCode: row.locationCode,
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
      const key = `${row.productId}-${row.locationCode}`;
      const counted = counts[key] ?? row.onHandQty;
      const beforeQty = data.balanceBefore ?? row.onHandQty;
      const afterQty = data.balanceAfter ?? counted;
      const entry: ApprovedAdjustmentLog = {
        id: data.sessionCode ?? `${key}-${Date.now()}`,
        productNameAr: row.productNameAr,
        locationCode: row.locationCode,
        beforeQty,
        afterQty,
        varianceQty: data.varianceQty,
        reasonAr,
        at: new Date().toISOString(),
      };
      setImpactLog((prev) => [entry, ...prev]);
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });

      pushToast({
        title: `تم اعتماد جرد "${row.productNameAr}"${data.sessionCode ? ` (${data.sessionCode})` : ''}`,
        description: `تم تعديل الرصيد من ${beforeQty} إلى ${afterQty}`,
        variant: 'success',
        impacts: [
          {
            area: 'رصيد المخزون',
            detail: `الموقع (${LOCATION_LABELS[row.locationCode] ?? row.locationCode}): ${beforeQty} ← ${afterQty}`,
          },
          {
            area: 'سجل الحركات',
            detail: `حركة تسوية جرد (${data.varianceQty > 0 ? `+${data.varianceQty}` : data.varianceQty}) بسبب: ${reasonAr}`,
          },
        ],
      });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر اعتماد الجرد', description: err.message, variant: 'danger' });
    },
  });

  const approveBatchMutation = useMutation({
    mutationFn: (batchLocation: string) => {
      const countedItems = rows
        .filter(
          (r) =>
            r.locationCode === batchLocation &&
            counts[`${r.productId}-${r.locationCode}`] !== undefined,
        )
        .map((r) => ({
          productId: r.productId,
          productNameAr: r.productNameAr,
          countedQty: counts[`${r.productId}-${r.locationCode}`]!,
        }));
      if (countedItems.length === 0) {
        return Promise.reject(
          new Error('أدخل العدد الفعلي لصنف واحد على الأقل قبل اعتماد جلسة الجرد'),
        );
      }
      return apiRequest<{
        approved: boolean;
        sessionCode: string;
        itemCount: number;
        items: Array<{
          productId: string;
          productNameAr: string;
          balanceBefore: number;
          balanceAfter: number;
          varianceQty: number;
        }>;
      }>('/reports/stocktake/approve-batch', {
        method: 'POST',
        token,
        body: JSON.stringify({
          idempotencyKey: `${sheetKey}-${batchLocation}`,
          locationCode: batchLocation,
          reasonAr,
          items: countedItems,
        }),
      });
    },
    onSuccess: (data, batchLocation) => {
      const at = new Date().toISOString();
      const entries: ApprovedAdjustmentLog[] = data.items.map((item) => ({
        id: `${data.sessionCode}-${item.productId}`,
        productNameAr: item.productNameAr,
        locationCode: batchLocation,
        beforeQty: item.balanceBefore,
        afterQty: item.balanceAfter,
        varianceQty: item.varianceQty,
        reasonAr,
        at,
      }));
      setImpactLog((prev) => [...entries, ...prev]);
      setSheetKey(`stk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      void queryClient.invalidateQueries({ queryKey: ['inventory-balances'] });
      void queryClient.invalidateQueries({ queryKey: ['catalog-products'] });
      pushToast({
        title: `تم اعتماد جلسة الجرد ${data.sessionCode}`,
        description: `تم حفظ ${data.itemCount} صنف في جلسة جرد واحدة.`,
        variant: 'success',
        impacts: [
          {
            area: 'جلسة الجرد',
            detail: `كود موحّد ${data.sessionCode} في ${LOCATION_LABELS[batchLocation] ?? batchLocation}`,
          },
          {
            area: 'المخزون',
            detail: 'تم تحديث كل الأرصدة ذات الفرق ذرياً مع فحص عدم وجود حركات متزامنة',
          },
        ],
      });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر اعتماد جلسة الجرد', description: err.message, variant: 'danger' });
    },
  });

  const columns: DataTableColumn<StockBalanceForCount>[] = [
    {
      key: 'name',
      header: 'الصنف والمكان',
      cell: (r) => (
        <div>
          <div className="font-bold">{r.productNameAr}</div>
          <div className="text-xs text-muted-foreground">
            {LOCATION_LABELS[r.locationCode] ?? r.locationCode}
          </div>
        </div>
      ),
    },
    {
      key: 'expected',
      header: 'المسجّل بالنظام',
      align: 'center',
      cell: (r) => <span className="font-bold tabular-nums">{r.onHandQty}</span>,
    },
    {
      key: 'counted',
      header: 'العد الفعلي',
      align: 'center',
      cell: (r) => {
        const key = `${r.productId}-${r.locationCode}`;
        const value = counts[key] ?? r.onHandQty;
        return (
          <NumberStepper
            size="sm"
            ariaLabel={`العد الفعلي لـ ${r.productNameAr}`}
            min={0}
            value={value}
            onChange={(next) => setCounts((prev) => ({ ...prev, [key]: next }))}
          />
        );
      },
    },
    {
      key: 'diff',
      header: 'الفرق (فائض / عجز)',
      align: 'center',
      cell: (r) => {
        const key = `${r.productId}-${r.locationCode}`;
        const counted = counts[key] ?? r.onHandQty;
        const diff = Number((counted - r.onHandQty).toFixed(3));
        if (diff === 0) {
          return <Badge variant="success">مطابق (0)</Badge>;
        }
        return (
          <Badge variant={diff > 0 ? 'info' : 'danger'} dir="ltr">
            {diff > 0 ? `+${diff} زيادة` : `${diff} عجز`}
          </Badge>
        );
      },
    },
    {
      key: 'action',
      header: 'اعتماد',
      align: 'center',
      cell: (r) => {
        const key = `${r.productId}-${r.locationCode}`;
        const counted = counts[key] ?? r.onHandQty;
        const hasDiff = counted !== r.onHandQty;
        return (
          <Button
            size="sm"
            variant={hasDiff ? 'default' : 'outline'}
            disabled={approveMutation.isPending}
            onClick={() => approveMutation.mutate(r)}
          >
            {hasDiff ? 'اعتماد الفرق' : 'تأكيد المطابقة'}
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <ClipboardCheck className="h-6 w-6 text-primary" />
            <span>الجرد الفعلي والتسويات (OWNER فقط)</span>
          </CardTitle>
          <CardDescription>
            عد البضاعة فعلياً واضغط + أو - لتعديل الرقم، وشوف الفرق فوراً قبل الاعتماد. عند الاعتماد
            يُعرض لك بالأسفل بيان كامل بكل أثر تم تسجيله في المخزون.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Live variance summary */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-background p-3">
              <p className="text-xs text-muted-foreground">أصناف بها فرق</p>
              <p className="text-2xl font-black tabular-nums">{summary.changedItems}</p>
            </div>
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3">
              <p className="text-xs text-sky-700 dark:text-sky-300">إجمالي الزيادة (فائض)</p>
              <p className="text-2xl font-black text-sky-700 tabular-nums dark:text-sky-300">
                +{summary.totalSurplus}
              </p>
            </div>
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3">
              <p className="text-xs text-red-700 dark:text-red-300">إجمالي النقص (عجز)</p>
              <p className="text-2xl font-black text-red-700 tabular-nums dark:text-red-300">
                -{summary.totalShortage}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="w-full max-w-md space-y-1">
              <label htmlFor="stk-reason" className="text-sm font-semibold">
                سبب تسوية الجرد
              </label>
              <Input
                id="stk-reason"
                value={reasonAr}
                onChange={(e) => setReasonAr(e.target.value)}
                placeholder="مثال: مطابقة جرد فعلي / تالف / خطأ عد"
              />
            </div>
            {rows.length > 0 && token ? (
              <div className="flex flex-wrap gap-2">
                {Array.from(new Set(rows.map((r) => r.locationCode))).map((locCode) => {
                  // L3: One approve button per location so multi-location counts never half-commit silently
                  const countedInLoc = rows.filter(
                    (r) =>
                      r.locationCode === locCode &&
                      counts[`${r.productId}-${r.locationCode}`] !== undefined,
                  ).length;
                  return (
                    <Button
                      key={locCode}
                      size="lg"
                      disabled={approveBatchMutation.isPending || countedInLoc === 0}
                      onClick={() => approveBatchMutation.mutate(locCode)}
                    >
                      <CheckCircle2 className="h-5 w-5" />
                      <span>
                        {approveBatchMutation.isPending
                          ? 'جارٍ اعتماد الجلسة...'
                          : `اعتماد جرد ${LOCATION_LABELS[locCode] ?? locCode} (${countedInLoc})`}
                      </span>
                    </Button>
                  );
                })}
              </div>
            ) : null}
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
          ) : rows.length > 0 ? (
            <DataTable
              columns={columns}
              data={rows}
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

      {/* Post-Approval Impact Log Panel */}
      {impactLog.length > 0 ? (
        <Card className="border-emerald-500/40 bg-emerald-500/5">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5" />
              <span>بيان آثار التسويات المعتمدة في هذه الجلسة</span>
            </CardTitle>
            <CardDescription>
              يوضح كل صنف تم اعتماده: الرصيد قبل ← بعد، الفرق المسجّل، وسبب التسوية.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {impactLog.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-3 text-sm"
              >
                <div>
                  <span className="font-bold">{entry.productNameAr}</span>{' '}
                  <span className="text-xs text-muted-foreground">
                    ({LOCATION_LABELS[entry.locationCode] ?? entry.locationCode})
                  </span>
                  <div className="text-xs text-muted-foreground">
                    السبب: {entry.reasonAr} • {formatCairoDateTime(entry.at)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs tabular-nums">
                    {entry.beforeQty} ← {entry.afterQty}
                  </span>
                  <Badge variant={entry.varianceQty === 0 ? 'success' : 'warning'} dir="ltr">
                    {entry.varianceQty > 0 ? `+${entry.varianceQty}` : entry.varianceQty}
                  </Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

interface LiveProfitSoldItem {
  invoiceCode: string;
  sourceType: 'POS_SALE' | 'MAINTENANCE';
  createdAt: string;
  customerName: string;
  descriptionAr: string;
  qtySold: number;
  returnedQty: number;
  netRevenue: number;
  frozenCost: number;
  lineProfit: number;
}

interface LiveProfitExpenseItem {
  categoryAr: string;
  descriptionAr: string;
  amount: number;
  expenseDate: string;
}

interface LiveProfitResponse {
  invoiceCount: number;
  commissionSurchargeTotal?: number;
  report: {
    netBaseRevenue: number;
    commissionSurcharge?: number;
    totalCustomerBilled?: number;
    cogsFrozenIssueCost: number;
    grossProfit: number;
    operatingExpenses: number;
    damagedCost?: number;
    netOperationalProfit: number;
  };
  soldItems?: LiveProfitSoldItem[];
  expensesBreakdown?: LiveProfitExpenseItem[];
}

type ReportPeriod = 'DAILY' | 'MONTHLY' | 'YEARLY' | 'CUSTOM';

function getPeriodDates(period: ReportPeriod): { from: string; to: string } {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const today = `${yyyy}-${mm}-${dd}`;
  if (period === 'DAILY') return { from: today, to: today };
  if (period === 'MONTHLY') return { from: `${yyyy}-${mm}-01`, to: today };
  if (period === 'YEARLY') return { from: `${yyyy}-01-01`, to: today };
  return { from: '', to: '' };
}

export function ReportsScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);

  const [period, setPeriod] = React.useState<ReportPeriod>('DAILY');
  const initialDates = React.useMemo(() => getPeriodDates('DAILY'), []);
  const [fromDate, setFromDate] = React.useState(initialDates.from);
  const [toDate, setToDate] = React.useState(initialDates.to);

  const handleSelectPeriod = (next: ReportPeriod) => {
    setPeriod(next);
    if (next !== 'CUSTOM') {
      const range = getPeriodDates(next);
      setFromDate(range.from);
      setToDate(range.to);
    }
  };

  const periodTitleMap: Record<ReportPeriod, string> = {
    DAILY: 'تقرير الجرد والأرباح اليومي',
    MONTHLY: 'تقرير الجرد والأرباح الشهري',
    YEARLY: 'تقرير الجرد والأرباح السنوي',
    CUSTOM: 'تقرير الجرد والأرباح (فترة مخصصة)',
  };

  const periodExplainMap: Record<ReportPeriod, { what: string; how: string; decision: string }> = {
    DAILY: {
      what: 'يجمع كل فواتير البيع والصيانة اللي اتأكدت النهارده بس.',
      how: 'بيحسب اللي دخل لك، يطرح تكلفة البضاعة اللي اتباعت النهارده فعلاً، وبعدين يطرح مصاريف النهارده (كهرباء، نثريات، إلخ).',
      decision: 'تراجع بيه الدرج آخر اليوم وتعرف كسبت كام صافي النهارده.',
    },
    MONTHLY: {
      what: 'ملخص شامل لكل شغل الشهر الحالي من يوم 1 لحد النهارده.',
      how: 'بيضم كل المبيعات والصيانة والمصاريف المسجّلة خلال الشهر بدون ما يحسب مشتريات البضاعة مرتين (بتتحسب فقط لما تتباع).',
      decision: 'تقارن بيه الإيجار والرواتب والمصاريف الثابتة مع مكسب المحل في الشهر.',
    },
    YEARLY: {
      what: 'صورة كاملة لأداء المحل خلال السنة الحالية من أول يناير لحد النهارده.',
      how: 'يجمع صافي الإيرادات وتكلفة البضاعة المباعة والمصروفات طوال السنة عشان تشوف إجمالي مكسبك الحقيقي.',
      decision: 'تخطط بيه لتوسيع المحل، شراء بضاعة، أو معرفة هل السنة أفضل من اللي قبلها.',
    },
    CUSTOM: {
      what: 'تقرير مخصص لأي فترتين تاريخ إنت تختارهم بنفسك.',
      how: 'يطبّق نفس معادلة الربح (اللي دخل − تكلفة اللي اتباع − المصاريف) على المدة المحددة فقط.',
      decision: 'مفيد لمراجعة موسم معين أو تصفية حساب مع شريك.',
    },
  };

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
              <span>مركز التقارير والجرد الدوري (OWNER فقط)</span>
            </CardTitle>
            <CardDescription>
              اختر جرد يومي أو شهري أو سنوي — الأرقام حية من PostgreSQL وصافي الربح يحسب تكلفة
              البضاعة المباعة فقط بدون ازدواج حساب المشتريات (FR-REP-03).
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" variant="outline" onClick={() => void handleDownloadTemplate()}>
              <FileSpreadsheet className="h-5 w-5" />
              <span>تحميل قالب Excel</span>
            </Button>
            <Button size="lg" onClick={() => window.print()}>
              <Printer className="h-5 w-5" />
              <span>طباعة التقرير (A4)</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Quick Daily / Monthly / Yearly Period Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: 'DAILY', label: 'جرد يومي' },
                { key: 'MONTHLY', label: 'جرد شهري' },
                { key: 'YEARLY', label: 'جرد سنوي' },
                { key: 'CUSTOM', label: 'فترة مخصصة' },
              ] as Array<{ key: ReportPeriod; label: string }>
            ).map((opt) => (
              <Button
                key={opt.key}
                type="button"
                variant={period === opt.key ? 'default' : 'outline'}
                onClick={() => handleSelectPeriod(opt.key)}
              >
                {opt.label}
              </Button>
            ))}
          </div>

          {/* Plain-Arabic Explanation of the Selected Stocktake Period */}
          <div className="space-y-1.5 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
            <p className="font-bold text-primary">إزاي تقرأ {periodTitleMap[period]}؟</p>
            <p className="text-foreground/90">
              <span className="font-bold">• بيعرض إيه؟ </span>
              {periodExplainMap[period].what}
            </p>
            <p className="text-foreground/90">
              <span className="font-bold">• بيتحسب إزاي؟ </span>
              {periodExplainMap[period].how}
            </p>
            <p className="text-foreground/90">
              <span className="font-bold">• يفيدك في إيه؟ </span>
              {periodExplainMap[period].decision}
            </p>
          </div>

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
                onChange={(e) => {
                  setPeriod('CUSTOM');
                  setFromDate(e.target.value);
                }}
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
                onChange={(e) => {
                  setPeriod('CUSTOM');
                  setToDate(e.target.value);
                }}
                className="w-44"
              />
            </div>
          </div>

          <A4PreviewFrame
            title={periodTitleMap[period]}
            subtitle={`الفترة: ${fromDate || 'البداية'} ← ${toDate || 'اليوم'} • عدد الفواتير المؤكدة: ${profitQuery.data?.invoiceCount ?? 0}`}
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
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg border border-slate-300 bg-slate-50 p-3">
                    <p className="text-xs text-slate-600">كل اللي دخل (بيع + صيانة)</p>
                    <p className="mt-1 text-lg font-black tabular-nums">
                      {formatCurrencyEgp(report.netBaseRevenue)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-300 bg-slate-50 p-3">
                    <p className="text-xs text-slate-600">تكلفة البضاعة + المصاريف</p>
                    <p className="mt-1 text-lg font-black text-red-700 tabular-nums">
                      {formatCurrencyEgp(report.cogsFrozenIssueCost + report.operatingExpenses)}
                    </p>
                  </div>
                  <div className="rounded-lg border-2 border-emerald-600 bg-emerald-50 p-3">
                    <p className="text-xs text-emerald-800">صافي المكسب المتبقي</p>
                    <p className="mt-1 text-lg font-black text-emerald-800 tabular-nums">
                      {formatCurrencyEgp(report.netOperationalProfit)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  <div className="flex justify-between gap-2 border-b border-slate-200 pb-2">
                    <div>
                      <div className="font-semibold">صافي إيرادات المبيعات والصيانة (الأساسي)</div>
                      <div className="text-[11px] text-slate-500">
                        كل الفلوس اللي دخلت من فواتير البيع والصيانة المؤكدة (بعد المرتجعات).
                      </div>
                    </div>
                    <span className="shrink-0 font-bold">
                      {formatCurrencyEgp(report.netBaseRevenue)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-slate-200 pb-2">
                    <div>
                      <div className="font-semibold">تكلفة البضاعة المباعة (COGS مجمّدة)</div>
                      <div className="text-[11px] text-slate-500">
                        ثمن البضاعة وقطع الغيار اللي اتباعت أو اتركبت فعلاً — البضاعة اللي لسه في
                        المخزن مش بتتخصم هنا.
                      </div>
                    </div>
                    <span className="shrink-0 font-bold text-red-700">
                      - {formatCurrencyEgp(report.cogsFrozenIssueCost)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-slate-300 pb-2 text-base font-bold">
                    <div>
                      <div>مجمل الربح</div>
                      <div className="text-[11px] font-normal text-slate-500">
                        مكسب البيع والصيانة قبل ما تشيل مصاريف المحل.
                      </div>
                    </div>
                    <span className="shrink-0">{formatCurrencyEgp(report.grossProfit)}</span>
                  </div>
                  <div className="flex justify-between gap-2 border-b border-slate-200 pb-2">
                    <div>
                      <div className="font-semibold">
                        المصروفات التشغيلية (إيجار، كهرباء، نثريات...)
                      </div>
                      <div className="text-[11px] text-slate-500">
                        كل الفلوس اللي طلعت من الخزينة كمصاريف خلال الفترة دي.
                      </div>
                    </div>
                    <span className="shrink-0 font-bold text-red-700">
                      - {formatCurrencyEgp(report.operatingExpenses)}
                    </span>
                  </div>
                  {(report.damagedCost ?? 0) > 0 ? (
                    <div className="flex justify-between gap-2 border-b border-slate-200 pb-2">
                      <div>
                        <div className="font-semibold">تكلفة بضاعة تالفة (مرتجعات معزولة)</div>
                        <div className="text-[11px] text-slate-500">
                          تكلفة الأصناف اللي رجعت تالفة واتعزلت ومش هتتباع تاني (محسوبة بدون خصم
                          مزدوج من الخزينة).
                        </div>
                      </div>
                      <span className="shrink-0 font-bold text-red-700">
                        - {formatCurrencyEgp(report.damagedCost!)}
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-2 rounded-lg bg-slate-100 p-3 text-lg font-extrabold">
                    <div>
                      <div>صافي الربح التشغيلي</div>
                      <div className="text-[11px] font-normal text-slate-600">
                        المبلغ الحقيقي اللي فضل في جيبك بعد البضاعة والمصاريف.
                      </div>
                    </div>
                    <span className="shrink-0">
                      {formatCurrencyEgp(report.netOperationalProfit)}
                    </span>
                  </div>
                  {(profitQuery.data?.commissionSurchargeTotal ?? 0) > 0 ? (
                    <div className="flex flex-wrap justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                      <span>
                        عمولة بائعين مستحقة (مُحصّلة من العميل فوق الإيراد الأساسي — إجمالي الفواتير:{' '}
                        {formatCurrencyEgp(
                          report.totalCustomerBilled ??
                            report.netBaseRevenue + profitQuery.data!.commissionSurchargeTotal!,
                        )}
                        )
                      </span>
                      <span className="shrink-0 tabular-nums">
                        {formatCurrencyEgp(profitQuery.data!.commissionSurchargeTotal!)}
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Itemized Sold Goods & Maintenance Breakdown */}
                <div className="space-y-2 border-t-2 border-slate-300 pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-slate-900">
                      تفاصيل البضاعة المباعة والصيانة (مصدر كل جنيه دخل)
                    </h3>
                    <span className="text-xs text-slate-600">
                      عدد البنود: {profitQuery.data?.soldItems?.length ?? 0}
                    </span>
                  </div>
                  {(profitQuery.data?.soldItems?.length ?? 0) === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-600">
                      لا توجد أصناف مباعة أو خدمات صيانة مؤكدة في هذه الفترة.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-slate-300">
                      <table className="w-full border-collapse text-right text-xs">
                        <thead className="bg-slate-100 text-slate-800">
                          <tr>
                            <th className="border-b border-slate-300 px-2 py-2 font-bold">
                              الفاتورة
                            </th>
                            <th className="border-b border-slate-300 px-2 py-2 font-bold">
                              العميل
                            </th>
                            <th className="border-b border-slate-300 px-2 py-2 font-bold">
                              الصنف / الخدمة
                            </th>
                            <th className="border-b border-slate-300 px-2 py-2 text-center font-bold">
                              الكمية
                            </th>
                            <th className="border-b border-slate-300 px-2 py-2 text-left font-bold">
                              البيع
                            </th>
                            <th className="border-b border-slate-300 px-2 py-2 text-left font-bold">
                              التكلفة
                            </th>
                            <th className="border-b border-slate-300 px-2 py-2 text-left font-bold">
                              المكسب
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {profitQuery.data!.soldItems!.map((item, idx) => (
                            <tr key={`${item.invoiceCode}-${item.descriptionAr}-${idx}`}>
                              <td className="px-2 py-1.5 font-mono text-[11px]" dir="ltr">
                                {item.invoiceCode}
                                {item.sourceType === 'MAINTENANCE' ? ' (صيانة)' : ''}
                              </td>
                              <td className="px-2 py-1.5">{item.customerName}</td>
                              <td className="px-2 py-1.5 font-semibold">{item.descriptionAr}</td>
                              <td className="px-2 py-1.5 text-center tabular-nums">
                                {item.qtySold}
                                {item.returnedQty > 0 ? ` (مرتجع ${item.returnedQty})` : ''}
                              </td>
                              <td className="px-2 py-1.5 text-left tabular-nums">
                                {formatCurrencyEgp(item.netRevenue)}
                              </td>
                              <td className="px-2 py-1.5 text-left text-red-700 tabular-nums">
                                {formatCurrencyEgp(item.frozenCost)}
                              </td>
                              <td className="px-2 py-1.5 text-left font-bold text-emerald-800 tabular-nums">
                                {formatCurrencyEgp(item.lineProfit)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Itemized Operating Expenses Breakdown */}
                {(profitQuery.data?.expensesBreakdown?.length ?? 0) > 0 ? (
                  <div className="space-y-2 border-t border-slate-300 pt-3">
                    <h3 className="text-sm font-black text-slate-900">
                      تفاصيل المصروفات التشغيلية (فين راحت المصاريف)
                    </h3>
                    <div className="overflow-x-auto rounded-lg border border-slate-300">
                      <table className="w-full border-collapse text-right text-xs">
                        <thead className="bg-slate-100 text-slate-800">
                          <tr>
                            <th className="border-b border-slate-300 px-2 py-1.5 font-bold">
                              التاريخ
                            </th>
                            <th className="border-b border-slate-300 px-2 py-1.5 font-bold">
                              التصنيف
                            </th>
                            <th className="border-b border-slate-300 px-2 py-1.5 font-bold">
                              الوصف
                            </th>
                            <th className="border-b border-slate-300 px-2 py-1.5 text-left font-bold">
                              المبلغ
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {profitQuery.data!.expensesBreakdown!.map((exp, idx) => (
                            <tr key={`${exp.expenseDate}-${exp.descriptionAr}-${idx}`}>
                              <td className="px-2 py-1.5 tabular-nums">
                                {exp.expenseDate.slice(0, 10)}
                              </td>
                              <td className="px-2 py-1.5 font-semibold">{exp.categoryAr}</td>
                              <td className="px-2 py-1.5">{exp.descriptionAr}</td>
                              <td className="px-2 py-1.5 text-left font-bold text-red-700 tabular-nums">
                                {formatCurrencyEgp(exp.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </A4PreviewFrame>
        </CardContent>
      </Card>
    </div>
  );
}
