# Phased Implementation Plan (`IMPLEMENTATION_PLAN.md`)

**Project:** Modern Store Desktop ERP (`مودرن أستور — نظام إدارة المعدات وقطع الغيار والتجميع والصيانة`)  
**Governance Rule:** No phase may begin until the preceding phase's **Approval Checkpoint** is explicitly signed off by the Product Owner and any blocking decisions in [`docs/product-decisions/OPEN_DECISIONS.md`](./docs/product-decisions/OPEN_DECISIONS.md) are resolved.

---

## Roadmap Overview

```mermaid
flowchart LR
  P00["Phase 00\nFoundations"] --> P01["Phase 01\nDesign System & Shell"]
  P01 --> P02["Phase 02\nDatabase & ERD"]
  P02 --> P03["Phase 03\nAuth, Roles & Staff"]
  P03 --> P04["Phase 04\nCatalog & Attributes"]
  P04 --> P05["Phase 05\nInventory & Purchases"]
  P05 --> P06["Phase 06\nCustomers & POS"]
  P05 --> P07["Phase 07\nAssembly & BOM"]
  P06 --> P08["Phase 08\nMaintenance & Tags"]
  P07 --> P08
  P06 --> P09["Phase 09\nReturns & Commissions"]
  P08 --> P09
  P09 --> P10["Phase 10\nTreasury & Expenses"]
  P10 --> P11["Phase 11\nStocktaking & Reports"]
  P11 --> P12["Phase 12\nBackup & Installer"]
  P12 --> P13["Phase 13\nUAT & V1 Release"]
```

---

## Phase 00 — Project Foundations and Architecture _(CURRENT PHASE — COMPLETED)_

- **Scope:** Inspect requirements and all supplied visual assets; organize files without deleting sources; scaffold npm-workspaces monorepo (`desktop`, `frontend`, `backend`, `shared-types`, `validation`, `shared-config`, `prisma`); configure Electron security, Express `/api/v1/health` + offline OpenAPI, React Arabic RTL shell with bundled Cairo font, linting/formatting/testing foundations, and comprehensive project documentation.
- **Dependencies:** Supplied `Equipment_ERP_PRD_V1.0.md` and raw business photographs/videos/branding.
- **Deliverables:** Organized `assets/` & `docs/`, compiling monorepo workspaces, locked `package-lock.json`, local `/api/v1/health` endpoint, minimal RTL Cairo application shell, `AGENTS.md`, `IMPLEMENTATION_PLAN.md`, and `PHASE_00_REPORT.md`.
- **Main Tasks:**
  1. Classify 19 raw files + brand attachment with SHA-256 verification and privacy protection for handwritten financial ledgers.
  2. Configure TypeScript, ESLint 9, Prettier, Vitest, Supertest, Playwright, and GitHub Actions CI.
  3. Build Phase 00 Express health/storage/OpenAPI server, hardened Electron preload bridge, and React RTL shell.
  4. Document architecture, offline strategy, DB strategy, core business rules, UX/design system, 27-screen inventory, and open PO decisions.
- **Business Rules:** Preserve approved PRD unchanged; zero invented stock/prices; strict separation of runtime user data from source code; zero runtime CDNs.
- **Testing Requirements:** Prisma schema validation & client generation, ESLint, Prettier check, TypeScript typecheck across all 6 workspaces, full production builds, and Vitest + Supertest health/validation/RTL shell tests.
- **Acceptance Criteria:** All Phase 00 checklist items in Section 19 verified; zero fabricated ERP business logic prematurely introduced.
- **Approval Checkpoint:** Product Owner reviews `PHASE_00_REPORT.md` and `OPEN_DECISIONS.md` and explicitly authorizes Phase 01 (and/or Phase 02).

---

## Phase 01 — UX Design System and Application Shell

