# Modern Store Desktop ERP (`مودرن أستور`)

Offline-first Windows Desktop ERP application built for **Modern Store (`مودرن أستور — معدات ومستلزمات مغاسل السيارات وضواغط الهواء`)**—an industrial equipment and spare-parts retailer that also assembles air compressors/car-wash units and operates a maintenance and repair workshop.

> **Current Project Status:** **Phases 00–13 Complete** (Software baseline built & verified with `19/19` test files / `39/39` passing tests; live PostgreSQL 16+ installation, physical 80mm printer test, and Windows NSIS installer drill pending on target shop PC). See [`PHASE_13_FINAL_RELEASE_REPORT.md`](./docs/implementation-reports/PHASE_13_FINAL_RELEASE_REPORT.md) and [`QUICK_START_AR.md`](./docs/guides/QUICK_START_AR.md).

---

## 1. Key Capabilities (V1 Target Scope)

- **100% Offline Single-PC Operation:** Local Electron desktop app + Express REST API (`127.0.0.1:4100`) + local PostgreSQL database (`127.0.0.1:5432`) + separated local file storage + 80mm thermal receipt & device-tag printing.
- **Arabic-First Simple UX:** Full RTL interface with locally bundled **Cairo** typography, large controls, progressive-disclosure forms, and plain Egyptian commercial terminology designed for operators with limited computer experience.
- **Integrated Domain Operations:**
  - Dynamic equipment & spare-parts catalog with category-specific specifications (HP, tank liters, pressure, belt size, model compatibility).
  - Immutable movement-based inventory ledger with Moving Weighted Average (MWA) costing and physical stocktaking (`الجرد`).
  - Fast keyboard-friendly POS (`بيع جديد`) supporting Cash, Vodafone Cash, InstaPay, Credit (`آجل`), partial settlements, and linked returns.
  - Equipment Assembly (`تجميع جهاز`) with BOM templates and atomic component-to-finished-SKU posting (no double deduction).
  - Workshop Maintenance (`طلبات الصيانة`) with photo intake, physical device tags (`MNT-`), actual part usage deduction, and customer repair invoicing.
  - Internal seller commission surcharge calculations & settlement tracking, cashier shifts, treasury (`الخزينة`), expenses, PDF/Excel reports, and encrypted full backups.

---

## 2. Monorepo Structure

| Path                     | Description                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `apps/desktop`           | Hardened Electron desktop shell & `electron-builder` Windows NSIS packaging                                                    |
| `apps/frontend`          | React + TypeScript + Tailwind + `shadcn/ui` Arabic RTL client (Cairo bundled locally)                                          |
| `apps/backend`           | Express.js + TypeScript REST API (`/api/v1`) + offline OpenAPI docs + Prisma access                                            |
| `packages/shared-types`  | Shared REST DTOs, fixed user roles, and Electron IPC TypeScript interfaces                                                     |
| `packages/validation`    | Shared Zod schemas with Arabic validation messages                                                                             |
| `packages/shared-config` | Brand metadata, network defaults, and approved plain-Arabic terminology dictionary                                             |
| `prisma/`                | PostgreSQL Prisma schema (`schema.prisma`), versioned migrations, and seed rules                                               |
| `docs/`                  | Requirements, Product Owner decisions, architecture, DB strategy, business rules, UX/design system, testing, and phase reports |
| `assets/`                | Official `مودرن أستور` branding, local Cairo WOFF2 fonts + OFL license, and classified shop/product/workshop reference media   |
| `resources/`             | Offline HTML templates for 80mm thermal receipts, physical maintenance labels, and A4 reports                                  |

---

## 3. Prerequisites & Local Setup

1. **Node.js:** `v20 LTS` or `v22 / v24` (`npm >= 10`)
2. **PostgreSQL:** Local PostgreSQL `16+` Windows service listening on `127.0.0.1:5432` (database `modern_store_erp`, UTF-8 encoding)
3. **Environment File:**
   ```powershell
   Copy-Item .env.example .env
   # Update DATABASE_URL in .env with your local PostgreSQL password
   ```
4. **Install Dependencies & Generate Prisma Client:**
   ```powershell
   npm install
   npm run fonts:sync
   npm run db:generate
   ```

---

## 4. Development & Verification Commands

| Command                | Purpose                                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`          | Runs local Express backend (`127.0.0.1:4100`) and Vite React RTL frontend (`127.0.0.1:5173`) concurrently              |
| `npm run dev:backend`  | Runs only the Express backend in watch mode                                                                            |
| `npm run dev:frontend` | Runs only the React RTL frontend dev server                                                                            |
| `npm run dev:desktop`  | Compiles and launches the Electron desktop window against the local renderer                                           |
| `npm run build`        | Builds shared packages (`shared-types`, `validation`, `shared-config`) and all apps (`backend`, `frontend`, `desktop`) |
| `npm run typecheck`    | Runs strict TypeScript compilation checks across all workspaces                                                        |
| `npm run lint`         | Runs ESLint flat-config checks across the monorepo                                                                     |
| `npm run format:check` | Verifies Prettier code formatting                                                                                      |
| `npm test`             | Runs Vitest unit, component, and Supertest API contract tests                                                          |
| `npm run test:e2e`     | Runs Playwright Arabic RTL end-to-end tests                                                                            |
| `npm run db:validate`  | Validates `prisma/schema.prisma`                                                                                       |
| `npm run db:generate`  | Generates typed `@prisma/client`                                                                                       |

Local API endpoints during development:

- Health Check: `http://127.0.0.1:4100/api/v1/health`
- Offline OpenAPI JSON: `http://127.0.0.1:4100/api/v1/openapi.json`
- Offline Swagger Docs UI: `http://127.0.0.1:4100/api/v1/docs`

---

## 5. Essential Documentation Links

- [Handover & Continuation Guide](./HANDOVER.md) — **Start here if continuing development!**
- [Requirements Index](./docs/requirements/REQUIREMENTS_INDEX.md) & [Approved PRD V1.0](./docs/requirements/Equipment_ERP_PRD_V1.0.md)
- [Approved Product Decisions (`ERP-01..30`)](./docs/product-decisions/DECISIONS.md) & [Open Decisions](./docs/product-decisions/OPEN_DECISIONS.md)
- [System Architecture](./docs/architecture/SYSTEM_ARCHITECTURE.md) & [Offline Strategy](./docs/architecture/OFFLINE_STRATEGY.md)
- [Core Business Rules](./docs/business-rules/CORE_BUSINESS_RULES.md) & [Database Strategy](./docs/database/DATABASE_STRATEGY.md)
- [UX Guidelines](./docs/design/UX_GUIDELINES.md), [Design System](./docs/design/DESIGN_SYSTEM.md), [27-Screen Inventory](./docs/design/SCREEN_INVENTORY.md), & [Asset Manifest](./docs/design/ASSET_MANIFEST.md)
- [14-Phase Implementation Plan](./IMPLEMENTATION_PLAN.md) & [AI Agent Governance (`AGENTS.md`)](./AGENTS.md)
- [Phase 00 Implementation Report](./docs/implementation-reports/PHASE_00_REPORT.md)
