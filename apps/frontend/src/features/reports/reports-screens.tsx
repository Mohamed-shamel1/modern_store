import * as React from 'react';
import { BarChart3, ClipboardCheck, FileSpreadsheet } from 'lucide-react';
import { A4PreviewFrame } from '@/components/shared/print-preview-frames';
import { EmptyState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { getLocalApiBaseUrl } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth.store';
import { useToastStore } from '@/stores/toast.store';

export function StocktakingScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <ClipboardCheck className="h-6 w-6 text-primary" />
          <span>الجرد الفعلي والتسويات</span>
        </CardTitle>
        <CardDescription>
          يُحفظ رصيد اللقطة المتوقعة ويُمنع اعتماد الجرد إذا حدثت حركات بيع أو توريد بعد بداية العد
          (FR-INV-04).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={ClipboardCheck}
          title="لا توجد جلسات جرد مفتوحة"
          description="ابدأ جلسة جرد جديدة لموقع محدد أو تصنيف أو كل الأصناف ومطابقة الفروق."
        />
      </CardContent>
    </Card>
  );
}

export function ReportsScreen(): React.JSX.Element {
  const token = useAuthStore((state) => state.token);
  const pushToast = useToastStore((state) => state.pushToast);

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
              معاينة محلية وتصدير PDF و Excel بدون إنترنت — صافي الربح يحسب تكلفة البضاعة المباعة
              فقط بدون تكرار حساب المشتريات (FR-REP-03).
            </CardDescription>
          </div>
          <Button size="lg" variant="outline" onClick={() => void handleDownloadTemplate()}>
            <FileSpreadsheet className="h-5 w-5" />
            <span>تحميل قالب Excel للأرصدة الافتتاحية</span>
          </Button>
        </CardHeader>
        <CardContent>
          <A4PreviewFrame
            title="تقرير الأرباح التشغيلية والملخص الدوري"
            subtitle="يعمل محلياً بالكامل بدون إنترنت (ExcelJS / PDF)"
          >
            <p className="text-sm text-slate-700">
              تظهر هنا تقارير المبيعات والمرتجعات والمشتريات وكشوف حسابات العملاء والموردين وحركة
              المخزون والعمولات والمصروفات بعد توصيل قاعدة بيانات PostgreSQL المحلية.
            </p>
          </A4PreviewFrame>
        </CardContent>
      </Card>
    </div>
  );
}