- **Scope:** Complete the reusable Arabic RTL `shadcn/ui` component library, responsive desktop layout (`1366×768` & `1920×1080`), client-side routing skeleton for the 11 grouped navigation sections, keyboard shortcut framework, print-preview containers (80mm thermal & A4), and empty/loading/error/confirmation dialog patterns.
- **Dependencies:** Phase 00 approval.
- **Deliverables:** Full `components/ui/*` & `components/shared/*` library (`Button`, `Input`, `Select`, `Combobox`, `DataTable`, `Dialog`, `ConfirmDialog`, `StatusBadge`, `PageHeader`, `EmptyState`, `Skeleton`, `Toast`, `ThermalPreviewFrame`), RTL router shell, and interactive component showcase/tests.
- **Main Tasks:**
  1. Implement accessible RTL Radix/`shadcn/ui` primitives styled with Cairo typography and `مودرن أستور` color tokens.
  2. Build keyboard-navigable searchable combobox and high-contrast RTL data table with tabular EGP formatting.
  3. Build standardized Arabic confirmation dialog for irreversible actions and toast notification system.
  4. Verify comfortable layout density at `1366×768` and `1920×1080` viewports.
- **Business Rules:** Plain Arabic labels only; icon + text pairing on primary actions; zero overcrowded widgets; progressive-disclosure form primitives (`CollapsibleSection`).
- **Testing Requirements:** Vitest + Testing Library RTL accessibility/keyboard tests for all shared components; Playwright viewport rendering tests at `1366×768` and `1920×1080` with external network blocked.
- **Acceptance Criteria:** Every shared UI primitive renders natively in RTL with Cairo font, passes WCAG AA contrast, and supports full keyboard navigation.
- **Approval Checkpoint:** Product Owner reviews visual shell & component ergonomics before domain screens are built.

---

## Phase 02 — Database Design, ERD, and Migrations

- **Scope:** Design and approve the complete PostgreSQL relational schema, constraints, indexes, sequences, audit tables, and initial Prisma migrations + safe category/location bootstrap seed.
- **Dependencies:** Phase 00 approval; resolution of schema-impacting items in `OPEN_DECISIONS.md` (`OD-01`–`OD-04`).
- **Deliverables:** `docs/database/ERD.md` (complete entity-relationship diagrams & column dictionary), production `prisma/schema.prisma`, initial versioned SQL migration in `prisma/migrations/`, and non-invented category/location seed script in `prisma/seed/`.
- **Main Tasks:**
  1. Model Staff, Login Accounts, Fixed Roles, Audit Logs, and Shop Settings/Document Sequences.
  2. Model Categories, Typed Dynamic Attributes, Products, Variants, Units, and Logical Locations (`المعرض`, `المخزن`, `الورشة`).
  3. Model Stock Balances, Append-Only Stock Movements, Stocktake Sessions, Suppliers, Purchase Orders/Invoices/Receipts/Returns.
  4. Model Customers, Sales Invoices, Sales Returns, BOM Templates (versioned), Assembly Orders, Maintenance Orders/Photos/Parts/Services, Commission Snapshots/Settlements, Treasury Accounts, Cashier Shifts, and Expenses.
  5. Add PostgreSQL `CHECK` constraints (non-negative stock, valid percentages, `NUMERIC(14,2)` money, `NUMERIC(14,3)` quantities) and `idempotency_key` unique indexes.
- **Business Rules:** UUID primary keys + unique stable human document numbers; zero `Float` money columns; UTC `TIMESTAMPTZ`; seed categories/locations/bootstrap-PIN only (never fabricated stock quantities or prices per `ERP-19`).
- **Testing Requirements:** Migration apply & rollback safety verification on local PostgreSQL; constraint violation tests proving DB rejects negative stock balances and duplicate document references.
- **Acceptance Criteria:** `prisma migrate deploy` applies cleanly on an empty PostgreSQL 16+ database; ERD covers 100% of PRD functional requirements (`FR-CAT` through `FR-BKP`).
- **Approval Checkpoint:** Product Owner approves complete ERD and database constraints before domain API implementation begins.

---

## Phase 03 — Authentication, Fixed Roles, and Employee Management

- **Scope:** Implement PIN login (`#01`), session auto-lock, mandatory bootstrap PIN (`1234`) change flow, offline Owner PIN recovery mechanism, backend fixed-role authorization middleware (`OWNER`, `ADMIN`, `CASHIER`, `WORKER`), and Employee management (`#23` staff profile & PIN assignment portion).
- **Dependencies:** Phase 01 & Phase 02 approval; confirmation of exact role matrix (`OD-03`).
- **Deliverables:** Backend `auth` & `employees` modules, PIN hashing (Argon2/bcrypt) + brute-force rate limiter, role guard middleware, `#01 PIN Login` screen, mandatory PIN-change screen, and `#23 Employees` directory CRUD.
- **Main Tasks:**
  1. Build hashed PIN verification, failed-attempt lockout counter, and inactivity lock screen.
  2. Enforce first-login PIN change when `mustChangePin === true` (bootstrap `1234`).
  3. Separate `Employee` records (sellers, technicians) from optional `UserAccount` login credentials (`ERP-03`).
  4. Implement backend role middleware and audit logging recording both `operatorUserId` and attributed `employeeId`.
