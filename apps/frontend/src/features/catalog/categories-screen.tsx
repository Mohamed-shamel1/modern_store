import * as React from 'react';
import { Layers, Plus } from 'lucide-react';
import { DataTable, type DataTableColumn } from '@/components/shared/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToastStore } from '@/stores/toast.store';

interface CategoryPreviewRow {
  code: string;
  nameAr: string;
  suggestedAttributesAr: string;
}

const DERIVED_TAXONOMY_ROWS: CategoryPreviewRow[] = [
  {
    code: 'CAT_COMP_READY',
    nameAr: 'ضواغط هواء جاهزة',
    suggestedAttributesAr: 'القدرة (حصان HP)، سعة الخزان (لتر)، الجهد، نوع الدفع',
  },
  {
    code: 'CAT_COMP_ASM',
    nameAr: 'ضواغط هواء مجمّعة',
    suggestedAttributesAr: 'مرتبطة بقالب تجميع (BOM)، السعة (لتر)، القدرة (حصان)',
  },
  {
    code: 'CAT_HEADS',
    nameAr: 'رؤوس ضواغط الهواء',
    suggestedAttributesAr: 'عدد البساتم، القدرة المناسبة، قطر الطنبورة',
  },
  {
    code: 'CAT_MOTORS',
    nameAr: 'مواتير كهربائية',
    suggestedAttributesAr: 'القدرة (حصان HP)، الفاز (1/3)، عدد اللفات (RPM)',
  },
  {
    code: 'CAT_TANKS',
    nameAr: 'خزانات هواء وخزانات فوم',
    suggestedAttributesAr: 'السعة (لتر)، أقصى ضغط (بار)، النوع (أفقي / رأسي / فوم)',
  },
  {
    code: 'CAT_SPARES_MECH',
    nameAr: 'قطع غيار ميكانيكية للضواغط',
    suggestedAttributesAr: 'الموديل المتوافق، المقاس / القطر',
  },
  {
    code: 'CAT_BELTS_HOSES',
    nameAr: 'سيور وخراطيم ووصلات',
    suggestedAttributesAr: 'رقم/طول السير، طول الخرطوم (متر)، تحمل الضغط',
  },
  {
    code: 'CAT_CHEMICALS',
    nameAr: 'مواد ومستلزمات تنظيف وتلميع',
    suggestedAttributesAr: 'الحجم (لتر / مل)، نسبة التخفيف',
  },
];

/**
 * Screen #09: Categories & Dynamic Attributes (OWNER-only).
 * Displays the approved seed taxonomy derived from Modern Store visual discovery (FR-DAT-01).
 */
export function CategoriesScreen(): React.JSX.Element {
  const pushToast = useToastStore((state) => state.pushToast);

  const columns: DataTableColumn<CategoryPreviewRow>[] = [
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
      cell: (row) => <span className="font-bold">{row.nameAr}</span>,
    },
    {
      key: 'attrs',
      header: 'المواصفات الديناميكية المقترحة',
      cell: (row) => <span className="text-muted-foreground">{row.suggestedAttributesAr}</span>,
    },
    {
      key: 'status',
      header: 'الحالة',
      align: 'center',
      cell: () => <Badge variant="success">معتمد بالـ Seed</Badge>,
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
            تصنيفات مأخوذة من نشاط مودرن أستور الفعلي — كل تصنيف له مواصفات خاصة (حصان، لتر، مقاس
            سير، توافق...).
          </CardDescription>
        </div>
        <Button
          size="lg"
          onClick={() =>
            pushToast({
              title: 'إضافة تصنيف أو خاصية جديدة',
              description: 'متاح للحفظ المباشر فور توصيل قاعدة بيانات PostgreSQL المحلية.',
              variant: 'info',
            })
          }
        >
          <Plus className="h-5 w-5" />
          <span>إضافة تصنيف</span>
        </Button>
      </CardHeader>
      <CardContent>
        <DataTable columns={columns} data={DERIVED_TAXONOMY_ROWS} rowKey={(r) => r.code} />
      </CardContent>
    </Card>
  );
}
