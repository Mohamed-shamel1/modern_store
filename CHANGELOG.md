# Changelog

All notable changes to the **Modern Store Desktop ERP (`مودرن أستور`)** project will be documented in this file.

## [1.0.0-rc6] — 2026-12-27

### Fixed (`8edd6b9`, `b1398e8`, and Review Hardening Phases 1–5)

- **Catalog Pricing & OWNER Discount (`S7`):** Enforced authoritative DB `Product.retailPrice` server-side before invoice totals; restricted non-zero `discountAmount` to `OWNER` (`403 OWNER_REQUIRED_FOR_DISCOUNT`); added discount inputs to POS cart and thermal receipt.
- **Itemized Stocktake / Profit Report:** Expanded `GET /api/v1/reports/live-profit` with full `soldItems` and uncapped `expensesBreakdown` (`L4`) rendered inside the printable A4 report.
- **Maintenance Tag & Print Pagination:** Added print button under maintenance intake sticker and re-printable `DeviceStickerLabel` (`MNT-`, zero phone) inside **طلبات الصيانة**. Pulled `.thermal-print-target` / `.sticker-print-target` to `position: fixed; top: 0;` and `.a4-print-target` to `position: absolute; top: 0;` to prevent blank leading pages.
- **H1 (`UNKNOWN_PRODUCT_LINE`):** Rejected any sale line not matching a catalog product (`400`) instead of billing client price with zero cost/stock deduction.
- **M1 (Revenue & Commission Reconciliation):** Added optional `commissionSurcharge` and `totalCustomerBilled` to `calculateOperationalProfit`, clarified dashboard revenue card label, and displayed seller commission reconciliation in the `OWNER` profit report (keeping `ERP-28` customer receipt secrecy).
- **M2 & L5 (Collections & Cairo Midnight):** Computed `todayCollectedTotal` from `treasuryTransaction` (`SALE_PAYMENT`, `CUSTOMER_COLLECTION`) using DST-aware `getCairoStartOfDayUtc`.
- **M3 (Expense Categories & Idempotency):** Defined shared `EXPENSE_CATEGORIES` in `@modern-store/shared-types` enforced via `z.enum` on `POST /treasury/expenses`; defaulted form select to empty `''`; added `TreasuryTransaction.idempotencyKey` dedupe.
- **M4 (Unified `confirmedAt` Rule + DB CHECK):** Added versioned migration `20261227000000_m4_confirmed_at_check` (backfills `confirmed_at` from `created_at` then adds `chk_sales_invoices_confirmed_at`); removed `OR createdAt` from `getDailySummary` and `?? createdAt` from dashboard bucketing.
- **M5 (Legacy Unlinked Collections):** Retired `POST /api/v1/treasury/collections` with `410 ENDPOINT_GONE` directing callers to `/sales/invoices/:id/collect`.
- **M6 (Concurrent Oversell Guard):** Replaced bare decrement in sales confirmation with `updateMany({ where: { id, onHandQty: { gte: decQty } } })` returning `409 INSUFFICIENT_STOCK`.
- **L2 & N1 (Single-Item Stocktake & Deterministic Tests):** Returned `503 DATABASE_UNAVAILABLE` instead of fake `200 persisted: false` when DB is absent, and replaced the weakened `if/else` assertion in `reports.test.ts` with two strict `vi.spyOn` assertions (`503` and `400 PRODUCT_ID_REQUIRED`).
- **L3 (Multi-Location Batch Stocktake):** Rendered one approve button per location in the stocktake screen so multi-location lists never half-commit silently.
- **L6 (Auto-Lock Warning & Focus Trap):** Added 30-second warning toast before 15m idle lock and `Tab` focus trap inside the lock overlay while preserving mounted `PosScreen` cart state.
- **L10 & L11 (Purchases & Suppliers):** Added `paymentAccountCode` selector support (default `CASH_MAIN`), stored landed `effectiveUnitCost` in `Product.purchaseCost`, and added normalized Arabic supplier matching (`أإآ/ى/ة` + collapsed whitespace).

### Still Open (Follow-Up / Hardware UAT)

