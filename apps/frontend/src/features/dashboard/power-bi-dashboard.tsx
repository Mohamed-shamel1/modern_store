import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  BarChart3,
  Clock,
  PieChart as PieChartIcon,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiRequest } from '@/lib/api-client';
import { formatCurrencyEgp } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import type { NavigationGroupKey } from '@/stores/ui-shell.store';

export interface DashboardAnalyticsResponse {
  analytics: {
    periodDays: number;
    kpis: {
      totalRevenue: number;
      totalSalesRevenue: number;
      totalMaintenanceRevenue: number;
      totalExpenses: number;
      netOperationalProfit: number;
      customerReceivables: number;
      supplierPayables: number;
      inventoryValuation: number;
      invoiceCount: number;
      lowStockCount: number;
      averageTransactionValue: number;
      grossMarginPct: number;
    };
    dailyTrend: Array<{
      date: string;
      sales: number;
      maintenance: number;
      grossProfit: number;
      expenses: number;
      profit: number;
    }>;
    sourceBreakdown: Array<{ name: string; value: number }>;
    profitWaterfall: Array<{ name: string; value: number; fill: string }>;
    arAging: Array<{ label: string; amount: number; count: number }>;
    expensesBreakdown: Array<{ name: string; value: number }>;
    employeePerformance: Array<{ name: string; sales: number; commissions: number }>;
    treasuryBreakdown: Array<{ code: string; name: string; balance: number }>;
    maintenanceByStatus: Array<{ status: string; label: string; count: number }>;
    topProducts: Array<{ nameAr: string; revenue: number; qty: number }>;
    lowStockItems: Array<{
      id: string;
      internalCode: string;
      nameAr: string;
      availableQty: number;
      minStockAlert: number;
    }>;
  };
}

