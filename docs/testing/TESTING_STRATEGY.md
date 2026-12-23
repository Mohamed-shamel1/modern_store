# Testing Strategy (`TESTING_STRATEGY.md`)

## 1. Testing Philosophy & Non-Fabrication Rule

Modern Store ERP handles physical stock, customer receivables (`فلوس عند العملاء`), supplier payables, and employee commissions on an offline desktop PC where silent bugs cause direct financial loss.

**Core Verification Rule:**

- Never claim a test, build, migration, or hardware integration passed unless it was actually executed and verified.
- Environment-blocked checks (e.g., physical USB 80mm thermal printer printout or unprovisioned host services) must be explicitly reported as **`NOT VERIFIED`** until run on a matching target environment.

---

## 2. Three-Tier Automated Testing Pyramid

### Tier 1 — Unit & Domain Invariant Tests (`Vitest`)

- **Scope:** Shared Zod validation schemas (`packages/validation`), currency/piastre rounding arithmetic, Moving Weighted Average (MWA) calculations, commission surcharge math (`B + round(B * r / 100)`), proportional receipt surcharge allocation, and Electron IPC channel allow-list guards.
- **React Component Tests (`Vitest` + `jsdom` + `@testing-library/react`):** Verify RTL `dir="rtl"` rendering, Arabic validation error display, progressive-disclosure form behavior, and role-based UI hiding.
- **Command:** `npm test`

### Tier 2 — Backend API & Database Transaction Tests (`Vitest` + `Supertest`)

- **Scope:** Express REST endpoints (`/api/v1/...`), OpenAPI schema conformance, fixed-role authorization enforcement (`OWNER`, `ADMIN`, `CASHIER`, `WORKER`), and real PostgreSQL ACID transaction tests covering:
  - Rejection of negative available stock and concurrent race conditions.
  - Idempotency on repeated confirm requests (zero duplicate stock or payment postings).
  - Atomic Assembly Order completion (consume BOM components once + receive finished product once; subsequent sale deducts finished product only).
  - Maintenance actual part consumption timing (consume once on workshop part issue; zero duplicate deduction on maintenance invoice creation or reprint).
  - Linked partial/full sales returns (prevent returning > net sold; restock saleable vs quarantine damaged; proportional commission & receivable reversal).
  - Immutability of confirmed invoices.

### Tier 3 — End-to-End Offline Workflow Tests (`Playwright`)

- **Scope:** Full-stack user journeys running in `ar-EG` locale (`Africa/Cairo` timezone) against local frontend + local Express API (+ Electron desktop build in Phase 12–13):
  - **Offline Boot Verification:** Block all external network routes (`page.route('https://**', route => route.abort())`) to prove 100% of fonts (Cairo), logos, images, API calls, PDFs, and Excel exports work completely offline.
  - **Bootstrap PIN Security:** Log in with bootstrap PIN `1234` -> verify mandatory PIN change screen blocks normal navigation until updated.
  - **Daily Shop Journeys:** Purchase receipt -> Assembly completion -> POS cash/Vodafone Cash/credit sale -> Thermal receipt preview (verifying zero employee commission disclosure on customer copy) -> Partial return -> Maintenance intake + tag print + part usage + repair invoice -> Cash shift close -> Encrypted backup & clean-DB restoration.
- **Command:** `npm run test:e2e`

---

## 3. Minimum Acceptance Test Traceability (PRD Section 15)

Every phase from Phase 03 through Phase 13 maps directly to the 14 mandatory acceptance criteria table in `docs/requirements/Equipment_ERP_PRD_V1.0.md` (Section 15), culminating in full regression execution before Phase 13 sign-off.
