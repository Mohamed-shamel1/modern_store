import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Receipt, Wallet } from 'lucide-react';
import { EXPENSE_CATEGORIES } from '@modern-store/shared-types';
import { FormField } from '@/components/shared/form-field';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { apiRequest } from '@/lib/api-client';
import { formatCurrencyEgp } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

interface TreasuryResponse {
  balances: { CASH_MAIN: number; VODAFONE_CASH: number; INSTAPAY: number };
  activeShift: {
    id: string;
    status: 'OPEN' | 'CLOSED';
    openingCash: number;
    expectedCash: number;
  } | null;
}

export function TreasuryScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();
  const [openingCash, setOpeningCash] = React.useState('0');
  const [countedCash, setCountedCash] = React.useState('0');
  const [varianceReason, setVarianceReason] = React.useState('');

  const treasuryQuery = useQuery({
    queryKey: ['treasury-balances', token],
    enabled: Boolean(token),
    queryFn: () => apiRequest<TreasuryResponse>('/treasury/balances', { token }),
  });

  const openShiftMutation = useMutation({
    mutationFn: () =>
      apiRequest('/treasury/shifts/open', {
        method: 'POST',
        token,
        body: JSON.stringify({ openingCash: Number(openingCash) || 0 }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['treasury-balances'] });
      pushToast({
        title: 'تم فتح وردية الكاشير بنجاح',
        variant: 'success',
        impacts: [{ area: 'الخزينة', detail: 'أصبحت الوردية جاهزة لتسجيل المبيعات والتحصيلات' }],
      });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر فتح الوردية', description: err.message, variant: 'danger' });
    },
  });

  const closeShiftMutation = useMutation({
    mutationFn: () =>
      apiRequest('/treasury/shifts/close', {
        method: 'POST',
        token,
        body: JSON.stringify({
          countedCash: Number(countedCash) || 0,
          varianceReason: varianceReason || null,
        }),
      }),
    onSuccess: () => {
      setVarianceReason('');
      void queryClient.invalidateQueries({ queryKey: ['treasury-balances'] });
      pushToast({
        title: 'تم إغلاق الوردية وتسجيل الجرد بنجاح',
        variant: 'success',
        impacts: [
          { area: 'الوردية', detail: 'تم تثبيت رصيد الإغلاق وإغلاق اليومية بأمان' },
          { area: 'سجل الخزينة', detail: 'حُفظت الفروق إن وجدت في تقارير صاحب المحل' },
        ],
      });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر إغلاق الوردية', description: err.message, variant: 'danger' });
    },
  });

  const balances = treasuryQuery.data?.balances ?? {
    CASH_MAIN: 0,
    VODAFONE_CASH: 0,
    INSTAPAY: 0,
  };
  const activeShift = treasuryQuery.data?.activeShift ?? null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>درج النقدية الرئيسي</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatCurrencyEgp(balances.CASH_MAIN)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant={activeShift ? 'success' : 'neutral'}>
              {activeShift ? 'وردية مفتوحة' : 'لا توجد وردية مفتوحة'}
            </Badge>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>فودافون كاش (منفصل عن الدرج)</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatCurrencyEgp(balances.VODAFONE_CASH)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="info">محفظة إلكترونية</Badge>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>إنستا باي (منفصل عن الدرج)</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {formatCurrencyEgp(balances.INSTAPAY)}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="info">تحويل بنكي</Badge>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <Wallet className="h-6 w-6 text-primary" />
            <span>إدارة وردية درج النقدية (OWNER فقط)</span>
          </CardTitle>
          <CardDescription>
            التحصيلات الإلكترونية (فودافون كاش وإنستا باي) لا تدخل أبداً في جرد الدرج النقدي.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!activeShift ? (
            <div className="flex flex-wrap items-end gap-4">
              <FormField id="open-cash" label="رصيد بداية الوردية (ج.م)">
                <Input
                  id="open-cash"
                  type="number"
                  min={0}
                  value={openingCash}
                  onChange={(e) => setOpeningCash(e.target.value)}
                />
              </FormField>
              <Button
                size="lg"
                disabled={!token || openShiftMutation.isPending}
                onClick={() => openShiftMutation.mutate()}
              >
                فتح وردية جديدة
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-lg border border-border bg-background p-4">
                <div className="text-sm text-muted-foreground">المتوقع في الدرج</div>
                <div className="mt-1 text-xl font-extrabold tabular-nums">
                  {formatCurrencyEgp(activeShift.expectedCash)}
                </div>
              </div>
              <FormField id="counted-cash" label="الفعلي بعد الجرد (ج.م)" required>
                <Input
                  id="counted-cash"
                  type="number"
                  min={0}
                  value={countedCash}
                  onChange={(e) => setCountedCash(e.target.value)}
                />
              </FormField>
              <FormField id="var-reason" label="سبب العجز / الزيادة (عند وجود فرق)">
                <Input
                  id="var-reason"
                  value={varianceReason}
                  onChange={(e) => setVarianceReason(e.target.value)}
                  placeholder="مطلوب إذا اختلف الفعلي عن المتوقع"
                />
              </FormField>
              <div className="md:col-span-3 flex justify-end">
                <Button
                  size="lg"
                  disabled={!token || closeShiftMutation.isPending}
                  onClick={() => closeShiftMutation.mutate()}
                >
                  إغلاق الوردية واعتماد الجرد
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function ExpensesScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [accountCode, setAccountCode] = React.useState('CASH_MAIN');
  // M3: Start with empty category so nothing is accidentally misfiled as electricity
  const [categoryAr, setCategoryAr] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [descriptionAr, setDescriptionAr] = React.useState('');
  const [idempotencyKey, setIdempotencyKey] = React.useState(
    () => `exp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );

  const expenseMutation = useMutation({
    mutationFn: () =>
      apiRequest('/treasury/expenses', {
        method: 'POST',
        token,
        body: JSON.stringify({
          accountCode,
          categoryAr,
          amount: Number(amount),
          descriptionAr,
          idempotencyKey,
        }),
      }),
    onSuccess: () => {
      setCategoryAr('');
      setAmount('');
      setDescriptionAr('');
      setIdempotencyKey(`exp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
      void queryClient.invalidateQueries({ queryKey: ['treasury-balances'] });
      pushToast({
        title: 'تم تسجيل المصروف بنجاح',
        variant: 'success',
        impacts: [
          { area: 'الخزينة', detail: 'تم خصم قيمة المصروف من الحساب المختار' },
          { area: 'صافي الربح اليومي', detail: 'أُضيف المصروف إلى أعمدة مصروفات اليوم بالتقارير' },
        ],
      });
    },
    onError: (err: Error) => {
      pushToast({ title: 'تعذر تسجيل المصروف', description: err.message, variant: 'danger' });
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <Receipt className="h-6 w-6 text-primary" />
          <span>المصروفات اليومية (منفصلة عن مشتريات البضاعة)</span>
        </CardTitle>
        <CardDescription>
          إيجار، كهرباء، مواصلات، نثريات — تُخصم من صافي الربح التشغيلي بدون ازدواج حساب المشتريات
          (FR-REP-03).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs font-semibold text-amber-800 dark:text-amber-300">
          تنبيه مهم: لا تُسجّل مشتريات البضاعة أو قطع الغيار هنا حتى لا تُخصم من الربح مرتين — سجّلها من
          قسم <strong>المشتريات</strong>.
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <FormField id="exp-acc" label="الحساب">
            <Select
              id="exp-acc"
              value={accountCode}
              onChange={(e) => setAccountCode(e.target.value)}
              options={[
                { value: 'CASH_MAIN', label: 'درج النقدية الرئيسي' },
                { value: 'VODAFONE_CASH', label: 'فودافون كاش' },
                { value: 'INSTAPAY', label: 'إنستا باي' },
              ]}
            />
          </FormField>
          <FormField id="exp-cat" label="تصنيف المصروف" required>
            <Select
              id="exp-cat"
              value={categoryAr}
              onChange={(e) => setCategoryAr(e.target.value)}
              options={[
                { value: '', label: 'اختر التصنيف...' },
                ...EXPENSE_CATEGORIES.map((cat) => ({ value: cat, label: cat })),
              ]}
            />
          </FormField>
          <FormField id="exp-amt" label="المبلغ (ج.م)" required>
            <Input
              id="exp-amt"
              type="number"
              min={0}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </FormField>
          <FormField id="exp-desc" label="البيان" required>
            <Input
              id="exp-desc"
              value={descriptionAr}
              onChange={(e) => setDescriptionAr(e.target.value)}
              placeholder="مثال: فاتورة كهرباء الورشة"
            />
          </FormField>
        </div>
        <div className="flex justify-end">
          <Button
            size="lg"
            disabled={
              !token || !categoryAr || !amount || !descriptionAr || expenseMutation.isPending
            }
            onClick={() => expenseMutation.mutate()}
          >
            تسجيل المصروف
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
