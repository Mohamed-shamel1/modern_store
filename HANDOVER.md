# Project Handover & Continuation Guide (`HANDOVER.md`)

**Project:** Modern Store Desktop ERP (`مودرن أستور — نظام إدارة المعدات وقطع الغيار والتجميع والصيانة`)  
**Last Updated:** 27 December 2026  
**Status:** Software complete, hardened across four audit passes, and connected to live **PostgreSQL 18** (`modern_store_erp` at `127.0.0.1:5432`). All `31/31` test suites (`83/83` tests), `typecheck`, and `lint` pass with `0` errors (1 non-blocking `react-refresh` warning in `print-preview-frames.tsx`). Includes server-authoritative commission rates, atomic stock deltas on all 5 write paths, netted partial-payment return refunds, DST-aware `Africa/Cairo` dates, single-session batch stocktake with optimistic concurrency guard, `product-images` API + disk storage, 15-minute auto-lock, named `@page` print CSS, Prisma error translator, `SessionStore` pruning, and tightened `1mb` JSON limit. Remaining optional items: packaging Windows `.exe` (`electron.exe` download), physical 80mm USB thermal printer UAT, `tar` archiving of `runtime-data/product-images/` inside `.msebkp`, DB migration for `sales_invoices.paymentMethod` & partial unique open-shift index, and isolated PostgreSQL `_test` integration tests.

> **For the next developer or AI agent:** Read [`AGENTS.md`](./AGENTS.md), [`docs/product-decisions/DECISIONS.md`](./docs/product-decisions/DECISIONS.md), and [`docs/business-rules/CORE_BUSINESS_RULES.md`](./docs/business-rules/CORE_BUSINESS_RULES.md) before modifying code. Never invent seed stock/prices, never bypass `OWNER`/`STAFF` RBAC, and never commit `.env`, `runtime-data/`, backups, or handwritten ledger photos.

---

## 1. Quick Start for Anyone Taking Over

```powershell
# 1. Install dependencies (Node >= 20 LTS, npm >= 10)
npm install

# 2. Sync offline Cairo fonts (already synced in repo)
npm run fonts:sync

# 3. Run all quality checks
npm run format:check
npm run lint
npm run typecheck
npm run build
npm test

# 4. Run dev servers (Frontend: http://127.0.0.1:5173 | Backend: http://127.0.0.1:4100/api/v1)
npm run dev

# 5. Launch Electron desktop shell (optional)
npm run dev:desktop
```

### Setting Up Local PostgreSQL 16 (First Time)

- **Automated script (Run PowerShell as Administrator):**
  ```powershell
  powershell -ExecutionPolicy Bypass -File "F:\modern_store\scripts\installation\setup-postgres.ps1"
  ```
- **Manual steps:** Install PostgreSQL 16 (`127.0.0.1:5432`, UTF-8 database `modern_store_erp`), copy `.env.example` → `.env`, set `DATABASE_URL`, then run:
  ```powershell
  npm run db:migrate:deploy
  npm run db:seed
  ```
- **First Login:** Account `owner`, bootstrap PIN **`1234`** (the app forces an immediate PIN change on first login!).

---

## 2. What Has Been Completed (Exact Summary)

### A. Discovery, Assets & Governance

- Preserved original PRD (`docs/requirements/Equipment_ERP_PRD_V1.0.md`) unchanged.
- Organized all 19 supplied business/product/workshop/ledger reference files with SHA-256 manifest in [`docs/design/ASSET_MANIFEST.md`](./docs/design/ASSET_MANIFEST.md). Handwritten debt ledger photos are isolated in `assets/reference/business-records/` (git-ignored).
- Official **vector SVG logos** integrated in `assets/branding/` and `apps/frontend/public/branding/` (6 transparent variants: `full`, `horizontal`, `icon` × `dark`/`light`):
  - Exact brand colors: **Matte Jet Black `#121214`**, **Industrial Red `#DC2626`**, **Crisp White `#FFFFFF`**.
- Bundled **Cairo** Arabic/Latin `.woff2` font files (`400/500/600/700` + SIL OFL 1.1 license) locally — zero runtime CDNs.

### B. Approved Product Owner Decisions (Locked 2026-12-22)

Full register in [`docs/product-decisions/DECISIONS.md`](./docs/product-decisions/DECISIONS.md):

- **`OD-01`:** Seller commission surcharge (`1,000 + 2% = 1,020 EGP`) proportionally allocated into customer-facing receipt line totals; never labelled as "employee commission" (`ERP-28`).
- **`OD-02`:** Customer phone **mandatory** on **Credit sales (`آجل`)** and **Maintenance intake (`استلام صيانة`)**; optional on paid cash sales.
- **`OD-03` (Simplified 2-Role Model):** Only **`OWNER` (صاحب المحل — full unrestricted access)** and **`STAFF` (موظف تشغيل — merged Cashier + Workshop)**. `Employee` staff records remain decoupled from optional PIN login accounts (`ERP-03`).
- **`OD-04`:** Credit-sale commissions accrue as `PENDING_COLLECTION` and unlock as `ELIGIBLE_PAYABLE` proportionally on cash collection.
- **`OD-05`:** Receipt header uses official `مودرن أستور` branding; shop address/phones/policies editable in Settings. _(Business card uploaded separately with owner contact details — enter in Settings DB rather than hardcoding in source.)_
- **`OD-06`:** Same 80mm thermal receipt printer prints both customer receipts and physical `MNT-` device tags (no phone exposed on exposed tags).
- **`OD-07`:** Encrypted `AES-256-GCM` full backups, retaining **30 daily copies + all pre-upgrade copies**, optional external USB drive, `deleteAppDataOnUninstall: false`.