- **L1:** Damaged stock write-off/disposal workflow (`damagedQty` exit + expense loss).
- **L7:** Physical print UAT on 3+ page A4 report and real 80mm/58mm thermal printers.
- **L8:** `apps/backend/src/utils/async-handler.ts` exists with unit tests but is not yet wired into route files.
- **Future:** `N1-old` (`runtime-data/product-images/` inside `.msebkp`), `#24` (`sales_invoices.paymentMethod` DB column), `R3` (partial unique open-shift index), `#27` (isolated PostgreSQL `_test` integration tests), and Windows `.exe` packaging.

## [1.0.0-rc5] — 2026-12-27

### Fixed (Review Hardening `S1`–`S6`, `S8` visibility, `S9`–`S11`)

- **S1 (Cash Sale Commission Default):** Made `paidAmount` optional in `POST /api/v1/sales/invoices` so cash sales without an explicit paid amount default server-side to `totals.customerPayable` (eliminating phantom receivables when seller commission > 0). Frontend omits `paidAmount` for cash sales when left blank.
- **S2 (`collectInvoicePayment` Concurrency & Missing Account Guard):** Rejected missing treasury accounts with `400 ACCOUNT_NOT_FOUND` instead of silently skipping. Moved optimistic `salesInvoice.updateMany({ where: { id, remainingAmount } })` before posting treasury/shift/commission rows, returning `409 CONCURRENT_COLLECTION_CONFLICT` on concurrent payments.
- **S3 (Auto-Lock Overlay & PIN Bypass Fix):** Rendered `PinLoginScreen` as a fixed full-screen overlay (`z-[100]`) instead of unmounting `App`, preserving `PosScreen` cart, customer inputs, and `idempotencyKey` after 15m idle lock. Removed `onCancel` bypass when a session is locked.
- **S4 (Single-Item Stocktake Concurrency Guard):** Added optimistic `stockBalance.updateMany({ where: { id, lastMovementAt } })` to `POST /api/v1/reports/stocktake/approve`, returning `409 STALE_STOCKTAKE_CONFLICT` on concurrent movement.
- **S5 (`approve-batch` Tightening):** Added max 500 items cap, duplicate `productId` rejection (`400 DUPLICATE_PRODUCT_IN_BATCH`), strict `locationCode` lookup (`400 LOCATION_NOT_FOUND`), explicit `404 PRODUCT_NOT_FOUND` rollback instead of silent `continue`, and updated UI to submit only explicitly counted rows.
- **S6 (Treasury Free-Text Collection):** Added `X-Deprecated-Endpoint` response header directing callers to `POST /api/v1/sales/invoices/:id/collect`.
- **S8 (Damaged Quarantine Visibility):** Exposed `damagedQty` from `GET /api/v1/inventory/balances`, displayed a **تالف (عزل)** column in `InventoryBalancesScreen`, and included the quarantined quantity in `SALES_RETURN_QUARANTINE` `reasonAr`. Full damaged write-off/disposal workflow remains open.
- **S9 (Named `@page` Print Margins):** Added dedicated `@page sticker` (`58mm auto`, `2mm` margin) + `.sticker-print-target` (`54mm`), restored `@page thermal` bleed (`3mm` margin, `72mm` width), and reclaimed A4 table width (`6mm` page margin, `8mm` padding). Physical printer UAT on 80mm/58mm/A4 remains open.
- **S10 (Sliding Session TTL & PIN-Change Revocation):** Added sliding TTL renewal in `SessionStore.get()` when remaining lifetime drops below half of `SESSION_TTL_MS`, and wired `sessions.revokeAllForUser(user.id, req.authToken)` in `POST /api/v1/auth/change-pin`.
- **S11 (`413 PAYLOAD_TOO_LARGE`):** Handled `entity.too.large` in Express global error handler with a clear Arabic message instead of `500 INTERNAL_ERROR`.

### Still Open (Pending PO Decision / Next Iteration)

- **S7:** Server-side catalog pricing vs. negotiated price override decision.
- **S8 (Write-Off):** Dedicated damaged stock disposal/write-off workflow.
- **S9 (Hardware UAT):** Physical print verification on 80mm thermal, 58mm sticker, and A4 printers.
- **Future:** `N1` (`runtime-data/product-images/` inside `.msebkp`), `#24` (`sales_invoices.paymentMethod` DB column), `R3` (partial unique open-shift index), `#27` (PostgreSQL `_test` integration tests), and Windows `.exe` installer packaging.