- **Business Rules:** Fixed roles only (no dynamic permission editor); deactivated staff cannot log in or be newly selected, while all historical invoices/repairs remain intact; zero plaintext PIN storage.
- **Testing Requirements:** Supertest role-boundary suite verifying `CASHIER` and `WORKER` receive `403` on cost/admin endpoints; Playwright flow verifying bootstrap PIN `1234` forces immediate change.
- **Acceptance Criteria:** Matches PRD Section 15 acceptance test _"User PIN/role"_.
- **Approval Checkpoint:** Product Owner verifies PIN login ergonomics and role restrictions.

---

## Phase 04 — Products, Categories, and Dynamic Product Specifications

- **Scope:** Implement Categories & Dynamic Typed Attributes (`#09`), Products Catalog (`#07`), progressive-disclosure Create/Edit Product (`#08`), local product image upload to persistent runtime storage, and fast Arabic/English name + internal code search.
- **Dependencies:** Phase 03 approval.
- **Deliverables:** Backend `categories`, `attributes`, `products`, and `media` endpoints; `#07`, `#08`, and `#09` screens; seeded Modern Store equipment/spare-parts category taxonomy (`FR-DAT-01`).
- **Main Tasks:**
  1. Build hierarchical categories and typed attribute definitions (text, number + unit, select, boolean) for motors (HP, phase), tanks (liters, bar), belts (size), gaskets (compatibility), etc.
  2. Build simple progressive-disclosure product form: primary card (image, name, category, unit, opening qty/cost on creation, purchase cost, retail & optional wholesale price) + collapsed advanced specs.
  3. Route initial opening quantity through an atomic `OPENING` stock ledger movement (`FR-INV-01`) rather than raw balance editing.
  4. Support product types (`READY_GOOD`, `ASSEMBLED_GOOD`, `SPARE_PART`, `SERVICE`) and units (`piece`, `set`, `meter`, `liter`, `carton`).
- **Business Rules:** Immutable unique internal product code; `SERVICE` items never hold or move stock; editing a product cannot directly overwrite posted stock quantities; `CASHIER` cannot see purchase costs.
- **Testing Requirements:** Unit & API tests verifying dynamic attribute validation, opening-stock ledger creation, image persistence outside app install directory, and cost-field redaction for `CASHIER`.
- **Acceptance Criteria:** Non-technical operator can create a standard product in under 30 seconds while supporting rich technical specs when expanded.
- **Approval Checkpoint:** Product Owner tests adding real compressor, motor, spare-part, chemical, and service items.

---

## Phase 05 — Inventory, Purchases, and Suppliers

- **Scope:** Implement Inventory Balances by Location (`#10`), Immutable Inventory Movements Ledger (`#11`), internal location transfers, Suppliers & Payables (`#15`), Purchases List (`#13`), Direct Purchase Invoice / Optional PO / Partial Goods Receipt (`#14`), and Linked Purchase Returns.
- **Dependencies:** Phase 04 approval.
- **Deliverables:** Backend `inventory`, `suppliers`, and `purchases` transactional services; Moving Weighted Average (MWA) cost engine; screens `#10`, `#11`, `#13`, `#14`, and `#15`.
- **Main Tasks:**
  1. Implement transactional stock posting engine enforcing non-negative available stock, idempotency keys, and MWA recalculation with allocated landed/transport costs (`FR-INV-03`, `FR-PUR-02`).
  2. Implement Supplier profiles, running payable balances (`فلوس للموردين`), supplier payments, and supplier account statements.
  3. Support non-stocking Purchase Orders (`أمر شراء`) and single/partial goods receipts (`استلام بضاعة`) preventing double receipt.
  4. Implement linked Purchase Returns validating returnable received quantities and adjusting inventory valuation + supplier balance.