### C. Completed Phases (00 – 13) & UI Upgrade

| Phase         | Built Modules                                                                                                                                                                                                                                                                                                            | Key Files                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| **00**        | npm-workspaces monorepo, ESLint/Prettier/TS/CI, hardened Electron shell, Express `/api/v1/health` + offline OpenAPI                                                                                                                                                                                                      | `package.json`, `apps/desktop/src/`, `apps/backend/src/app.ts`                                                              |
| **01**        | Arabic RTL `shadcn/ui` design system, `DataTable`, keyboard `SearchableCombobox`, `ConfirmDialog`, `CollapsibleSection`, `ThermalPreviewFrame` (80mm), `A4PreviewFrame`                                                                                                                                                  | `apps/frontend/src/components/`                                                                                             |
| **02**        | Production PostgreSQL Prisma schema (all 9 ERP domains), initial versioned SQL migration (`48.5 KB`) + `CHECK` constraints, safe zero-invented-stock seed                                                                                                                                                                | `prisma/schema.prisma`, `prisma/migrations/`, `prisma/seed/index.ts`, `docs/database/ERD.md`                                |
| **03**        | `scrypt` PIN hashing, 5-attempt lockout (`429`), forced `1234` change, `OWNER`/`STAFF` RBAC middleware, decoupled Employee CRUD & `#01 PIN Login` / `#23 Employees` UI                                                                                                                                                   | `apps/backend/src/routes/auth.route.ts`, `employees.route.ts`, `apps/frontend/src/features/auth/`, `employees/`             |
| **04**        | Catalog API, categories & dynamic attributes, atomic `OPENING` stock ledger on creation, `STAFF` cost redaction, progressive-disclosure `#07–#09` screens                                                                                                                                                                | `apps/backend/src/routes/catalog.route.ts`, `services/catalog.repository.ts`, `apps/frontend/src/features/catalog/`         |
| **05**        | MWA costing, exact-piastre landed transport allocation, non-negative stock guard, idempotent purchase receipts, `#10–#11`, `#13–#15` screens                                                                                                                                                                             | `apps/backend/src/utils/inventory-math.ts`, `routes/inventory.route.ts`, `apps/frontend/src/features/inventory/`            |
| **06**        | Sales commission allocation math (`1,000+2%=1,020`), customer thermal receipt privacy (`ERP-28`), credit phone enforcement, immutable confirmed invoices (`409`), `#03–#05`, `#16–#17` screens                                                                                                                           | `apps/backend/src/utils/sales-math.ts`, `routes/sales.route.ts`, `apps/frontend/src/features/sales/`                        |
| **07**        | Atomic Assembly Order completion (`ERP-21`: zero double deduction on finished SKU sale), `#18`, `#20` screens                                                                                                                                                                                                            | `apps/backend/src/routes/assembly.route.ts`, `apps/frontend/src/features/assembly/`                                         |
| **08**        | Maintenance intake (`MNT-`), mandatory phone, privacy-safe physical device tag (no phone), actual-use part deduction (`ERP-29`: zero second deduction on invoice), `#21–#22` screens                                                                                                                                     | `apps/backend/src/routes/maintenance.route.ts`, `apps/frontend/src/features/maintenance/`                                   |
| **09**        | `OWNER`-only linked sales returns, net-returnable bounds, quarantine routing, proportional commission reversal, `OD-04` credit collection eligibility, `#06` screen                                                                                                                                                      | `apps/backend/src/utils/returns-commissions-math.ts`, `routes/returns.route.ts`, `apps/frontend/src/features/returns/`      |
| **10**        | `OWNER`-only Treasury separating physical Cash Drawer from `Vodafone Cash` / `InstaPay`, shift close variance reason enforcement, expenses, `#24–#25` screens                                                                                                                                                            | `apps/backend/src/routes/treasury.route.ts`, `apps/frontend/src/features/treasury/`                                         |
| **11**        | Stale-stocktake conflict guard (`409`), operational profit math (`FR-REP-03`), offline Arabic RTL `ExcelJS` `.xlsx` export, `#12`, `#26` screens                                                                                                                                                                         | `apps/backend/src/routes/reports.route.ts`, `apps/frontend/src/features/reports/`                                           |
| **12**        | `AES-256-GCM` + `scrypt` + `SHA-256` encrypted backup/restore crypto engine, `#27` Settings & Backup policy screen                                                                                                                                                                                                       | `apps/backend/src/utils/backup-crypto.ts`, `apps/frontend/src/features/settings/`                                           |
| **13**        | Final PRD Section 15 acceptance traceability report & Arabic Quick-Start Operator Guide                                                                                                                                                                                                                                  | `docs/implementation-reports/PHASE_13_FINAL_RELEASE_REPORT.md`, `docs/guides/QUICK_START_AR.md`                             |
| **UI Polish** | Redesigned theme-aware **Sidebar**, **Dark/Light segmented toggle** (persisted in `localStorage`), official **SVG logos** wired everywhere (dark & light transparent variants), and **Mobile-App Responsive Shell** (sticky header, slide-over RTL drawer, fixed bottom tab bar on `<1024px`, horizontal-scrolling tabs) | `apps/frontend/src/App.tsx`, `styles/globals.css`, `stores/ui-shell.store.ts`, `components/shared/print-preview-frames.tsx` |

