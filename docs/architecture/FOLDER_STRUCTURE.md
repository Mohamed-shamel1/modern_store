# Monorepo Folder Structure (`FOLDER_STRUCTURE.md`)

```text
modern_store/
├── apps/
│   ├── desktop/                  # Electron main process, hardened preload bridge, NSIS config
│   │   └── src/
│   │       ├── main.ts           # BrowserWindow, offline CSP, navigation lockdown, IPC handlers
│   │       ├── preload.ts        # Restricted contextBridge (window.modernStoreDesktop)
│   │       └── ipc-channels.ts   # Explicit IPC channel allow-list
│   ├── frontend/                 # React + TypeScript + Tailwind + shadcn/ui Arabic RTL client
│   │   ├── public/
│   │   │   ├── branding/         # Bundled Modern Store official logo for offline rendering
│   │   │   └── fonts/cairo/      # Local Cairo WOFF2 font files & OFL license
│   │   └── src/
│   │       ├── components/ui/    # Reusable design-system components (Button, Card, Badge, Input...)
│   │       ├── lib/              # Offline QueryClient (networkMode: 'always'), cn(), EGP formatters
│   │       ├── stores/           # Zustand UI & workflow stores
│   │       └── styles/           # Tailwind & Modern Store CSS design tokens
│   └── backend/                  # Express.js + TypeScript modular monolith REST API
│       └── src/
│           ├── config/           # Zod-validated environment configuration
│           ├── docs/             # OpenAPI 3.0 specification
│           ├── routes/           # Versioned REST endpoints (/api/v1/...)
│           └── services/         # Prisma DB health, runtime storage service, future domain modules
│
├── packages/
│   ├── shared-types/             # Shared TypeScript DTOs, fixed roles, Electron IPC contracts
│   ├── validation/               # Shared Zod schemas with Arabic error messages
│   └── shared-config/            # Brand constants, network defaults, approved plain-Arabic glossary
│
├── prisma/
│   ├── schema.prisma             # PostgreSQL Prisma schema (Phase 00 bootstrap; full ERD in Phase 02)
│   ├── migrations/               # Versioned Prisma SQL migrations
│   └── seed/                     # Approved category/location bootstrap seeds (zero invented stock)
│
├── docs/
│   ├── requirements/             # Preserved original PRD + REQUIREMENTS_INDEX.md
│   ├── product-decisions/        # DECISIONS.md (ERP-01..30) + OPEN_DECISIONS.md
│   ├── architecture/             # SYSTEM_ARCHITECTURE.md, TECH_STACK.md, FOLDER_STRUCTURE.md, OFFLINE_STRATEGY.md
│   ├── database/                 # DATABASE_STRATEGY.md (and Phase 02 ERD specs)
│   ├── business-rules/           # CORE_BUSINESS_RULES.md
│   ├── workflows/                # Operational state-machine diagrams (Phases 05–10)
│   ├── api/                      # REST contract conventions & endpoint specifications
│   ├── design/                   # UX_GUIDELINES.md, DESIGN_SYSTEM.md, SCREEN_INVENTORY.md, ASSET_MANIFEST.md
│   ├── testing/                  # TESTING_STRATEGY.md
│   └── implementation-reports/   # PHASE_00_REPORT.md (and future phase completion reports)
│
├── assets/
│   ├── branding/                 # Official Modern Store (مودرن أستور) logo files (unmodified)
│   ├── fonts/cairo/              # Canonical Cairo WOFF2 font files + OFL-LICENSE.txt
│   ├── reference/                # Classified real business reference media
│   │   ├── shop-photos/          # Showroom layout, foam tanks, shelves, detailing wall
│   │   ├── product-photos/       # Air compressors (MODERN 50L/200L, ALFA), tanks, spares, chemicals
│   │   ├── workshop-photos/      # Repair workbench, tools, vacuum, spare-parts bin shelving
│   │   ├── business-records/     # Handwritten debt ledger photos (git-ignored for financial privacy)
│   │   └── videos/               # Shop spare-parts display walkthrough video
│   └── seed/products/            # Reserved strictly for verified/approved SKU images (empty in Phase 00)
│
├── resources/
│   ├── invoice-templates/        # 80mm thermal receipt HTML/CSS templates (RTL Cairo)
│   ├── report-templates/         # Printable A4 operational report HTML/CSS templates
│   └── maintenance-labels/       # Physical device identification tag templates (MNT reference)
│
├── scripts/
│   ├── development/              # Local tooling scripts (e.g., sync-fonts.mjs)
│   ├── installation/             # Windows setup & service helper scripts
│   ├── migration/                # Safe pre-backup migration execution scripts
│   ├── backup/                   # Encrypted full backup scripts
│   └── restore/                  # Validated backup restoration scripts
│
├── tests/
│   └── e2e/                      # Playwright full-stack Arabic RTL tests
│
├── .github/workflows/ci.yml      # Automated lint, format, typecheck, build & test workflow
├── AGENTS.md                     # Shared governance rules for Antigravity, Codex & AI agents
├── IMPLEMENTATION_PLAN.md        # Detailed 14-phase roadmap (Phase 00 through Phase 13)
├── CHANGELOG.md                  # Versioned project changelog
├── README.md                     # Developer & operator overview
├── package.json                  # npm workspaces root manifest
├── tsconfig.base.json            # Strict shared TypeScript compiler configuration
└── .env.example                  # Documented local environment variable template
```

## Module Boundary Enforcement

1. **Unidirectional Package Dependencies:**
   - `packages/*` must never import from `apps/*`.
   - `apps/frontend` and `apps/desktop` may import from `packages/*`, never from `apps/backend` or `@prisma/client`.
   - `apps/backend` owns `@prisma/client`, filesystem storage, ExcelJS, and PDF generation.
2. **Runtime Data Isolation:**
   - No runtime uploads, database dumps, logs, or customer images are ever written inside `apps/`, `assets/`, or `resources/`. All runtime writes go exclusively through `resolveRuntimeDataRoot()` (`%LOCALAPPDATA%\ModernStoreERP\runtime-data` in production; git-ignored `./runtime-data` in development).