- **Business Rules:** Direct balance edits prohibited; PO never increments stock until received; inventory purchases are capitalized stock receipts (not operating expenses).
- **Testing Requirements:** Concurrency/idempotency tests proving repeated confirm requests post stock once; MWA mathematical verification tests across multi-price purchases and landed transport allocations.
- **Acceptance Criteria:** Matches PRD Section 15 acceptance tests _"Direct purchase receipt"_ and _"Negative stock or repeated confirm"_.
- **Approval Checkpoint:** Product Owner verifies purchase invoice entry, MWA cost calculation, and supplier debt tracking.

---

## Phase 06 — Customers, POS, Sales, and Invoices

- **Scope:** Implement Customers Directory (`#16`), Customer 360° Account History (`#17`), high-speed keyboard-friendly POS / New Sale (`#03`), Sales Invoices List (`#04`), Invoice Details (`#05`), and 80mm Thermal Receipt Preview & Printing.
- **Dependencies:** Phase 05 approval; confirmation of `OD-01` (customer receipt surcharge presentation), `OD-02` (phone requirement on credit), and `OD-05`/`OD-06` (receipt header & printer width).
- **Deliverables:** Backend `customers` & `sales` modules; POS screen (`#03`), invoice screens (`#04`, `#05`), customer screens (`#16`, `#17`), and HTML 80mm thermal receipt renderer/printer service.
- **Main Tasks:**
  1. Build searchable Customer directory with inline POS quick-create (`+ عميل جديد`) and similar-name suggestion when phone is omitted (`FR-SAL-01`).
  2. Build fast POS with search by name/code, live available qty, Retail/Wholesale toggle, permitted custom price/discount rules, non-stocking service/labor lines, and seller selection.
  3. Support Cash, Vodafone Cash, InstaPay, Credit (`آجل`), and mixed/partial payments, plus Save as Draft (`مسودة`).
  4. Atomically post confirmed sales: unique `INV-XXXXXX`, stock deduction with frozen MWA cost, seller commission snapshot, payment/receivable ledger, and thermal receipt print.
- **Business Rules:** Customer name mandatory; draft editable/deletable, confirmed invoice immutable (`ERP-24`); reprint never re-posts stock; customer receipt never exposes employee commission labels/amounts or internal purchase costs (`ERP-28`).
- **Testing Requirements:** Supertest atomic rollback & idempotency tests; thermal receipt snapshot test asserting zero occurrence of internal cost or commission labels; Playwright full POS keyboard checkout E2E test.
- **Acceptance Criteria:** Matches PRD Section 15 _"Customer and credit"_ and _"Immutable invoice"_ criteria.
- **Approval Checkpoint:** Product Owner validates counter POS speed, thermal receipt printout on physical 80mm printer, and customer debt ledger.

---

## Phase 07 — Equipment Assembly and BOM Templates

- **Scope:** Implement Versioned BOM Templates (`#20`), Assembly Orders List (`#18`), and Create/Complete Assembly Order (`#19`) for shop-assembled compressors and wash units.
- **Dependencies:** Phase 05 approval.
- **Deliverables:** Backend `bom-templates` & `assembly-orders` services; screens `#18`, `#19`, and `#20`.
- **Main Tasks:**
  1. Build versioned BOM Templates linking a finished `ASSEMBLED_GOOD` SKU (e.g., `كمبروسر مودرن 200 لتر`) to default component SKUs and quantities.
  2. Copy template components into each Assembly Order (`ASM-XXXXXX`), allowing custom component substitutions/quantities and optional stock reservation during `In Progress`.
  3. Implement atomic Assembly Completion transaction: consume components (`ASSEMBLY_COMPONENT_ISSUE`), compute finished cost (`sum(component issue costs) + approved assembly labor`), and receive finished SKU (`ASSEMBLY_OUTPUT_RECEIPT`).
  4. Ensure POS sale of the finished SKU deducts only the finished SKU (`ERP-21`).
- **Business Rules:** Template edits never mutate past orders; duplicate completion click cannot deduct components twice; post-completion cancellation requires explicit inventory adjustment and blocks reversing already-sold units (`FR-ASM-04`).
- **Testing Requirements:** End-to-end invariant test verifying the exact PRD example (`10 motors -> assemble 1 compressor -> 9 motors & 1 compressor -> sell 1 compressor -> 9 motors & 0 compressors`, zero double cost valuation).
- **Acceptance Criteria:** Matches PRD Section 15 _"Assembly"_ acceptance test 100%.
- **Approval Checkpoint:** Product Owner tests assembling a multi-part air compressor and selling it through POS.

