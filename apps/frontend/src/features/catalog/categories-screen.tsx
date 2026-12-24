import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Plus, X } from 'lucide-react';
import type { CategoryDto } from '@modern-store/shared-types';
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
 * Screen #09: Categories & Dynamic Attributes (OWNER-only).
 * Connected directly to PostgreSQL via /api/v1/catalog/categories.
 */
export function CategoriesScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);
  const queryClient = useQueryClient();

  const [showAddForm, setShowAddForm] = React.useState(false);
  const [code, setCode] = React.useState('');
  const [nameAr, setNameAr] = React.useState('');
  const [nameEn, setNameEn] = React.useState('');

  const categoriesQuery = useQuery({
    queryKey: ['catalog-categories', token],
    enabled: Boolean(token),
    queryFn: async () => {
      const data = await apiRequest<{ categories: CategoryDto[] }>('/catalog/categories', {
        token,
      });
      return data.categories;
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ category: CategoryDto }>('/catalog/categories', {
        method: 'POST',
        token,
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          nameAr: nameAr.trim(),
          nameEn: nameEn.trim() || null,
        }),
      }),
    onSuccess: (data) => {
      setCode('');
      setNameAr('');
      setNameEn('');
      setShowAddForm(false);
      void queryClient.invalidateQueries({ queryKey: ['catalog-categories'] });
      pushToast({
        title: `تم إضافة التصنيف: ${data.category.nameAr}`,
        description: 'تم الحفظ في قاعدة بيانات PostgreSQL بنجاح.',
        variant: 'success',
      });
    },
    onError: (err: Error) => {
      pushToast({
        title: 'تعذر إضافة التصنيف',
        description: err.message,
        variant: 'danger',
      });
    },
  });

  const columns: DataTableColumn<CategoryDto>[] = [
    {
      key: 'code',
      header: 'الكود',
      cell: (row) => (
        <span className="font-mono text-sm text-muted-foreground" dir="ltr">
          {row.code}
        </span>
      ),
    },
    {
      key: 'name',
      header: 'التصنيف',
      cell: (row) => (
        <div>
          <div className="font-bold">{row.nameAr}</div>
          {row.nameEn ? (
            <div className="text-xs text-muted-foreground" dir="ltr">
              {row.nameEn}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'attrs',
      header: 'عدد المواصفات',
      align: 'center',
      cell: (row) => <Badge variant="info">{row.attributes.length} خاصية</Badge>,
    },
    {
      key: 'status',
      header: 'الحالة',
      align: 'center',
      cell: (row) => (
        <Badge variant={row.isArchived ? 'neutral' : 'success'}>
          {row.isArchived ? 'مؤرشف' : 'نشط'}
        </Badge>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2.5">
            <Layers className="h-6 w-6 text-primary" />
            <span>التصنيفات والمواصفات الديناميكية</span>
          </CardTitle>
          <CardDescription>
            تصنيفات مأخوذة من نشاط مودرن أستور الفعلي ومرتبطة مباشرة بقاعدة بيانات PostgreSQL.
          </CardDescription>
        </div>
        {token ? (
          <Button size="lg" onClick={() => setShowAddForm((prev) => !prev)}>
            {showAddForm ? <X className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
            <span>{showAddForm ? 'إلغاء' : 'إضافة تصنيف'}</span>
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-5">
        {showAddForm ? (
          <form
            className="grid grid-cols-1 gap-4 rounded-xl border border-border bg-background p-4 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <FormField id="cat-code" label="كود التصنيف" required>
              <Input
                id="cat-code"
                dir="ltr"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="CAT_FILTERS"
                required
              />
            </FormField>
            <FormField id="cat-name-ar" label="اسم التصنيف (عربي)" required>
              <Input
                id="cat-name-ar"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="فلاتر هواء وزيت"
                required
              />
            </FormField>
            <FormField id="cat-name-en" label="الاسم الإنجليزي (اختياري)">
              <Input
                id="cat-name-en"
                dir="ltr"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="Air & Oil Filters"
              />
            </FormField>
            <div className="flex justify-end md:col-span-3">
              <Button
                type="submit"
                size="lg"
                disabled={
                  code.trim().length < 2 || nameAr.trim().length < 2 || createMutation.isPending
                }
              >
                <Plus className="h-5 w-5" />
                <span>{createMutation.isPending ? 'جارٍ الحفظ...' : 'حفظ التصنيف'}</span>
              </Button>
            </div>
          </form>
        ) : null}

        {!token ? (
          <EmptyState
            icon={Layers}
            title="سجّل الدخول لعرض التصنيفات"
            description="تظهر هنا تصنيفات المنتجات المحفوظة في PostgreSQL بعد تسجيل الدخول."
          />
        ) : categoriesQuery.isLoading ? (
          <LoadingState label="جارٍ تحميل التصنيفات..." />
        ) : categoriesQuery.isError ? (
          <ErrorState
            message="تعذر تحميل التصنيفات — تأكد من اتصال قاعدة البيانات المحلية."
            onRetry={() => void categoriesQuery.refetch()}
          />
        ) : (
          <DataTable
            columns={columns}
            data={categoriesQuery.data ?? []}
            rowKey={(r) => r.id}
            emptySlot={
              <EmptyState
                icon={Layers}
                title="لا توجد تصنيفات مسجلة بعد"
                description="أضف أول تصنيف لتنظيم المنتجات والمواصفات الفنية."
              />
            }
          />
        )}
      </CardContent>
    </Card>
  );
}
