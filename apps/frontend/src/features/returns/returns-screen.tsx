import * as React from 'react';
import { RotateCcw } from 'lucide-react';
import { EmptyState } from '@/components/shared/states';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function ReturnsScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <RotateCcw className="h-6 w-6 text-primary" />
          <span>مرتجعات المبيعات</span>
        </CardTitle>
        <CardDescription>
          كل مرتجع مرتبط بالفاتورة الأصلية ويُعتمد بواسطة صاحب المحل (OWNER). السليم يعود للمتاح
          والتالف يُعزل، وتُعكس العمولة بالتناسب (ERP-23).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={RotateCcw}
          title="لا توجد مرتجعات مسجلة بعد"
          description="عند اختيار فاتورة مؤكدة يمكنك تسجيل مرتجع جزئي أو كلي مرتبط ببنودها الأصلية."
        />
      </CardContent>
    </Card>
  );
}