---

## Phase 08 — Maintenance and Workshop Management

- **Scope:** Implement Maintenance Orders Queue (`#21`), End-to-End Maintenance Intake, Photo Evidence, Physical Device Identification Tag Printing, Actual Spare-Part Issue/Return, Linked Maintenance Invoicing, and Delivery Receipt (`#22`).
- **Dependencies:** Phase 06 & Phase 07 approval; confirmation of `OD-02` (phone on maintenance) and `OD-04` (technician compensation rule).
- **Deliverables:** Backend `maintenance` module + device photo storage; physical device tag & intake/delivery receipt templates; screens `#21` and `#22`.
- **Main Tasks:**
  1. Build intake workflow (`MNT-XXXXXX`) capturing customer, device type/model/optional serial, received accessories, defect description, intake photos, assigned technician, and expected delivery date.
  2. Print dual intake outputs (`ERP-30`): customer Intake Receipt + physical Device Identification Tag (`MNT` ref, customer name, device, date—without unnecessary phone exposure).
  3. Implement non-gated workshop status flow (`Draft -> Received -> Inspecting -> In Repair / Awaiting Parts -> Completed / Ready -> Delivered` + `Cancelled/Unrepaired`).
  4. Deduct spare parts via `MAINTENANCE_PART_ISSUE` **when confirmed actually used** (with linked return for unused parts and quarantine for damaged parts).
  5. Generate linked Maintenance Invoice listing all used parts and performed services/labor **without deducting stock a second time** (`ERP-29`), and link full repair history to the Customer profile.
- **Business Rules:** Customer device is never counted in shop inventory; no mandatory customer-approval gate (`ERP-09`); post-invoice extra parts require a linked supplementary document; customer invoice hides internal part costs and employee commissions.
- **Testing Requirements:** Integration & E2E tests proving part issue reduces stock once, maintenance invoice generation/reprint reduces stock by `0`, and repeat device visits preserve prior `MNT-` history.
- **Acceptance Criteria:** Matches PRD Section 15 _"Maintenance"_ acceptance test.
- **Approval Checkpoint:** Product Owner validates workshop intake, physical device tag printout, part consumption, and customer delivery invoice.

---

## Phase 09 — Returns and Employee Commissions

- **Scope:** Implement Linked Full/Partial Sales Returns (`#06`) and complete Employee Commission Configuration, Accrual Ledger, Return Adjustments, and Commission Payout Settlements (`#23` commissions module).
- **Dependencies:** Phase 06 & Phase 08 approval; confirmation of `OD-01` & `OD-04`.
- **Deliverables:** Backend `sales-returns` & `commissions` engines; `#06 Returns` screen; `#23 Employees & Commissions` ledger and settlement workflow.
- **Main Tasks:**
  1. Implement Owner/Admin employee commission percentage configuration and verify POS/Invoice additive surcharge calculation (`T = B + round(B * pct / 100)`).
  2. Build linked Sales Return (`RET-XXXXXX`) validating `returnQty <= soldQty - alreadyReturnedQty` per line, routing **Saleable** items back to available stock at original frozen unit cost and **Damaged** items to quarantined stock.
  3. Atomically adjust customer receivable or record cash/wallet refund AND reverse proportional employee commission from the original invoice snapshot.
  4. Build employee commission statement (daily/weekly/monthly/custom range: gross base sales, returns, net commission base, earned, settled, unpaid balance) and treasury payout recording.
- **Business Rules:** Rate edits never recalculate historical invoices; returns cannot exceed net sold quantity; internal financial reconciliation keeps base revenue, customer commission surcharge, and employee commission payable distinct without double-counting (`FR-COM-03`).
- **Testing Requirements:** Mathematical precision tests (`1,000 EGP + 2% = 1,020 EGP`, partial return of `50%` reverses `10 EGP` commission and `510 EGP` customer total cleanly); confidentiality test on return receipts.
- **Acceptance Criteria:** Matches PRD Section 15 _"Commission"_ and _"Return"_ acceptance tests.
- **Approval Checkpoint:** Product Owner reviews commission math, return stock/debt handling, and employee payout reports.

