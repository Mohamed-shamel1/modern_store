import * as React from 'react';
import { HardDriveDownload, ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToastStore } from '@/stores/toast.store';

export function SettingsScreen(): React.JSX.Element {
  const pushToast = useToastStore((state) => state.pushToast);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div>
          <CardTitle className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-primary" />
            <span>الإعدادات والنسخ الاحتياطي المشفّر (OWNER فقط)</span>
          </CardTitle>
          <CardDescription>
            حماية كاملة لقاعدة البيانات والصور والملفات بتشفير AES-256-GCM مع الاحتفاظ بآخر 30 نسخة
            يومية وكل نسخ ما قبل التحديث (OD-07).
          </CardDescription>
        </div>
        <Button
          size="lg"
          onClick={() =>
            pushToast({
              title: 'النسخ الاحتياطي المشفّر جاهز',
              description: 'يتم تفعيل النسخ الفعلي لـ PostgreSQL فور تثبيته على جهاز المحل.',
              variant: 'info',
            })
          }
        >
          <HardDriveDownload className="h-5 w-5" />
          <span>إنشاء نسخة احتياطية مشفرة الآن</span>
        </Button>
      </CardHeader>

      <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-border bg-background p-4">
          <div className="text-base font-bold">التشفير والسلامة</div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            خوارزمية <span dir="ltr">AES-256-GCM</span> مع بصمة تحقق <span dir="ltr">SHA-256</span>{' '}
            لكل نسخة.
          </p>
          <Badge variant="success" className="mt-3">
            مفعّل
          </Badge>
        </div>

        <div className="rounded-lg border border-border bg-background p-4">
          <div className="text-base font-bold">سياسة الاحتفاظ (OD-07)</div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            آخر 30 نسخة يومية + كل نسخ ما قبل التحديثات + خيار الحفظ على هارد أو فلاشة USB.
          </p>
          <Badge variant="info" className="mt-3">
            30 يوم + التحديثات
          </Badge>
        </div>

        <div className="rounded-lg border border-border bg-background p-4">
          <div className="text-base font-bold">أمان التحديثات والحذف</div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            إعداد المثبّت يحمي مجلد البيانات والصور عند التحديث أو إلغاء التثبيت (
            <span dir="ltr">deleteAppDataOnUninstall: false</span>).
          </p>
          <Badge variant="success" className="mt-3">
            بياناتك محمية
          </Badge>
        </div>
      </CardContent>
    </Card>
  );
}
