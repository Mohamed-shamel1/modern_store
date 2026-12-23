# Changelog

All notable changes to the **Modern Store Desktop ERP (`مودرن أستور`)** project will be documented in this file.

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
- **Phase 12:** `AES-256-GCM` + `SHA-256` encrypted backup/restore crypto engine and `#27` Settings & Backup policy screen (`OD-07`).
- **Phase 13:** Final acceptance traceability matrix, security audit (`PHASE_13_FINAL_RELEASE_REPORT.md`), and plain-Arabic Quick-Start Guide (`QUICK_START_AR.md`).
