import * as React from 'react';
import { Cog, ListTree } from 'lucide-react';
import { EmptyState } from '@/components/shared/states';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function AssemblyOrdersScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <Cog className="h-6 w-6 text-primary" />
          <span>أوامر تجميع الأجهزة</span>
        </CardTitle>
        <CardDescription>
          عند تأكيد إتمام التجميع تُخصم المكونات مرة واحدة ويُضاف الجهاز الجاهز للمخزن — وعند بيعه
          يُخصم الجهاز الجاهز فقط (ERP-21).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={Cog}
          title="لا توجد أوامر تجميع حالياً"
          description="أنشئ أمر تجميع جديد (مثال: كمبروسر مودرن 50 لتر أو 200 لتر) بعد إضافة المكونات بالمخزن."
        />
      </CardContent>
    </Card>
  );
}

export function BomTemplatesScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <ListTree className="h-6 w-6 text-primary" />
          <span>قوالب مكونات التجميع (BOM)</span>
        </CardTitle>
        <CardDescription>
          تحديد المكونات القياسية لكل جهاز مجمّع — تعديل القالب لا يؤثر على أوامر التجميع السابقة.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={ListTree}
          title="لا توجد قوالب تجميع بعد"
          description="عرّف مكونات كل موديل لتسريع إنشاء أوامر التجميع لاحقاً."
        />
      </CardContent>
    </Card>
  );
}