---

## Phase 10 — Treasury, Payment Tracking, and Expenses

- **Scope:** Implement Treasury Accounts & Cashier Shifts (`#24`), customer/supplier partial debt collections & disbursements, inter-account transfers, owner deposits/withdrawals, and Operating Expenses (`#25`).
- **Dependencies:** Phase 09 approval.
- **Deliverables:** Backend `treasury`, `shifts`, and `expenses` modules; screens `#24` and `#25`; role-aware Dashboard (`#02`) operational metrics binding.
- **Main Tasks:**
  1. Configure distinct payment accounts: Physical Cash Drawer (`درج النقدية`), `Vodafone Cash`, and `InstaPay`, with opening balances.
  2. Build Cashier Shift Open / Close workflow: compute expected physical cash from shift movements, record counted actual cash, calculate variance (`عجز / زيادة`), require variance reason, and log Owner review (`FR-FIN-02`).
  3. Build standalone Customer Collection (`تحصيل دفعة من عميل`), Supplier Payment (`سداد دفعة لمورد`), Employee Commission Payout, and Owner Deposit/Withdrawal movements.
  4. Build Operating Expenses (`#25`) categorized cleanly apart from supplier stock purchases.
  5. Wire Dashboard (`#02`) calm operational summary cards (`بيع اليوم`, `المحصل والمتبقي`, `نواقص المخزون`, `أجهزة بالصيانة`).
- **Business Rules:** Electronic payments (`Vodafone Cash`, `InstaPay`) never mix into physical cash drawer count; no full statutory general ledger or VAT in V1 (`ERP-15`, `ERP-25`).
- **Testing Requirements:** Shift reconciliation tests covering mixed Cash + InstaPay + Credit sales, partial refunds, expenses, and cash variance logging.
- **Acceptance Criteria:** Cash shift balances, customer receivables (`فلوس عند العملاء`), and supplier payables (`فلوس للموردين`) reconcile to the piastre.
- **Approval Checkpoint:** Product Owner tests opening/closing a cashier shift, recording Vodafone Cash/InstaPay settlements, and tracking expenses.

---

## Phase 11 — Stocktaking, Financial Reports, PDF, and Excel

- **Scope:** Implement Physical Stocktaking & Variance Approval (`#12`), the unified Operational Report Center (`#26`), local A4 PDF generation/preview, ExcelJS `.xlsx` report exports, and the validated Opening-Data Excel Template Importer (`FR-DAT-02`).
- **Dependencies:** Phase 10 approval.
- **Deliverables:** Backend `stocktaking`, `reports`, `pdf-export`, `excel-export`, and `excel-import` services; screens `#12` and `#26`; import wizard in `#27`.
- **Main Tasks:**
  1. Build Physical Stocktake (`STK-XXXXXX`): scope by all/location/category/items, freeze expected snapshot, enter counted quantities, block/detect intervening movements (`FR-INV-04`), capture variance reason, and post approved `STOCKTAKE_ADJUSTMENT` ledger rows.
  2. Build all required reports (`FR-REP-02`): Sales & Returns, Purchases & Supplier Balances, Customer Statements, Stock Movements & Valuation, Historical/Low/Slow Stock, Stocktake Differences, Assembly Costs, Maintenance History/Parts/Labor, Commission Settlements, Treasury & Expenses, and Operational Profit (`FR-REP-03`).
  3. Implement on-screen Arabic RTL report preview + offline PDF export + offline ExcelJS `.xlsx` export with Cairo/RTL column formatting.
  4. Build Excel Opening Inventory & Balances Importer with dry-run preview, duplicate detection, row-level Arabic error feedback, and idempotent single-post confirmation.
- **Business Rules:** Reports never imply uncounted items were physically counted (`FR-INV-05`); operational profit deducts COGS (frozen issue cost) + operating expenses without double-counting unsold supplier stock purchases (`FR-REP-03`); confidential cost/profit reports restricted by fixed role.
- **Testing Requirements:** Stocktake concurrent-sale protection test; financial profit reconciliation test; offline PDF & ExcelJS file generation integrity tests; Excel importer duplicate-rejection test.
- **Acceptance Criteria:** Matches PRD Section 15 _"Physical count"_ and _"Financial report"_ acceptance tests completely offline.
- **Approval Checkpoint:** Product Owner reviews all operational reports, PDF printouts, and Excel templates.

