import * as React from 'react';
import { ArrowLeftRight, Boxes, ShoppingBag, Truck } from 'lucide-react';
import { EmptyState } from '@/components/shared/states';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export function InventoryBalancesScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <Boxes className="h-6 w-6 text-primary" />
          <span>أرصدة المخزون حسب الموقع</span>
        </CardTitle>
        <CardDescription>
          المتاح = الفعلي ناقص المحجوز. يُمنع الرصيد السالب والتعديل المباشر للأرصدة (FR-INV-01).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={Boxes}
          title="لا توجد أرصدة مخزون مسجلة بعد"
          description="تظهر هنا أرصدة المعرض والمخزن الرئيسي وورشة الصيانة فور إدخال الرصيد الافتتاحي أو تسجيل فاتورة شراء."
        />
      </CardContent>
    </Card>
  );
}

export function InventoryMovementsScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <ArrowLeftRight className="h-6 w-6 text-primary" />
          <span>سجل حركات المخزون (للقراءة فقط)</span>
        </CardTitle>
        <CardDescription>
          كل حركة (افتتاحي، شراء، بيع، تجميع، صيانة، مرتجع، جرد) موثّقة بتكلفة الوحدة المجمّدة.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={ArrowLeftRight}
          title="سجل الحركات فارغ حالياً"
          description="أي عملية توريد أو بيع أو صرف قطع غيار سيتم تسجيلها هنا تلقائياً بدون إمكانية الحذف أو التعديل."
        />
      </CardContent>
    </Card>
  );
}

export function PurchasesScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <ShoppingBag className="h-6 w-6 text-primary" />
          <span>المشتريات وفواتير التوريد</span>
        </CardTitle>
        <CardDescription>
          يتم تحديث المخزون وحساب متوسط التكلفة المرجّح (MWA) وتوزيع مصاريف النقل مرة واحدة فقط عند
          تأكيد الاستلام.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={ShoppingBag}
          title="لا توجد فواتير شراء مسجلة بعد"
          description="سجّل أول فاتورة شراء من مورد لتغذية المخزون وتحديث مديونية الموردين."
        />
      </CardContent>
    </Card>
  );
}

export function SuppliersScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <Truck className="h-6 w-6 text-primary" />
          <span>الموردون وفلوس للموردين</span>
        </CardTitle>
        <CardDescription>
          كشوف حسابات الموردين والدفعات الجزئية ومرتجعات الشراء مرتبطة بفواتيرها الأصلية.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={Truck}
          title="لا يوجد موردون مسجلون بعد"
          description="أضف الموردين لمتابعة فواتير التوريد والدفعات والأرصدة المتبقية."
        />
      </CardContent>
    </Card>
  );
}
