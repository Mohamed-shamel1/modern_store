import * as React from 'react';
import { Banknote, Wallet } from 'lucide-react';
import { EmptyState } from '@/components/shared/states';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function TreasuryScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <Wallet className="h-6 w-6 text-primary" />
          <span>الخزينة والورديات</span>
        </CardTitle>
        <CardDescription>
          فصل كامل بين درج النقدية الفعلي والمحافظ الإلكترونية (فودافون كاش وإنستا باي) مع تسجيل سبب
          أي عجز أو زيادة عند إقفال الوردية (FR-FIN-02).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={Wallet}
          title="لا توجد وردية مفتوحة حالياً"
          description="افتح وردية اليوم وحدد رصيد درج النقدية الافتتاحي لبدء مطابقة التحصيل والمصروفات."
        />
      </CardContent>
    </Card>
  );
}

export function ExpensesScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <Banknote className="h-6 w-6 text-primary" />
          <span>المصروفات التشغيلية</span>
        </CardTitle>
        <CardDescription>
          مصروفات المحل والورشة (كهرباء، إيجار، نقل، مستهلكات) منفصلة عن فواتير شراء البضاعة حتى لا
          يتكرر حساب التكلفة في الأرباح (FR-REP-03).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={Banknote}
          title="لا توجد مصروفات مسجلة بعد"
          description="سجّل مصروفات التشغيل اليومية مع تحديد الحساب المدفوع منه."
        />
      </CardContent>
    </Card>
  );
}
