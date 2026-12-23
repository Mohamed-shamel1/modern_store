import * as React from 'react';
import { ReceiptText, ShoppingCart, Users } from 'lucide-react';
import { FormField } from '@/components/shared/form-field';
import { ThermalPreviewFrame } from '@/components/shared/print-preview-frames';
import { EmptyState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';

/**
 * Screen #03: Fast Arabic RTL POS / New Sale (`بيع جديد`).
 * Zero fabricated stock/invoice rows — clean live calculator + 80mm thermal preview.
 */
export function PosScreen(): React.JSX.Element {
  const [customerName, setCustomerName] = React.useState('');
  const [customerPhone, setCustomerPhone] = React.useState('');
  const [paymentMethod, setPaymentMethod] = React.useState('CASH');
  const isCredit = paymentMethod === 'CREDIT';

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <ShoppingCart className="h-6 w-6 text-primary" />
            <span>بيع جديد (نقطة البيع)</span>
          </CardTitle>
          <CardDescription>
            اسم العميل إجباري دائماً، ورقم التليفون إجباري في البيع الآجل (OD-02). العمولة تُحسب
            داخلياً ولا تظهر على إيصال العميل (ERP-28).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <FormField id="pos-customer" label="اسم العميل" required>
              <Input
                id="pos-customer"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="اكتب اسم العميل..."
              />
            </FormField>
            <FormField
              id="pos-phone"
              label={isCredit ? 'رقم التليفون (إجباري للآجل)' : 'رقم التليفون (اختياري)'}
              required={isCredit}
            >
              <Input
                id="pos-phone"
                dir="ltr"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
              />
            </FormField>
            <FormField id="pos-pay" label="طريقة الدفع" required>
              <Select
                id="pos-pay"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                options={[
                  { value: 'CASH', label: 'نقدي (Cash)' },
                  { value: 'VODAFONE_CASH', label: 'فودافون كاش' },
                  { value: 'INSTAPAY', label: 'إنستا باي' },
                  { value: 'CREDIT', label: 'آجل (فلوس عند العميل)' },
                ]}
              />
            </FormField>
          </div>

          <EmptyState
            icon={ShoppingCart}
            title="السلة فارغة"
            description="ابحث عن منتج أو خدمة لإضافتها للفاتورة فور ربط قاعدة بيانات PostgreSQL المحلية."
          />

          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="outline" size="lg">
              حفظ كمسودة
            </Button>
            <Button size="xl">تأكيد الفاتورة وطباعة الإيصال</Button>
          </div>
        </CardContent>
      </Card>

      <ThermalPreviewFrame title="معاينة الإيصال الحراري للعميل (80mm)">
        <div className="space-y-1.5 text-right">
          <div className="flex justify-between">
            <span className="font-bold">العميل:</span>
            <span>{customerName || '—'}</span>
          </div>
          <div className="flex justify-between">
            <span className="font-bold">طريقة الدفع:</span>
            <span>
              {paymentMethod === 'CASH'
                ? 'نقدي'
                : paymentMethod === 'VODAFONE_CASH'
                  ? 'فودافون كاش'
                  : paymentMethod === 'INSTAPAY'
                    ? 'إنستا باي'
                    : 'آجل'}
            </span>
          </div>
          <Separator className="my-2 border-dashed bg-slate-400" />
          <p className="text-center text-xs text-slate-600">
            تظهر هنا أسعار البيع النهائية للعميل فقط — بدون أي عمولات موظفين أو تكاليف شراء.
          </p>
        </div>
      </ThermalPreviewFrame>
    </div>
  );
}

export function SalesInvoicesScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <ReceiptText className="h-6 w-6 text-primary" />
          <span>فواتير المبيعات</span>
        </CardTitle>
        <CardDescription>
          الفواتير المؤكدة محمية من التعديل أو الحذف المباشر (ERP-24) — إعادة الطباعة لا تخصم
          المخزون مرة أخرى.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={ReceiptText}
          title="لا توجد فواتير مبيعات بعد"
          description="ستظهر هنا الفواتير المؤكدة والمسودات مع إمكانية إعادة الطباعة أو تسجيل مرتجع مرتبط."
        />
      </CardContent>
    </Card>
  );
}

export function CustomersScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <Users className="h-6 w-6 text-primary" />
          <span>العملاء وفلوس عند العملاء</span>
        </CardTitle>
        <CardDescription>
          ملف كامل لكل عميل: فواتير البيع، طلبات الصيانة، التحصيل، المرتجعات، والرصيد المتبقي.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={Users}
          title="لا يوجد عملاء مسجلون بعد"
          description="يمكن إضافة العميل مباشرة من شاشة البيع الجديد أو من هنا لمتابعة الحسابات والآجل."
        />
      </CardContent>
    </Card>
  );
}