## [0.1.0-phase00] — 2026-12-18

### Added (Phase 00 — Project Foundations & Architecture)

- Preserved original `Equipment_ERP_PRD_V1.0.md` in `docs/requirements/` and classified all 19 supplied raw brand, showroom, product, workshop, handwritten-record, and video files with SHA-256 manifest in `docs/design/ASSET_MANIFEST.md`.
- Initialized GitHub-ready npm-workspaces TypeScript monorepo (`apps/desktop`, `apps/frontend`, `apps/backend`, `packages/shared-types`, `packages/validation`, `packages/shared-config`, `prisma/`).
- Configured Express.js local REST foundation (`/api/v1/health`, `/api/v1/openapi.json`, `/api/v1/docs`) with separated runtime directory provisioning and non-crashing PostgreSQL health probe.
- Configured hardened Electron desktop shell (`contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, offline CSP, explicit frozen preload IPC bridge).
- Built minimal Arabic RTL React application shell (`dir="rtl"`, `lang="ar"`) with locally bundled **Cairo** font (`400/500/600/700` + SIL OFL 1.1 license), official `مودرن أستور` logo, initial `shadcn/ui` primitives (`Button`, `Card`, `Badge`, `Input`), Zustand store, and offline-ready TanStack Query client (`networkMode: 'always'`).
- Authored complete architecture, offline strategy, database strategy, core business rules, UX/design system, 27-screen inventory, testing strategy, `AGENTS.md`, 14-phase `IMPLEMENTATION_PLAN.md`, and `PHASE_00_REPORT.md`.

## [1.0.0-rc1] — 2026-12-23

### Added (Phases 01 – 13)

- **Phase 01:** Complete Arabic RTL `shadcn/ui` design system, collapsible 11-section sidebar grouping all 27 screens, 2-role (`OWNER` | `STAFF`) layout toggle, `80mm` & `A4` print preview frames.
- **Phase 02:** Production PostgreSQL `prisma/schema.prisma`, versioned initial SQL migration (`48.5 KB`) with `CHECK` constraints, and safe zero-invented-stock seed script (`prisma/seed/index.ts`).
- **Phase 03:** `scrypt` PIN auth, 5-attempt lockout, mandatory bootstrap `1234` PIN change, backend `OWNER`/`STAFF` RBAC, decoupled Employee management (`#01`, `#23`).
- **Phase 04:** Products, Categories, Dynamic Attributes, transactional `OPENING` stock movement, and strict `STAFF` cost redaction (`#07`, `#08`, `#09`).
- **Phase 05:** MWA costing engine, landed transport cost allocation, non-negative stock guard, and idempotent purchase receipts (`#10`, `#11`, `#13–#15`).
- **Phase 06:** Fast POS, mandatory credit-sale phone (`OD-02`), immutable confirmed invoices (`409`), additive seller commission allocation (`1,000 + 2% = 1,020`), and zero-commission-leak 80mm thermal receipts (`#03–#05`, `#16–#17`).
- **Phase 07:** Atomic Assembly Orders & BOM templates (`ERP-21`: zero double deduction on finished SKU sale) (`#18–#20`).
- **Phase 08:** Maintenance intake with mandatory phone, privacy-safe `MNT-` physical device tag (no phone), actual-use spare-part deduction (`ERP-29`: zero second deduction on invoice) (`#21–#22`).
- **Phase 09:** `OWNER`-only linked sales returns, quarantine routing, proportional commission reversal, and `OD-04` credit-sale collection eligibility (`#06`).
- **Phase 10:** `OWNER`-only Treasury separating physical Cash Drawer from `Vodafone Cash` / `InstaPay`, shift close variance reason enforcement, and operating expenses (`#24–#25`).
- **Phase 11:** Stale-stocktake conflict guard (`409`), operational profit calculation (`FR-REP-03`), and offline Arabic RTL `ExcelJS` `.xlsx` export (`#12`, `#26`).

## [1.0.0-rc2] — 2026-12-24

### Added & Connected (Live PostgreSQL Wiring, Real UX & Release Readiness)

- **Live PostgreSQL 18 Connected:** Applied `20261223000000_phase02_initial_schema` to `modern_store_erp` (`127.0.0.1:5432`) and ran safe zero-invented-stock seed (`owner` / `1234`).
- **Full Prisma `$transaction` Repositories:** Replaced all remaining in-memory default adapters with real PostgreSQL repositories (`sequence.service.ts`, `inventory.repository.ts`, `sales.repository.ts`, `assembly.repository.ts`, `maintenance.repository.ts`, `treasury.repository.ts`, `returns.repository.ts`, `reports.repository.ts`) while preserving `createMemory*Store` for fast isolated unit tests.
- **New Backend Endpoints:**
  - `GET /api/v1/sales/daily-summary?date=YYYY-MM-DD` (combines `POS_SALE` + `MAINTENANCE` invoices in `Africa/Cairo`).
  - `GET /api/v1/sales/customers`, `GET /api/v1/sales/customers/:id/invoices`, `POST /api/v1/sales/invoices/:id/collect` (credit collection linked to active `CashShift` + `OD-04` commission eligibility).
  - `GET /api/v1/inventory/purchases`, `GET/POST /api/v1/inventory/suppliers`.
  - `GET/POST /api/v1/assembly/templates` (versioned BOM templates).
  - `PATCH /api/v1/maintenance/orders/:id/status` (workshop status transitions + `deliveredAt`).
  - `GET /api/v1/reports/live-profit?from=...&to=...` (real COGS & operating expenses operational profit).
  - `GET/PUT /api/v1/settings`, `GET /api/v1/settings/dashboard-summary`, `GET /api/v1/settings/backups`, `POST /api/v1/settings/backup-now` (`pg_dump` + `AES-256-GCM`, defaults to `Desktop\ModernStore-Backups`, 30-copy manual retention keeping all safety/pre-upgrade copies), and `POST /api/v1/settings/restore-backup` (`PRE_RESTORE_SAFETY` snapshot + `psql --single-transaction`).
- **Frontend Live Wiring & UX Fixes:**
  - Added Header **تسجيل الخروج** button, physical keyboard + **Show/Hide PIN** toggle on `#01`, and **تغيير رمز الدخول (PIN)** inside Settings.
  - Added live **مبيعات اليوم** (`DailySalesScreen`) and dedicated **الآجل** (`CreditInvoicesScreen`, clickable from Dashboard KPI card).
  - Added real inline **إضافة موظف**, **إضافة تصنيف**, **إضافة منتج**, **POS cart & checkout**, **فواتير الشراء** (separate history tab + supplier `<datalist>` autocomplete), **multi-component Assembly cart + printable 80mm slip**, **BOM Templates**, **Maintenance parts + labor + status auto-link**, **Stocktaking live variance screen**, and **Live Operational Profit A4 report**.
  - Plain Arabic translations for all stock movement types and locations (`المعرض`, `المخزن الرئيسي`, `الورشة`).
  - **Bug Fixes:** Fixed multi-location stock deduction fallback in Maintenance & Assembly (`SHOWROOM` vs `WORKSHOP` `المتاح: 0` mismatch) and fixed blank A4 report print regression by adding `.a4-print-target` alongside `.thermal-print-target` in `@media print`.
- **Desktop Packaging Prep:** Updated `apps/desktop/src/main.ts` to supervise packaged local backend (`fork`) and stop cleanly on exit; added `backend/dist` & `prisma` to `extraResources`.
- **Expanded Tests:** Added `settings.test.ts`, `sequence.service.test.ts`, `worst-case-scenarios.test.ts`, `features-unit.test.tsx`, `worst-case-ui.test.tsx`, and `print-reports.test.tsx` → **`25/25` test files, `60/60` tests passing**.
- **Phase 12:** `AES-256-GCM` + `SHA-256` encrypted backup/restore crypto engine and `#27` Settings & Backup policy screen (`OD-07`).
- **Phase 13:** Final acceptance traceability matrix, security audit (`PHASE_13_FINAL_RELEASE_REPORT.md`), and plain-Arabic Quick-Start Guide (`QUICK_START_AR.md`).

## [1.0.0-rc3] — 2026-12-26

### Added & Improved (Power BI Dashboard, Accordion Navigation, Standard Receipts & Non-Technical UX)

- **Offline Power BI Analytics Dashboard (`OWNER` only):** Added `GET /api/v1/reports/dashboard-analytics?days=7|30|90` (`reports.repository.ts`, `reports.route.ts`) and Recharts `PowerBiDashboard` with plain Egyptian Arabic labels and 1-line helper explanations: 3-bar-per-day chart (`مكسب اليوم` | `مصروفات اليوم` | `المتبقي لليوم`), Profit Bridge waterfall, Revenue/Expenses donuts, AR Aging buckets, Treasury balances, Top Products, Maintenance status pipeline, Employee performance, and Low-Stock alerts.
- **Accordion Sidebar Navigation & Scroll-to-Top (`App.tsx`):** Converted the right-hand sidebar into expandable sub-lists (`Sub-list`) under each section, removed duplicate in-page `SectionTabs`, removed the dev `المرحلة 12 (Backup & Settings)` header badge, and added automatic scroll-to-top on navigation.
- **RTL Numeric Stepper (`NumberStepper`):** Reusable `+` (right, green) / `-` (left, red) stepper replacing native browser spinner arrows across POS cart, product opening stock, purchase quantities, stocktaking counts, assembly orders, and BOM templates.
- **Action Impact Feedback (`ToastContainer` / `toast.store.ts`):** Added structured `impacts` list (`الأثر المسجّل:`) to action toasts system-wide (catalog, images, POS, credit collection, purchases, suppliers, assembly, BOM templates, maintenance, stocktaking, treasury shifts & expenses).
- **Standard 80mm Thermal Receipt & Device Sticker (`print-preview-frames.tsx`):** Added `StandardThermalReceipt` (4-column `الصنف | ك | سعر | إجمالي` table, Cairo timestamp, auto-generated code, operator/receiver attribution, deterministic offline SVG barcode, zero commission/cost leakage) and `DeviceStickerLabel` (links product code + invoice code for warranty/maintenance returns). Applied across POS, Sales Invoices, Daily Sales, Credit, Customer Sub-Page, Purchases, Assembly Orders, and Maintenance Invoices.
- **Auto-Generated SKU Product Codes (`product-form-screen.tsx`):** Read-only sequential codes by product type (`RDY-00001`, `ASM-00001`, `PRT-00001`, `SRV-00001`).
- **Staff Attribution Autocomplete (`StaffNameInput`):** Offline `<datalist>` suggesting active employees from `/employees` while allowing free text entry (applied to POS `القائم بالبيع` and Purchases `المستلم`).
- **Offline Base64 Product Images (`product-images.ts`):** Local Canvas JPEG compression stored in browser `localStorage` (zero DB migration required), shown in catalog, POS, assembly picker, and Product Detail Sub-Page.
- **Dedicated Detail Sub-Pages:** Full standalone sub-pages for **Products** (image, prices, stock, cost for `OWNER` only, printable device sticker), **Customers** (profile KPIs, sales & maintenance invoice history, print & collect), and **Suppliers** (profile KPIs, purchase invoice history).
- **Reusable Searchable `ProductPickerGrid`:** Instant search, category chips, thumbnails, stock badges, and cart counters scaling to 250+ SKUs; wired into POS, Assembly Orders, and BOM Templates.
- **Assembly & BOM Templates Overhaul (`assembly-screens.tsx`):** Plain-Arabic explanations (`مثال كمبروسر`), 3-step guided Assembly flow, multi-component BOM templates (`قالب التجميع`), and one-click template loading inside Assembly Orders.
- **Maintenance Warranty Sticker Link (`maintenance-screens.tsx`):** Optional `رقم فاتورة البيع / ملصق الجهاز` field on intake while keeping customer phone off exposed physical tags (`FR-MNT-02`).
- **Interactive Stocktaking & Periodic Reports (`reports-screens.tsx`):** Live variance summary, post-approval impact log panel (`قبل ← بعد`), Daily/Monthly/Annual/Custom period buttons with plain-Arabic reading guides, and self-explanatory A4 report rows.
- **Tests:** Added `dashboard.test.tsx` and `system-simulation.test.tsx` (250-SKU isolated fixtures respecting `ERP-19`) → **`27/27` test files, `70/70` tests passing**.

## [1.0.0-rc4] — 2026-12-27

### Security, Integrity & Reliability Hardening (Audit Passes 2 – 5)

- **Server-Authoritative Commissions (`#1`, `F2`):** `sales.repository.ts` now looks up `Employee.commissionRatePct` inside the transaction (checking `isActive`); client-supplied rates are ignored and removed from POS payload. `STAFF` cannot attribute sales to another employee.
- **Atomic Stock Deltas on All 5 Paths (`#3`, `F5`):** Converted sales, assembly, maintenance, purchase receipts, and sales returns (saleable & damaged) to atomic `increment`/`decrement` using DB-returned `balanceAfter`. Aggregated duplicate product lines in sales and BOM components (`#30`) before validation, mapping `chk_stock_balances_on_hand_non_negative` to `409 INSUFFICIENT_STOCK`.
- **Server-Sourced Receipts & Idempotency (`N2`, `N6`, `#12`):** POS builds printed receipts strictly from saved server invoice fields (`code`, `paidAmount`, `remainingAmount`, `createdAt`, `sellerName`, `totals.lines`). Hoisted `idempotencyKey` per form session in POS, Assembly, Purchases, and Credit Collections (`treasury_transactions.idempotency_key`).
- **Return Refund Netting & Customer Balance (`R1`, `R6`, `R7`, `#10`, `#11`):** Added `calculateReturnSettlement` (`returns-settlement.test.ts`) to reduce remaining debt first and refund only the excess in cash while decrementing `paidAmount` and `CASH_MAIN`. Switched `listCustomers` to `sum(remainingAmount)`. Added optimistic `returnedQty` guard and atomic decrements.
- **DST-Aware `Africa/Cairo` Dates (`F4`, `#14`, `#15`):** Added `cairo-date.ts` (`cairo-date.test.ts`) resolving UTC+2 / UTC+3 dynamically with transition-night re-check; applied to Dashboard Analytics, Daily Summary, and `/reports/live-profit`. Subtracted returned base amounts from revenue in both profit reports.
- **Single-Session Batch Stocktake (`#7`, `N4`, `F3`):** Added real `prisma.$transaction` persistence and `POST /api/v1/reports/stocktake/approve-batch` with optimistic `lastMovementAt` concurrency guard; UI displays server-returned `balanceBefore`/`balanceAfter` and `sessionCode`.
- **Product Image API (`N1`, `F1`):** Added `POST/GET /api/v1/catalog/products/:id/image` storing files in `runtime-data/product-images/` indexed in PostgreSQL `product_images`; moved `GET` above `requireAuth()` so `<img>` renders cleanly offline; removed `localStorage` image storage.
- **Treasury, Actor Attribution & Restore (`#2`, `#4`, `#8`, `#9`, `R5`):** Prevented opening duplicate shifts (`409 SHIFT_ALREADY_OPEN`), stopped overwriting `CASH_MAIN` balance on shift open, passed `actorId` across sales, purchases, treasury, returns, assembly, and maintenance, and added `--clean --if-exists` to `pg_dump` + `--set=ON_ERROR_STOP=1` to `psql`.
- **Operational Hardening (`#13`, `#19`, `#20`, `#21`, `#26`, `#34`, `#37`, `#38`, `N5`, `N8`):** Added Prisma error translator (`prisma-errors.ts` + tests), `asyncHandler` (`async-handler.ts` + test), global Express error handler, `SessionStore.pruneExpired()` + `revokeAllForUser()`, `1mb` JSON limit, 5s `/health` timeout, 15m auto-lock timer, POS cash change display, named `@page thermal` (`80mm auto`) / `@page a4` print rules, and raw-text decimal entry in `NumberStepper`.
- **Verification:** **`31/31` test files, `83/83` tests passing**, `0` typecheck errors, `0` lint errors.
