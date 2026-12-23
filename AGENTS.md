# AGENTS.md — Shared Engineering & Governance Guide for AI Coding Agents

**Project:** Modern Store Desktop ERP (`مودرن أستور — نظام إدارة المعدات وقطع الغيار والتجميع والصيانة`)  
**Applies To:** Antigravity, Codex, Claude Code, Cursor, GitHub Copilot, and all human/AI contributors.

---

## 1. Source of Truth & Anti-Drift Rules

1. **Primary Authority:** [`docs/requirements/Equipment_ERP_PRD_V1.0.md`](./docs/requirements/Equipment_ERP_PRD_V1.0.md) and [`docs/product-decisions/DECISIONS.md`](./docs/product-decisions/DECISIONS.md) (`ERP-01` through `ERP-30`) are the non-negotiable baseline.
2. **Never Silently Alter Approved Requirements:** If you encounter an ambiguity, contradiction, or edge case, record it in [`docs/product-decisions/OPEN_DECISIONS.md`](./docs/product-decisions/OPEN_DECISIONS.md) and request Product Owner clarification.
3. **Phase-Gated Execution:** Check [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md) before writing code. **Never implement features belonging to an unapproved future phase**, and always stop at the phase approval checkpoint.
4. **Multi-Agent Collaboration Discipline:**
   - Always run `git status` and inspect existing files before modifying shared packages, configs, or docs.
   - Never rewrite or reformat another agent's working modules unnecessarily.
   - Never run destructive database commands (`prisma migrate reset`, `DROP TABLE`, `--force-reset`) or delete raw supplied files.
   - Never create or push to a remote Git repository unless explicitly instructed by the Product Owner.

---

## 2. Approved Architecture & Mandatory Technology Stack

- **Architecture:** Modular Monolith in an npm-workspaces monorepo (`apps/desktop`, `apps/frontend`, `apps/backend`, `packages/shared-types`, `packages/validation`, `packages/shared-config`, `prisma/`).
- **Desktop:** Electron.js + `electron-builder` (hardened: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, explicit frozen preload IPC allow-list, zero raw `fs`/`shell` exposure).
- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS + `shadcn/ui` + React Hook Form + Zod + Zustand + TanStack Query (`networkMode: 'always'`) + Recharts.
- **Backend:** Node.js + Express.js + TypeScript + REST (`/api/v1`) + Swagger/OpenAPI (`swagger-ui-express`), bound to `127.0.0.1:4100` by default. Frontend **never** accesses PostgreSQL directly.
- **Database:** Local PostgreSQL + Prisma ORM + versioned Prisma Migrations.
- **Reporting & Printing:** ExcelJS, local PDF generation (`pdfkit` / Electron `printToPDF`), HTML-based 80mm thermal receipt & physical maintenance tag templates.
- **Testing:** Vitest + Supertest + Playwright.
- **BANNED Technologies:** NestJS, SQLite, MongoDB, Firebase, Supabase, Redis, microservices, Kubernetes, Docker Desktop runtime requirement, runtime CDNs (Google Fonts CDN, unpkg, etc.), or mandatory cloud services.

---

## 3. Non-Negotiable Business Invariants

Every domain service and test you write must uphold [`docs/business-rules/CORE_BUSINESS_RULES.md`](./docs/business-rules/CORE_BUSINESS_RULES.md):

1. **Inventory Ledger (`FR-INV-01..04`):** All stock changes (including opening stock) must post an immutable movement row inside an ACID `prisma.$transaction`. Direct stock balance overwrites and negative available stock are strictly prohibited. Use Moving Weighted Average (MWA) costing (`ERP-08`) with frozen outgoing unit cost.
2. **Assembly (`ERP-21`):** Completing an Assembly Order atomically consumes BOM components once and receives the finished equipment SKU once. Selling the assembled SKU deducts **only the finished SKU**—never its components again.
3. **Maintenance (`ERP-09`, `ERP-29`, `ERP-30`):** Customer repair devices are not shop inventory. Print both an intake receipt and a physical `MNT-` identification tag. Consume spare parts **when confirmed actually used** in the workshop—**never** consume them a second time when creating or reprinting the maintenance invoice. No mandatory customer-approval gate blocks workshop statuses.
4. **Commissions (`ERP-10`, `ERP-22`, `ERP-28`):** Configured seller percentage is an additive customer surcharge (`T = B + round(B * pct / 100)`, e.g., `1,000 + 2% = 1,020 EGP`). Store immutable per-invoice snapshots; reverse proportionally on returns. **Never** print "employee commission" labels, commission amounts, or internal costs on customer-facing receipts.
5. **Invoices & Returns (`ERP-23`, `ERP-24`, `ERP-26`):** Customer name is mandatory on every sale (phone optional on ordinary cash sales). Drafts are editable/deletable; **confirmed documents are immutable** (corrected only via linked Return/Cancellation with audit record). Reprinting never re-posts stock or money.
6. **Fixed Roles (`ERP-03`):** `OWNER`, `ADMIN`, `CASHIER`, `WORKER` enforced on backend endpoints. Employee staff records exist independently of PIN login accounts. Bootstrap PIN `1234` must force change before production use; store hashed PINs only.
7. **Money Precision & Timezone:** Never use floating-point (`number` floats) for money; use `Prisma.Decimal` / integer piastres (`EGP`). Store UTC `TIMESTAMPTZ` in PostgreSQL and display in `Africa/Cairo`.

---

## 4. Offline-First & UX Mandatory Standards

- **100% Offline:** Every screen, font (`Cairo` bundled locally), icon, PDF, Excel export, and thermal print must work with the network cable unplugged.
- **Users Have Limited Computer Experience:** Keep screens calm, uncluttered, and obvious.
  - Full Arabic RTL (`<html lang="ar" dir="rtl">`).
  - Large `16px+` Cairo typography, `44px–56px` buttons, Arabic text labels next to icons, Arabic validation errors, and progressive disclosure (collapse optional fields by default).
  - Use approved plain Arabic terms (`بيع جديد`, `إضافة منتج`, `تجميع جهاز`, `مكونات التجميع`, `استلام جهاز للصيانة`, `طلبات الصيانة`, `فلوس عند العملاء`, `فلوس للموردين`, `الخزينة`, `الجرد`).

---

## 5. Data Protection & Verification Rules

- **Never Commit Runtime or Private Data:** Keep customer data, handwritten financial records (`assets/reference/business-records/`), `.env`, uploads (`runtime-data/`), logs, and database backups out of Git.
- **Never Invent Seed Stock or Prices:** Category seeds are permitted; fabricated stock counts, costs, or prices inferred from shop photos are forbidden (`ERP-19`).
- **Truthful Verification:** Run `npm run lint`, `npm run typecheck`, `npm run build`, and `npm test` before completing any phase. Report any environment-blocked check explicitly as `NOT VERIFIED`.