const PIE_COLORS = ['#DC2626', '#2563EB', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'];
const PERIOD_OPTIONS = [
  { value: 7, label: 'آخر 7 أيام' },
  { value: 30, label: 'آخر 30 يوم' },
  { value: 90, label: 'آخر 90 يوم' },
] as const;

/**
 * Offline Power BI-style Analytics Dashboard (Recharts + live PostgreSQL).
 * Strictly OWNER-only (OD-03) — hides costs, profits, and sensitive financials from STAFF.
 */
export function PowerBiDashboard({
  onNavigate,
}: {
  onNavigate: (section: NavigationGroupKey, tab?: string) => void;
}): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const [days, setDays] = React.useState<7 | 30 | 90>(30);

  const analyticsQuery = useQuery({
    queryKey: ['dashboard-analytics', days, token],
    enabled: Boolean(token),
    queryFn: () =>
      apiRequest<DashboardAnalyticsResponse>(`/reports/dashboard-analytics?days=${days}`, {
        token,
      }),
    refetchInterval: 60_000,
  });

  if (!token) {
    return (
      <Card>
        <CardContent className="py-6">
          <EmptyState
            icon={BarChart3}
            title="لوحة التحليلات التنفيذية (OWNER فقط)"
            description="سجّل الدخول بحساب صاحب المحل لعرض الرسوم البيانية الحية للمبيعات والأرباح والخزينة والمخزون."
          />
        </CardContent>
      </Card>
    );
  }

  if (analyticsQuery.isLoading) {
    return <LoadingState label="جارٍ تحميل التحليلات والرسوم البيانية..." />;
  }

  if (analyticsQuery.isError || !analyticsQuery.data) {
    return (
      <ErrorState
        title="تعذر تحميل التحليلات"
        message="تأكد من تشغيل PostgreSQL والاتصال بالخادم المحلي."
        onRetry={() => void analyticsQuery.refetch()}
      />
    );
  }

  const {
    kpis,
    dailyTrend,
    sourceBreakdown,
    profitWaterfall,
    arAging,
    expensesBreakdown,
    employeePerformance,
    treasuryBreakdown,
    maintenanceByStatus,
    topProducts,
    lowStockItems,
  } = analyticsQuery.data.analytics;

  const hasTrendData = dailyTrend.some(
    (d) =>
      d.sales > 0 || d.maintenance > 0 || d.grossProfit !== 0 || d.expenses > 0 || d.profit !== 0,
  );
  const hasAgingDebt = arAging.some((b) => b.amount > 0);

  return (
    <div className="space-y-6">
      {/* Header & Time-Range Slicer */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-extrabold">
            <BarChart3 className="h-6 w-6 text-primary" />
            <span>ملخص شغل المحل (أرقام ورسوم واضحة)</span>
          </h2>
          <p className="text-sm text-muted-foreground">
            كل الأرقام دي محسوبة من شغلك الفعلي في المحل وبتشتغل بدون إنترنت
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl border border-border bg-card p-1">
          {PERIOD_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setDays(opt.value)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                days === opt.value
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-foreground hover:bg-muted'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Executive KPI Cards Row (including ATV & Gross Margin %) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>إجمالي فواتير البيع والصيانة (شامل أي عمولة بائع)</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatCurrencyEgp(kpis.totalRevenue)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            من {kpis.invoiceCount} فاتورة — بيع: {formatCurrencyEgp(kpis.totalSalesRevenue)} |
            صيانة: {formatCurrencyEgp(kpis.totalMaintenanceRevenue)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>اللي فضل في جيبك بعد البضاعة والمصاريف</CardDescription>
            <CardTitle
              className={`text-2xl tabular-nums ${
                kpis.netOperationalProfit >= 0 ? 'text-emerald-500' : 'text-red-500'
              }`}
            >
              {formatCurrencyEgp(kpis.netOperationalProfit)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            دفعت مصاريف (كهرباء/إيجار/نثريات): {formatCurrencyEgp(kpis.totalExpenses)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>الزبون الواحد بيدفع كام في المرة؟</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatCurrencyEgp(kpis.averageTransactionValue)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            بتكسب في كل 100 جنيه بيع حوالي:{' '}
            <span className="font-bold">{kpis.grossMarginPct} جنيه</span>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:border-amber-500/60"
          onClick={() => onNavigate('pos', 'credit')}
        >
          <CardHeader className="pb-2">
            <CardDescription>فلوسك اللي لسه بره عند العملاء (آجل) — اضغط</CardDescription>
            <CardTitle className="text-2xl tabular-nums text-amber-500">
              {formatCurrencyEgp(kpis.customerReceivables)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            وعليك فلوس للموردين: {formatCurrencyEgp(kpis.supplierPayables)}
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer transition-colors hover:border-primary/60"
          onClick={() => onNavigate('inventory', 'balances')}
        >
          <CardHeader className="pb-2">
            <CardDescription>ثمن البضاعة الموجودة في المحل دلوقتي</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatCurrencyEgp(kpis.inventoryValuation)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            أصناف قربت تخلص ومحتاجة شراء: {kpis.lowStockCount} صنف
          </CardContent>
        </Card>
      </div>

      {/* HERO 3-Bar-Per-Day Grouped Column Chart: Gross Profit | Expenses | Net Remaining */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <BarChart3 className="h-5 w-5 text-primary" />
            <span>مقارنة اليوم: مكسب اليوم / مصروفات اليوم / المتبقي لليوم</span>
          </CardTitle>
          <CardDescription>
            ثلاثة أعمدة متجاورة لكل يوم خلال آخر {days} يوم (مكسب اليوم قبل المصروفات، المصروفات،
            وصافي المتبقي)
          </CardDescription>
        </CardHeader>
        <CardContent>
          {hasTrendData ? (
            <div className="h-80 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyTrend} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <ReferenceLine y={0} stroke="#64748b" />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="grossProfit"
                    name="مكسب اليوم"
                    fill="#2563EB"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="expenses"
                    name="مصروفات اليوم"
                    fill="#DC2626"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="profit"
                    name="المتبقي لليوم (الصافي)"
                    fill="#10B981"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              icon={BarChart3}
              title="لا توجد بيانات يومية في هذه الفترة"
              description="ستظهر الأعمدة الثلاثة (المكسب، المصروفات، المتبقي) لكل يوم فور تسجيل عمليات."
            />
          )}
        </CardContent>
      </Card>

      {/* Main Trend Area Chart + Profit Waterfall Bridge */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <TrendingUp className="h-5 w-5 text-primary" />
              <span>تطور المبيعات والصيانة والربح اليومي</span>
            </CardTitle>
            <CardDescription>مقارنة يومية خلال آخر {days} يوم</CardDescription>
          </CardHeader>
          <CardContent>
            {hasTrendData ? (
              <div className="h-72 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailyTrend} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Area
                      type="monotone"
                      dataKey="sales"
                      name="مبيعات"
                      stroke="#DC2626"
                      fill="#DC2626"
                      fillOpacity={0.18}
                    />
                    <Area
                      type="monotone"
                      dataKey="maintenance"
                      name="صيانة"
                      stroke="#2563EB"
                      fill="#2563EB"
                      fillOpacity={0.18}
                    />
                    <Area
                      type="monotone"
                      dataKey="profit"
                      name="الصافي"
                      stroke="#10B981"
                      fill="#10B981"
                      fillOpacity={0.15}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={TrendingUp}
                title="لا توجد حركة مالية في هذه الفترة"
                description="ستظهر المنحنيات تلقائياً فور تأكيد فواتير بيع أو صيانة أو مصروفات."
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <BarChart3 className="h-5 w-5 text-primary" />
              <span>فلوسك راحت فين؟ (من البيع لحد صافي جيبك)</span>
            </CardTitle>
            <CardDescription>
              بيبدأ بكل الفلوس اللي دخلت، يطرح ثمن البضاعة، يطرح المصاريف، ويوريك اللي فضللك
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={profitWaterfall}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <ReferenceLine y={0} stroke="#64748b" />
                  <Tooltip />
                  <Bar dataKey="value" name="المبلغ (ج.م)" radius={[6, 6, 0, 0]}>
                    {profitWaterfall.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Revenue Donut + Expenses Donut + AR Aging */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <PieChartIcon className="h-5 w-5 text-primary" />
              <span>توزيع الإيرادات</span>
            </CardTitle>
            <CardDescription>نسبة المبيعات مقابل الصيانة</CardDescription>
          </CardHeader>
          <CardContent>
            {sourceBreakdown.length > 0 ? (
              <div className="h-60 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={sourceBreakdown}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={80}
                      paddingAngle={4}
                    >
                      {sourceBreakdown.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={PieChartIcon}
                title="لا توجد إيرادات بعد"
                description="ستظهر نسبة البيع والصيانة فور تأكيد أول فاتورة."
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <PieChartIcon className="h-5 w-5 text-primary" />
              <span>توزيع المصروفات</span>
            </CardTitle>
            <CardDescription>تصنيف المصروفات اليومية خلال الفترة</CardDescription>
          </CardHeader>
          <CardContent>
            {expensesBreakdown.length > 0 ? (
              <div className="h-60 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={expensesBreakdown}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={80}
                      paddingAngle={3}
                    >
                      {expensesBreakdown.map((entry, idx) => (
                        <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={PieChartIcon}
                title="لا توجد مصروفات مسجلة"
                description="ستظهر هنا فئات المصروفات عند تسجيلها."
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Clock className="h-5 w-5 text-amber-500" />
              <span>الآجل القديم عند العملاء — مين متأخر؟</span>
            </CardTitle>
            <CardDescription>
              يوريك الفلوس اللي لسه بره عدّى عليها كام يوم عشان تطالب بالقديم الأول
            </CardDescription>
          </CardHeader>
          <CardContent>
            {hasAgingDebt ? (
              <div className="h-60 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={arAging}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar
                      dataKey="amount"
                      name="المبلغ المتبقي (ج.م)"
                      fill="#F59E0B"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={Clock}
                title="لا توجد ديون آجلة متأخرة"
                description="كل الفواتير مسددة بالكامل."
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Treasury Bar + Top Products Bar + Maintenance Pipeline + Employee Performance */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Wallet className="h-5 w-5 text-primary" />
              <span>أرصدة الخزينة والمحافظ</span>
            </CardTitle>
            <CardDescription>درج النقدية منفصل عن فودافون كاش وإنستا باي</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-60 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={treasuryBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="balance" name="الرصيد (ج.م)" fill="#10B981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <BarChart3 className="h-5 w-5 text-primary" />
              <span>أعلى الأصناف مبيعاً</span>
            </CardTitle>
            <CardDescription>أفضل 6 أصناف حسب الإيراد</CardDescription>
          </CardHeader>
          <CardContent>
            {topProducts.length > 0 ? (
              <div className="h-60 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topProducts} layout="vertical" margin={{ left: 10, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="nameAr" type="category" width={90} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar
                      dataKey="revenue"
                      name="الإيراد (ج.م)"
                      fill="#DC2626"
                      radius={[0, 6, 6, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={BarChart3}
                title="لا توجد مبيعات أصناف بعد"
                description="ستظهر هنا أكثر الأصناف والخدمات مبيعاً."
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Wrench className="h-5 w-5 text-primary" />
              <span>الأجهزة واقفة فين في الورشة؟</span>
            </CardTitle>
            <CardDescription>
              لو في أجهزة كتير واقفة &quot;بانتظار قطع&quot; يبقى في نقص قطع غيار محتاج يتوفر
            </CardDescription>
          </CardHeader>
          <CardContent>
            {maintenanceByStatus.length > 0 ? (
              <div className="h-60 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={maintenanceByStatus}
                    layout="vertical"
                    margin={{ left: 10, right: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis dataKey="label" type="category" width={95} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="عدد الأجهزة" fill="#2563EB" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={Wrench}
                title="لا توجد أجهزة صيانة مسجلة"
                description="ستظهر حالات الأجهزة فور استلام أول جهاز للصيانة."
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5 text-primary" />
              <span>مين بيّع أكتر وليه عمولة؟</span>
            </CardTitle>
            <CardDescription>بيظهر لصاحب المحل بس عشان تقارن شغل الموظفين بسهولة</CardDescription>
          </CardHeader>
          <CardContent>
            {employeePerformance.length > 0 ? (
              <div className="h-60 w-full" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={employeePerformance}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar
                      dataKey="sales"
                      name="المبيعات (ج.م)"
                      fill="#2563EB"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="commissions"
                      name="العمولات (ج.م)"
                      fill="#F59E0B"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState
                icon={Users}
                title="لا توجد بيانات مبيعات موظفين بعد"
                description="ستظهر المقارنة فور تأكيد فواتير منسوبة للبائعين."
              />
            )}
          </CardContent>
        </Card>
      </div>

      {/* Low Stock Actionable Alert Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            <span>تنبيهات نواقص المخزون</span>
          </CardTitle>
          <CardDescription>الأصناف التي وصلت أو انخفضت عن حد التنبيه المحدد</CardDescription>
        </CardHeader>
        <CardContent>
          {lowStockItems.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
              {lowStockItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-background p-3"
                >
                  <div className="min-w-0">
                    <div className="truncate font-bold">{item.nameAr}</div>
                    <div className="font-mono text-xs text-muted-foreground" dir="ltr">
                      {item.internalCode}
                    </div>
                  </div>
                  <Badge variant={item.availableQty <= 0 ? 'danger' : 'warning'}>
                    {item.availableQty}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              لا توجد نواقص مخزون حالياً — كل الأصناف فوق حد التنبيه.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