---

## Phase 12 — Backup, Restoration, Windows Installation, and Updates

- **Scope:** Implement First-Run Shop Setup Wizard (`FR-DAT-01`), Printer Setup & Test Print, One-Click & Daily Scheduled Encrypted Full Backups, Guided Restoration (`#27`), Windows NSIS Installer (`electron-builder`), Local Backend Supervision inside Electron, and Safe Pre-Backup Upgrade Migration Flow (`FR-UPD-01`).
- **Dependencies:** Phase 11 approval; confirmation of `OD-07` (backup retention & recovery key custody).
- **Deliverables:** Encrypted backup/restore engine (`.msebkp` archive with AES-256-GCM, PostgreSQL dump, runtime photos/attachments, config, version & SHA-256 manifest), `#27 Settings & Backup` screen, First-Run Setup Wizard, and packaged Windows `.exe` NSIS installer.
- **Main Tasks:**
  1. Build First-Run Setup: shop name/address/phone/logo, mandatory Owner PIN change, locations verification, printer selection & test receipt/tag print.
  2. Build AES-256-GCM encrypted backup bundler + daily background scheduler + multi-copy retention + external USB drive destination option (`FR-BKP-01`).
  3. Build Guided Restore: archive checksum & schema-version validation, automatic safety backup of current state before restore, atomic DB + media restoration, and health verification (`FR-BKP-02`).
  4. Package Electron + Express backend + Prisma migrations into a single Windows installer that preserves `%LOCALAPPDATA%\ModernStoreERP\runtime-data` across upgrades and uninstallations (`deleteAppDataOnUninstall: false`) and runs pre-upgrade backup before `prisma migrate deploy`.
- **Business Rules:** Raw credentials never exported in plaintext; Excel exports explicitly labelled as non-backups; uninstallation must never silently wipe merchant data.
- **Testing Requirements:** Clean-environment disaster recovery test (backup DB + product/repair photos -> wipe test environment -> restore -> verify 100% of invoices, stock balances, and images); version upgrade migration simulation test.
- **Acceptance Criteria:** Matches PRD Section 15 _"Backup/restore"_ and _"Upgrade"_ acceptance tests.
- **Approval Checkpoint:** Product Owner verifies Windows `.exe` installation, USB backup encryption, and clean restoration on a Windows PC.

---

## Phase 13 — Integration Testing, Security Testing, User Acceptance Testing, and Release Preparation

- **Scope:** Execute full-system offline acceptance testing (all 14 PRD Section 15 scenarios), Electron & API security audit, performance & thermal printer validation on target Windows 11 shop hardware, operator quick-start Arabic guide, and V1.0 release sign-off.
- **Dependencies:** Phase 12 approval.
- **Deliverables:** Full automated Playwright + Supertest + Vitest regression pass, Security & Offline Audit Report, Hardware/Printer Validation Report, concise illustrated Arabic Operator Guide (`دليل الاستخدام السريع`), and signed V1.0 Release Installer.
- **Main Tasks:**
  1. Run complete E2E offline test suite with network adapter disabled on Windows 11 (`1366×768` & `1920×1080`).
  2. Audit Electron IPC surface, CSP headers, loopback port bindings (`127.0.0.1` only), PIN brute-force rate limits, fixed-role enforcement on every API endpoint, and receipt confidentiality (`ERP-28`).
  3. Validate real 80mm USB thermal receipt & physical maintenance tag printouts, backup recovery key sheet, and merchant UAT walkthrough using real sample catalog items.
  4. Confirm with Product Owner that regulatory/invoice suitability checks noted in PRD Section 1 & 17 are acknowledged prior to live production cutover.
- **Business Rules:** Zero unresolved critical/high defects; zero fabricated demo data left in production installer.
- **Testing Requirements:** 100% pass across all 14 Minimum Acceptance Tests in PRD Section 15.
- **Acceptance Criteria:** Product Owner signs off User Acceptance Testing (UAT) on target Windows 11 shop hardware with network disconnected.
- **Approval Checkpoint:** Final Product Owner Release Authorization for V1.0 Production Cutover.
