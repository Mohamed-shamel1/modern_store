# System Architecture (`SYSTEM_ARCHITECTURE.md`)

## 1. Architectural Pattern: Offline-First Modular Monolith

Modern Store ERP (`مودرن أستور`) uses a **Modular Monolith** architecture inside an npm-workspaces TypeScript monorepo.

In **Release V1 (Single-Computer Windows Desktop)**:

- Everything executes locally on one Windows 11 PC with **zero internet dependency**.
- The **Electron Desktop Shell** hosts the **React RTL Renderer**, communicates over hardened IPC for desktop capabilities (printing, native backup folder selection, app lifecycle), and connects over loopback HTTP (`http://127.0.0.1:4100/api/v1`) to the **Express REST Backend**.
- The **Express REST Backend** enforces all authentication, fixed-role authorization, Zod validation, domain invariants, Prisma database transactions, and local file-storage operations against a local **PostgreSQL Windows service** (`127.0.0.1:5432`) and a dedicated persistent runtime directory outside the installation path.

```mermaid
flowchart TB
  subgraph WinPC["Windows 11 Shop PC (100% Offline Loopback Boundary)"]
    subgraph ElectronApp["Electron Desktop Application"]
      Renderer["React + TypeScript RTL UI\n(Cairo Font, Tailwind, shadcn/ui,\nTanStack Query, Zustand)"]
      Preload["Restricted Preload Bridge\n(contextIsolation: true, sandbox: true)"]
      MainProc["Electron Main Process\n(Window Lifecycle, Thermal Print,\nOS File Dialogs, Auto-Backup Trigger)"]
      Renderer <-->|"Explicit Typed IPC"| Preload
      Preload <--> MainProc
    end

    Backend["Express.js REST Backend (127.0.0.1:4100)\nModular Domain Services + OpenAPI\nFixed-Role Guards + Atomic Transactions"]
    Prisma["Prisma ORM Data-Access Layer"]
    PG[("Local PostgreSQL Service\n(127.0.0.1:5432)")]
    Storage[("Persistent Runtime Storage\n%LOCALAPPDATA%\\ModernStoreERP\\runtime-data\nPhotos • Attachments • Backups • Logs")]
    Printer["80mm USB Thermal Printer\nReceipts & Maintenance Tags"]

    Renderer <-->|"REST JSON over HTTP\n127.0.0.1:4100/api/v1"| Backend
    MainProc -->|"Health Check / Process Supervision"| Backend
    MainProc -->|"Silent / Preview Print"| Printer
    Backend --> Prisma
    Prisma --> PG
    Backend --> Storage
  end
```

---

## 2. Explicit Separation of the 10 Core Responsibilities

| #   | Responsibility                     | Location                                                                          | Boundary Rules                                                                                                                                                                            |
| --- | ---------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Electron Desktop Shell**         | `apps/desktop`                                                                    | Manages BrowserWindow, CSP, preload IPC, native printing, and Windows installer lifecycle. Contains **no** ERP business logic or direct SQL queries.                                      |
| 2   | **React Frontend**                 | `apps/frontend`                                                                   | Arabic RTL presentation, keyboard-first POS ergonomics, form validation UX, and local query caching. **Never** accesses PostgreSQL, Prisma, or OS filesystem directly.                    |
| 3   | **Express Backend**                | `apps/backend`                                                                    | Authoritative domain modules (`auth`, `catalog`, `inventory`, `purchases`, `sales`, `assembly`, `maintenance`, `commissions`, `treasury`, `reports`, `backup`). Independently deployable. |
| 4   | **PostgreSQL Database**            | Windows Local Service (`5432`)                                                    | Relational ACID storage, foreign-key integrity, unique sequence constraints, `NUMERIC`/`DECIMAL` money precision, `TIMESTAMPTZ` UTC timestamps.                                           |
| 5   | **Prisma Data-Access Layer**       | `prisma/` + `apps/backend/src/services/`                                          | Schema definitions, versioned SQL migrations (`prisma/migrations/`), interactive `$transaction` isolation for stock/financial postings.                                                   |
| 6   | **Shared Types & Validation**      | `packages/shared-types`, `packages/validation`, `packages/shared-config`          | Single source of truth for DTO interfaces, Zod schemas with Arabic validation messages, fixed roles, and approved Arabic terminology.                                                     |
| 7   | **Local File-Storage Services**    | `apps/backend/src/services/storage.service.ts`                                    | Stores product images, maintenance intake/repair photos, and generated PDFs/Excels inside persistent OS data directories using UUID/hash-safe paths—never raw user paths.                 |
| 8   | **Local Printing Services**        | `resources/*` + `apps/desktop` + `apps/backend`                                   | Renders HTML-based 80mm thermal receipts, physical maintenance device tags (`MNT-`), and A4 reports using locally bundled Cairo font files.                                               |
| 9   | **Backup & Restoration Services**  | `apps/backend` + `scripts/backup`, `scripts/restore`                              | Creates AES-256-GCM encrypted archives combining PostgreSQL dumps, runtime media folders, schema version manifest, and SHA-256 checksums; verifies and restores safely.                   |
| 10  | **Installation & Update Services** | `apps/desktop` (`electron-builder`) + `scripts/installation`, `scripts/migration` | NSIS installer preserving runtime user directories across upgrades, running mandatory pre-migration full backup, applying `prisma migrate deploy`, and running post-update health checks. |

---

## 3. Hardened Electron & Localhost Security Model

1. **Renderer Isolation:**
   - `contextIsolation: true`
   - `nodeIntegration: false`
   - `sandbox: true`
   - `webSecurity: true`
2. **Restricted Preload Bridge (`apps/desktop/src/preload.ts`):**
   - Exposes only frozen, explicitly typed methods (`window.modernStoreDesktop`).
   - Never passes raw `ipcRenderer`, `fs`, `child_process`, or `shell` objects to the web context.
3. **Navigation & CSP Lockdown:**
   - `Content-Security-Policy` restricts scripts, styles, fonts, and API connections strictly to `'self'` and `127.0.0.1`.
   - `will-navigate` and `setWindowOpenHandler` block external URLs and popups.
4. **Loopback Network Binding:**
   - Express binds to `127.0.0.1:4100` (not `0.0.0.0`) and PostgreSQL binds to `127.0.0.1:5432`, preventing unauthorized LAN exposure on shop Wi-Fi networks during V1.

---

## 4. Future Evolution Path (Cloud, Web, Multi-Branch, Mobile)

Because `apps/frontend` communicates with `apps/backend` strictly via versioned REST endpoints (`/api/v1/...`) and `apps/backend` uses PostgreSQL + abstracted file storage:

1. **Central Server / Multi-PC LAN or Cloud:** Deploy `apps/backend` and PostgreSQL to a central server without rewriting any domain services or Prisma transactions; update `API_BASE_URL` and switch PIN-only local session tokens to network-grade TLS + JWT/session policies.
2. **Web Dashboard & Mobile App:** New web or mobile clients consume the exact same `/api/v1` OpenAPI contract and `@modern-store/shared-types` / `@modern-store/validation` packages.
3. **Multi-Branch Support:** Core ledger and document design reserves `locationId` (active in V1 for Showroom / Warehouse / Workshop) and clean tenant/branch scoping boundaries, avoiding schema rewrites later. _(Per Section 02, cloud sync, multi-branch, and mobile are intentionally NOT implemented in V1.)_