### D. Verification Snapshot (Actual Executed Results — 24 December 2026)

- `npm run db:validate` & `npm run db:generate` — **PASSED** (`Prisma Client v6.19.3`)
- `npm run db:migrate:deploy` & `npm run db:seed` — **PASSED** (PostgreSQL 18 `modern_store_erp` live at `127.0.0.1:5432`)
- `npm run lint` — **PASSED** (`0` errors, `0` warnings)
- `npm run typecheck` — **PASSED** (`0` errors across all 6 workspaces)
- `npm run build` — **PASSED** (`BUILD_OK` across all 6 workspaces, bundled local Cairo `.woff2`)
- `npm test` — **PASSED** (`25/25` test files, `60/60` tests)
- **NOT VERIFIED YET (Host/Hardware):**
  - `node_modules\electron\dist\electron.exe` binary download & packaged Windows NSIS `.exe` installer
  - Physical 80mm USB thermal printer printout (both `80mm` receipt/tag & `A4` report CSS verified in tests)
  - Clean-PC encrypted backup/restore drill & 14 unplugged PRD Section 15 UAT scenarios

---

## 3. Exact Remaining Items (Updated 24 December 2026)

> **Completed since 23 December handover:** Live PostgreSQL 18 connection + migration + seed, all Prisma `$transaction` repositories (`inventory`, `sales`, `assembly`, `maintenance`, `treasury`, `returns`, `reports`, `settings`, `sequence`), full frontend API wiring (including POS cart, daily sales, credit invoices + collection, purchases history + supplier autocomplete, multi-component assembly + BOM templates + 80mm slip, maintenance status/parts/labor/invoice, stocktaking, live profit A4 report, backup/restore to `Desktop\ModernStore-Backups`, and print isolation fix for both `80mm` and `A4`).

### Priority 1 — Windows `.exe` Packaging & Hardware UAT (Required for Shop Cutover)

1. Download Electron binary (`node node_modules/electron/install.js`) and build Windows installer (`npm run pack:dir -w @modern-store/desktop`).
2. Test physical **80mm USB thermal printer** (customer receipt, maintenance invoice, `MNT-` device tag without phone, assembly slip) and **A4** report printout.
3. Run all **14 PRD Section 15 acceptance tests** on the actual shop Windows 11 PC with the network cable unplugged, including a clean-machine encrypted backup restore drill from `Desktop\ModernStore-Backups`.

### Priority 2 — Optional V1.1 Enhancements (Non-Blocking)

- Product image upload & maintenance intake photo capture/upload storing files inside `ERP_RUNTIME_DATA_DIR`.
- Validated **Excel Opening Inventory Importer** (`FR-DAT-02`) with preview, duplicate detection, and row-level Arabic errors.
- Direct **Local PDF Export** (`pdfkit` / Electron `printToPDF`) instead of browser print-to-PDF.
- Automatic encrypted backup trigger on cashier shift close + double-confirm dialog before restore.

---

## 4. Critical Warnings / Do-Not-Break Rules

1. **Money & Quantity Precision:** Never use JS floating-point arithmetic without `roundMoney`/`roundQty` or `Prisma.Decimal`.
2. **Zero Double Deduction:**
   - Assembly deducts components **once** at completion; selling the assembled SKU deducts **only** the finished SKU (`ERP-21`).
   - Maintenance deducts spare parts **once** when actually used; invoicing/reprinting deducts **`0`** (`ERP-29`).
3. **Confidentiality:**
   - Customer receipts/tags must **never** display employee commission labels, rates, earnings, or purchase costs (`ERP-28`, `FR-MNT-02`).
   - Backend APIs must continue redacting `purchaseCost`, `movingAvgCost`, profits, and commissions for `STAFF` (`OD-03`).
4. **Offline-First:** Keep TanStack Query `networkMode: 'always'`, bundled Cairo fonts, and local SVGs — zero external CDN dependencies.
5. **Private Data Hygiene:** Never commit `.env`, `runtime-data/`, `backups/`, `*.sql` dumps, raw root photos/videos, or `assets/reference/business-records/`.
6. **Note on Disk Space:** This dev machine has limited free space on `C:` (~`3 GB`) and `F:` (~`2.4 GB`). After installing PostgreSQL, delete `F:\temp\postgresql-16.16-4-windows-x64.exe` and `F:\temp\WinGet\` to reclaim ~`780 MB`.
