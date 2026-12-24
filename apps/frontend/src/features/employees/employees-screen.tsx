import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, UserPlus, Users, X } from 'lucide-react';
import type { EmployeeDto } from '@modern-store/shared-types';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { FormField } from '@/components/shared/form-field';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

/**
 * Screen #23: Employees directory (OWNER-only).
 * Explicitly distinguishes Employee records (sellers/technicians) from optional PIN login accounts.
 */
export function EmployeesScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const openLockScreen = useAuthStore((state) => state.openLockScreen);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [showAddForm, setShowAddForm] = React.useState(false);
  const [fullName, setFullName] = React.useState('');
  const [jobTitleAr, setJobTitleAr] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [commissionRatePct, setCommissionRatePct] = React.useState('0');

  const employeesQuery = useQuery({
    queryKey: ['employees', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ employees: EmployeeDto[] }>('/employees', { token });
      return data.employees;
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ employee: EmployeeDto }>('/employees', {
        method: 'POST',
        token,
        body: JSON.stringify({
          fullName: fullName.trim(),
          jobTitleAr: jobTitleAr.trim() || null,
          phone: phone.trim() || null,
          commissionRatePct: Number(commissionRatePct) || 0,
        }),
      }),
    onSuccess: (data) => {
      setFullName('');
      setJobTitleAr('');
      setPhone('');
      setCommissionRatePct('0');
      setShowAddForm(false);
      void queryClient.invalidateQueries({ queryKey: ['employees'] });
      pushToast({
        title: `تم إضافة الموظف: ${data.employee.fullName}`,
        description: 'تم الحفظ في قاعدة بيانات PostgreSQL بنجاح.',
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر إضافة الموظف',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  const columns: DataTableColumn<EmployeeDto>[] = [
    {
      key: 'name',
      header: 'اسم الموظف',
      cell: (row) => (
        <div>
          <div className="font-bold">{row.fullName}</div>
          {row.jobTitleAr ? (
            <div className="text-xs text-muted-foreground">{row.jobTitleAr}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'commission',
      header: 'نسبة العمولة',
      align: 'center',
      cell: (row) => <span className="font-semibold tabular-nums">{row.commissionRatePct}%</span>,
    },
    {
      key: 'login',
      header: 'حساب دخول (PIN)',
      align: 'center',
      cell: (row) =>
        row.hasLoginAccount && row.loginAccount ? (
          <Badge variant={row.loginAccount.role === 'OWNER' ? 'info' : 'neutral'}>
            <KeyRound className="h-3.5 w-3.5" />
            <span>{row.loginAccount.role === 'OWNER' ? 'صاحب المحل' : 'موظف تشغيل'}</span>
          </Badge>
        ) : (
          <span className="text-sm text-muted-foreground">بدون حساب دخول</span>
        ),
    },
    {
      key: 'status',
      header: 'الحالة',
      align: 'center',
      cell: (row) => (
        <Badge variant={row.isActive ? 'success' : 'danger'}>
          {row.isActive ? 'نشط' : 'موقوف'}
        </Badge>
      ),
    },
  ];

  if (!token) {
    return (
      <EmptyState
        icon={Users}
        title="سجّل دخول صاحب المحل لعرض الموظفين"
        description="إدارة الموظفين ونسب العمولات وحسابات الدخول متاحة لحساب صاحب المحل (OWNER) فقط بعد تشغيل قاعدة البيانات المحلية."
        actionLabel="فتح شاشة الدخول برمز PIN"
        onAction={openLockScreen}
      />
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2.5">
            <Users className="h-6 w-6 text-primary" />
            <span>الموظفون وحسابات الدخول والعمولات</span>
          </CardTitle>
          <CardDescription>
            يمكنك إضافة فني أو بيّاع بالاسم فقط (للفواتير والصيانة) بدون إنشاء رمز دخول له.
          </CardDescription>
        </div>
        <Button size="lg" onClick={() => setShowAddForm((prev) => !prev)}>
          {showAddForm ? <X className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
          <span>{showAddForm ? 'إلغاء' : 'إضافة موظف'}</span>
        </Button>
      </CardHeader>

      <CardContent className="space-y-5">
        {showAddForm ? (
          <form
            className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-background p-4 md:grid-cols-2 lg:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <FormField id="emp-name" label="اسم الموظف" required>
              <Input
                id="emp-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: أحمد محمد"
                required
              />
            </FormField>
            <FormField id="emp-title" label="الوظيفة (اختياري)">
              <Input
                id="emp-title"
                value={jobTitleAr}
                onChange={(e) => setJobTitleAr(e.target.value)}
                placeholder="مثال: فني صيانة / بائع"
              />
            </FormField>
            <FormField id="emp-phone" label="رقم التليفون (اختياري)">
              <Input
                id="emp-phone"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
              />
            </FormField>
            <FormField id="emp-comm" label="نسبة العمولة (%)">
              <Input
                id="emp-comm"
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={commissionRatePct}
                onChange={(e) => setCommissionRatePct(e.target.value)}
              />
            </FormField>
            <div className="flex justify-end md:col-span-2 lg:col-span-4">
              <Button
                type="submit"
                size="lg"
                disabled={fullName.trim().length < 2 || createMutation.isPending}
              >
                <UserPlus className="h-5 w-5" />
                <span>{createMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ الموظف'}</span>
              </Button>
            </div>
          </form>
        ) : null}

        {employeesQuery.isLoading ? (
          <LoadingState label="جاري تحميل قائمة الموظفين..." />
        ) : employeesQuery.isError ? (
          <ErrorState
            message="تعذر تحميل الموظفين — تأكد من اتصال قاعدة البيانات المحلية."
            onRetry={() => void employeesQuery.refetch()}
          />
        ) : (
          <DataTable
            columns={columns}
            data={employeesQuery.data ?? []}
            rowKey={(row) => row.id}
            emptySlot={
              <EmptyState
                icon={Users}
                title="لا يوجد موظفون مسجلون بعد"
                description="أضف أول موظف أو فني لربطه بالفواتير وطلبات الصيانة."
              />
            }
          />
        )}
      </CardContent>
    </Card>
  );
}
