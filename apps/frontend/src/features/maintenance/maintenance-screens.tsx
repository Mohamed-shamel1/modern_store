import * as React from 'react';
import { Tag, Wrench } from 'lucide-react';
import { FormField } from '@/components/shared/form-field';
import { ThermalPreviewFrame } from '@/components/shared/print-preview-frames';
import { EmptyState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

export function MaintenanceQueueScreen(): React.JSX.Element {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2.5">
          <Wrench className="h-6 w-6 text-primary" />
          <span>طلبات الصيانة بالورشة</span>
        </CardTitle>
        <CardDescription>
          أجهزة العملاء ليست مخزوناً للبيع. تُخصم قطع الغيار عند استخدامها الفعلي فقط ولا تُخصم مرة
          أخرى عند إصدار الفاتورة (ERP-29).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EmptyState
          icon={Wrench}
          title="لا توجد طلبات صيانة مفتوحة حالياً"
          description="استخدم تبويب استلام جهاز للصيانة لإصدار إيصال العميل وملصق تعريف الجهاز (MNT-)."
        />
      </CardContent>
    </Card>
  );
}

export function MaintenanceIntakeScreen(): React.JSX.Element {
  const [customerName, setCustomerName] = React.useState('');
  const [customerPhone, setCustomerPhone] = React.useState('');
  const [deviceType, setDeviceType] = React.useState('');
  const [defect, setDefect] = React.useState('');

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <Wrench className="h-6 w-6 text-primary" />
            <span>استلام جهاز للصيانة</span>
          </CardTitle>
          <CardDescription>
            رقم تليفون العميل إجباري في الصيانة (OD-02)، ولا يُطبع على ملصق الجهاز المعلّق لحماية
            الخصوصية (FR-MNT-02).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormField id="mnt-cust" label="اسم العميل" required>
              <Input
                id="mnt-cust"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="اسم العميل..."
              />
            </FormField>
            <FormField id="mnt-phone" label="رقم التليفون" required>
              <Input
                id="mnt-phone"
                dir="ltr"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="01xxxxxxxxx"
              />
            </FormField>
            <FormField id="mnt-device" label="نوع وموديل الجهاز" required>
              <Input
                id="mnt-device"
                value={deviceType}
                onChange={(e) => setDeviceType(e.target.value)}
                placeholder="مثال: كمبروسر هواء ALFA 50L"
              />
            </FormField>
          </div>
          <FormField id="mnt-defect" label="وصف العطل والملحقات المستلمة" required>
            <Textarea
              id="mnt-defect"
              value={defect}
              onChange={(e) => setDefect(e.target.value)}
              placeholder="مثال: تسريب هواء من الرأس + وصل مع الجهاز خرطوم فقط"
            />
          </FormField>
          <div className="flex justify-end">
            <Button size="xl">
              <Tag className="h-5 w-5" />
              <span>حفظ وطباعة إيصال الاستلام والملصق</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <ThermalPreviewFrame title="معاينة ملصق تعريف الجهاز (80mm — بدون تليفون)">
        <div className="space-y-1.5 text-right">
          <div className="border-b border-slate-400 pb-1 text-center text-lg font-bold" dir="ltr">
            MNT-XXXXXX
          </div>
          <div>
            <strong>العميل:</strong> {customerName || '—'}
          </div>
          <div>
            <strong>الجهاز:</strong> {deviceType || '—'}
          </div>
          <div>
            <strong>تاريخ الاستلام:</strong> يُطبع بتوقيت القاهرة
          </div>
        </div>
      </ThermalPreviewFrame>
    </div>
  );
}
