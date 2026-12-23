# Design System Specification (`DESIGN_SYSTEM.md`)

## 1. Brand Visual Direction (`مودرن أستور — MODERN STORE`)

Derived directly from the official supplied logo (`assets/branding/modern-store-logo-primary.jpg` — shield emblem featuring a red air compressor tank, dual silver pistons, pressure gauge, and royal-blue/crimson `MS` monogram):

- **Personality:** Industrial, trustworthy, crisp, high-contrast, calm under long daily shop hours.
- **Target Displays:** Comfortable and spacious on both **`1366×768`** (standard shop counter monitors/laptops) and **`1920×1080`** (Full HD displays) without horizontal scrolling.

---

## 2. Color Tokens (WCAG AA/AAA Contrast Verified)

| Semantic Token                   | Hex                    | HSL CSS Variable                  | Usage & Rules                                                                                                             |
| -------------------------------- | ---------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Industrial Navy (Sidebar)**    | `#0F2744`              | `navy.DEFAULT`                    | Right-hand primary navigation sidebar background (`14.5:1` contrast with white text).                                     |
| **Navy Hover**                   | `#17375E`              | `navy.light`                      | Inactive sidebar item hover surface.                                                                                      |
| **Primary Brand Blue**           | `#1B4D9B`              | `--primary: 216 70% 36%`          | Primary action buttons (`بيع جديد`, `تأكيد الفاتورة`), active navigation item, focus rings (`8.1:1` contrast with white). |
| **Workspace Background**         | `#F8FAFC`              | `--background: 210 33% 98%`       | Soft anti-glare cool off-white canvas reducing eye strain.                                                                |
| **Card / Surface**               | `#FFFFFF`              | `--card: 0 0% 100%`               | Elevated content cards, tables, form containers, invoice previews.                                                        |
| **Primary Ink**                  | `#121F30`              | `--foreground: 215 45% 13%`       | Body text, product names, invoice numbers, monetary figures (`16.2:1` contrast).                                          |
| **Muted Text**                   | `#495A70`              | `--muted-foreground: 215 20% 36%` | Helper hints, secondary timestamps (`6.8:1` contrast).                                                                    |
| **Border / Input Stroke**        | `#CBD5E1` / `#BDC9D7`  | `--border` / `--input`            | Clear visible field boundaries even on low-cost TN shop monitors.                                                         |
| **Compressor Red (Destructive)** | `#C8232C`              | `--destructive: 357 70% 46%`      | Strictly reserved for destructive confirmations (`حذف المسودة`, `مرتجع`) and critical out-of-stock alerts.                |
| **Status — Success**             | `#166534` on `#F0FDF4` | `Badge variant="success"`         | Confirmed invoices, available stock (`متوفر`), completed maintenance/assembly.                                            |
| **Status — Warning**             | `#78350F` on `#FFFBEB` | `Badge variant="warning"`         | Drafts (`مسودة`), under inspection (`تحت الفحص`), partial credit due (`متبقي مبلغ`).                                      |
| **Status — Danger**              | `#991B1B` on `#FEF2F2` | `Badge variant="danger"`          | Low/zero stock (`رصيد منخفض`), cancelled orders, overdue balance alerts.                                                  |
| **Status — Info**                | `#1E3A8A` on `#EFF6FF` | `Badge variant="info"`            | In-progress assembly/repair, informational banners.                                                                       |

---

## 3. Cairo Typography Scale

All weights (`400` Regular, `500` Medium, `600` SemiBold, `700` Bold) are loaded locally from `@fontsource/cairo` and `assets/fonts/cairo/`.

| Role                             | Size / Line Height | Weight         | Tailwind Class          | Typical Use                                                    |
| -------------------------------- | ------------------ | -------------- | ----------------------- | -------------------------------------------------------------- |
| **Display Total**                | `30px` / `1.3`     | `700` Bold     | `text-3xl font-bold`    | POS payable invoice total (`إجمالي المطلوب`), PIN screen title |
| **Page Header (H1)**             | `24px` / `1.35`    | `700` Bold     | `text-2xl font-bold`    | Top bar screen title (`بيع جديد`, `طلبات الصيانة`)             |
| **Section / Card Title (H2)**    | `20px` / `1.4`     | `700` Bold     | `text-xl font-bold`     | Card headers, dialog titles                                    |
| **Prominent Action / Row Title** | `18px` / `1.5`     | `600` SemiBold | `text-lg font-semibold` | Large primary buttons, POS cart product names                  |
| **Base Operational Body**        | `16px` / `1.65`    | `400`–`600`    | `text-base`             | Form inputs, table cells, sidebar navigation labels            |
| **Supporting Label / Badge**     | `14px` / `1.5`     | `500`–`600`    | `text-sm`               | Status badges, secondary field hints, table column headers     |
| **Footnote / Print Meta**        | `12px` / `1.45`    | `400`–`500`    | `text-xs`               | Sidebar version footer, thermal receipt metadata               |

---

## 4. Spacing & Layout Grid

- **Base Spacing Unit:** `4px` (`0.25rem` Tailwind scale).
- **Shell Geometry:**
  - Right-hand fixed Sidebar: `288px` (`w-72`) on `>=1280px` desktop screens (collapsible to `240px` during full-screen POS mode if desired).
  - Top Header Bar: `80px` (`h-20`) with current screen title, active operator badge, and primary contextual action.
  - Content Padding: `24px` (`p-6`) on `1366×768`; `32px` (`p-8`) on `1920×1080`.
  - Form Vertical Rhythm: `16px`–`24px` between field groups; `8px` between Arabic `<label>` and `<Input />`.

---

## 5. Component Standards

1. **Buttons (`components/ui/button.tsx`):**
   - Default height `44px` (`h-11`), large operational height `48px` (`h-12`), POS checkout height `56px` (`h-14`).
   - Always pair action icons with clear Arabic verbs (`+ إضافة منتج`, `طباعة الإيصال`).
2. **Inputs & Selects (`components/ui/input.tsx`):**
   - `44px` height, `2px` border thickness (`border-2`) so input boxes remain unmistakable on bright shop screens.
   - Arabic validation message appears directly beneath the field in `#C8232C` (`text-sm font-semibold`) with no technical stack traces.
3. **Tables:**
   - Right-aligned text columns (`text-right`), tabular numerals (`tabular-nums`) for quantities and EGP amounts, minimum `52px` row height, zebra/hover highlight, sticky header for long lists.
4. **Dialogs & Confirmations:**
   - Used sparingly: (a) inline quick-create customer in POS, (b) explicit confirmation before posting/confirming irreversible stock/financial documents or deleting drafts.
   - Destructive/irreversible confirmation button is separated visually from "تراجع / العودة" (`outline`).
5. **Empty, Loading & Notification States:**
   - **Empty State:** Centered illustrative icon, 1-sentence plain Arabic explanation, and 1 primary button.
   - **Loading State:** Calm skeleton blocks + Arabic status text (`جاري تحميل البيانات...`)—never jarring layout jumps.
   - **Notifications (Toasts):** Top-left or bottom-left (non-blocking in RTL), plain Arabic confirmation (`تم حفظ الفاتورة رقم INV-000012 بنجاح`).
6. **Invoice & Report Previews:**
   - Accurate on-screen preview container matching **80mm thermal roll (`72mm` printable width)** for receipts/tags and **A4 portrait/landscape** for operational reports prior to printing or PDF export.
