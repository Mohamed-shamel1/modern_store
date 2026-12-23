# User Experience Guidelines (`UX_GUIDELINES.md`)

## 1. Primary User Persona Reality

The primary daily operators of **Modern Store ERP (`مودرن أستور`)** are shop owners, counter cashiers, and workshop staff in an industrial air-compressor and car-wash equipment business who **have limited computer experience** and work in a fast-paced physical showroom/workshop environment.

**Golden UX Principle:**

> _Sophistication belongs in the backend ledger; effortless clarity belongs on the screen._

---

## 2. Non-Negotiable UI & Ergonomic Standards

1. **100% Arabic-First & Native RTL:**
   - Entire interface runs in `<html lang="ar" dir="rtl">`.
   - Navigation sidebar sits on the **right**; primary flow reads right-to-left; directional arrows and progress steps mirror naturally for RTL.
   - **Zero unnecessary English jargon** in user-facing labels, buttons, table headers, badges, or validation errors. Technical codes (`INV-000001`, `200L`, `2.0 HP`, `Z2080`) remain legible in mixed RTL/LTR spans (`dir="ltr"` for model numbers and phone numbers).
2. **Bundled Cairo Typography & Generous Readability:**
   - Exclusive use of locally bundled **Cairo** font (`400`, `500`, `600`, `700`).
   - Base body text: **`16px`** (never tiny `11px`–`12px` data text for operational fields).
   - Monetary totals, available stock counts, and customer payable figures use bold `18px`–`28px` tabular numbers.
3. **Large Click & Keyboard Targets:**
   - Standard action buttons: minimum **`44px`** height (`h-11`); primary POS & daily task buttons: **`48px`–`56px`** (`h-12` / `h-14`).
   - Every important icon is paired with an explicit **Arabic text label**—never mystery icon-only toolbars.
   - Full keyboard navigation in POS and search (`Enter` to select, `+`/`-` or direct numeric quantity entry, `Esc` to close dialogs, clear focus rings).
4. **Approved Plain-Arabic Terminology Dictionary:**
   Always use natural Egyptian/Arabic commercial terms understood immediately on the shop floor:

   | Concept            | Approved UI Label       | Avoid (Overly Technical / English) |
   | ------------------ | ----------------------- | ---------------------------------- |
   | Point of Sale      | **بيع جديد**            | POS / نقطة بيع إلكترونية           |
   | Create Product     | **إضافة منتج**          | تكويد صنف جديد / Create SKU        |
   | Catalog            | **المنتجات**            | فهرس المخزون                       |
   | Stock Balances     | **المخزون**             | أرصدة المستودعات                   |
   | Physical Count     | **الجرد**               | تسوية جردية دورية                  |
   | Purchasing         | **المشتريات**           | أوامر الإمداد                      |
   | Assemble Equipment | **تجميع جهاز**          | أمر تصنيع وتشغيل                   |
   | BOM Templates      | **مكونات التجميع**      | قوائم المواد المعيارية (BOM)       |
   | Maintenance Intake | **استلام جهاز للصيانة** | فتح تذكرة خدمة فنية                |
   | Maintenance List   | **طلبات الصيانة**       | مهام الورشة                        |
   | Customers          | **العملاء**             | المدينون                           |
   | Suppliers          | **الموردون**            | الدائنون                           |
   | Expenses           | **المصروفات**           | الأعباء التشغيلية                  |
   | Treasury & Shifts  | **الخزينة**             | النقدية وما في حكمها               |
   | Reports            | **التقارير**            | ذكاء الأعمال                       |
   | Customer Debt      | **فلوس عند العملاء**    | ذمم مدينة مستحقة                   |
   | Supplier Debt      | **فلوس للموردين**       | التزامات الموردين                  |

5. **Progressive Disclosure in Forms (Especially Product Creation & POS):**
   - Show only the **5–7 essential fields** open by default when adding a product (صورة المنتج، اسم المنتج، التصنيف، الكمية الافتتاحية عند الحاجة، سعر الشراء، سعر البيع القطاعي، وسعر الجملة الاختياري).
   - Collapse secondary fields (الماركة، الموديل، المواصفات الخاصة بالتصنيف، المورد، مكان التخزين، حد التنبيه للنواقص، ملاحظات) inside a clearly labelled expandable section (`تفاصيل ومواصفات إضافية — اختياري`).
   - Inline quick-add for a Customer inside POS without losing the active invoice cart.
6. **Safety & Feedback:**
   - Explicit confirmation dialog in plain Arabic before any irreversible confirmation (`تأكيد الفاتورة وخصم المخزون`) or draft deletion.
   - Helpful empty states with a single clear call-to-action button (e.g., _"لا توجد طلبات صيانة مفتوحة حالياً — استلام جهاز للصيانة"_).
   - Zero overcrowded "wall-of-charts" dashboards; show only actionable daily figures and shortcuts.
