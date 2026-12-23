# Approved Technology Stack (`TECH_STACK.md`)

All packages and tools adhere strictly to **Section 03 (Mandatory Technology Stack)** and **PRD Section 13**.

## 1. Mandatory Stack Matrix

| Layer                      | Technology                                           | Selected Version Range                   | Architectural Role                                                                              |
| -------------------------- | ---------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Desktop Shell**          | Electron.js                                          | `^33.2.1`                                | Native Windows desktop container, isolated IPC, silent/preview thermal printing, OS dialogs     |
| **Desktop Packaging**      | `electron-builder`                                   | `^25.1.8`                                | Windows NSIS installer generation with preserved user data directories                          |
| **Frontend UI**            | React.js + TypeScript                                | React `^18.3.1`, TS `^5.7.2`             | Component-driven RTL user interface with strict static typing                                   |
| **Frontend Build**         | Vite                                                 | `^6.0.5`                                 | Fast local dev server and relative-path offline asset bundling (`base: './'`)                   |
| **Styling & Components**   | Tailwind CSS + `shadcn/ui`                           | Tailwind `^3.4.17` + Radix UI primitives | Accessible, customizable RTL components without external runtime stylesheets                    |
| **Typography**             | `@fontsource/cairo` + local WOFF2                    | `^5.1.0`                                 | 100% locally bundled Arabic/Latin Cairo font (`400`, `500`, `600`, `700`) under SIL OFL 1.1     |
| **Forms & Validation**     | React Hook Form + Zod                                | RHF `^7.54.2`, Zod `^3.24.1`             | Progressive-disclosure forms with shared frontend/backend schema validation and Arabic messages |
| **Client State**           | Zustand                                              | `^5.0.2`                                 | Lightweight UI shell state, POS active cart draft state, and PIN lock state                     |
| **Server State**           | TanStack Query                                       | `^5.62.7`                                | Local REST caching & mutation lifecycle configured with `networkMode: 'always'` for offline PCs |
| **Data Visualization**     | Recharts                                             | `^2.15.0`                                | Restrained operational charts in the Reports module                                             |
| **Backend Runtime & API**  | Node.js + Express.js + TypeScript                    | Node `>=20 LTS`, Express `^4.21.2`       | Modular monolith REST server bound to `127.0.0.1:4100`                                          |
| **API Contract Docs**      | Swagger / OpenAPI (`swagger-ui-express`)             | `^5.0.1`                                 | Offline-served `/api/v1/openapi.json` and `/api/v1/docs`                                        |
| **Database**               | PostgreSQL                                           | PostgreSQL 16+ (Local Windows Service)   | ACID relational database for inventory ledgers, financial snapshots, and audit trails           |
| **ORM & Migrations**       | Prisma ORM + Prisma Migrate                          | `^6.1.0`                                 | Type-safe queries, interactive `$transaction` support, and versioned SQL migrations             |
| **Excel Reporting/Import** | ExcelJS                                              | `^4.4.0`                                 | Offline `.xlsx` report generation and validated opening-stock Excel template import             |
| **PDF & Thermal Print**    | `pdfkit` + Electron `printToPDF` / HTML templates    | `^0.15.2`                                | Local A4 operational PDFs, 80mm thermal receipts, and physical maintenance device labels        |
| **Unit & API Testing**     | Vitest + Supertest + Testing Library                 | Vitest `^2.1.8`, Supertest `^7.0.0`      | Domain logic unit tests, React RTL component tests, and Express REST contract tests             |
| **End-to-End Testing**     | Playwright                                           | `^1.49.1`                                | Full-stack Arabic RTL workflow and Electron/browser regression tests                            |
| **Monorepo & Quality**     | npm workspaces, ESLint 9, Prettier 3, GitHub Actions | Built-in npm `>=10`                      | Shared package resolution, flat-config linting, formatting, and automated CI checks             |

---

## 2. Explicitly Prohibited Technologies (Enforced Guardrails)

The following technologies are **strictly banned** in this repository:

- **Frameworks / Backends:** NestJS, microservices, Kubernetes, Docker Desktop requirement for shop runtime.
- **Databases / Caches / BaaS:** SQLite, MongoDB, Firebase, Supabase, Redis.
- **External Runtime Dependencies:** Google Fonts CDN, unpkg/jsDelivr scripts, external telemetry/analytics SDKs, online payment gateways, mandatory cloud APIs.
