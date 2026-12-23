# Database Strategy (`DATABASE_STRATEGY.md`)

## 1. Phase 00 Scope Boundary

Per **Section 14** and **Section 17**:

- PostgreSQL + Prisma ORM (`prisma/schema.prisma`) are initialized in Phase 00 with **only** the `SystemRuntimeMeta` bootstrap model (`system_runtime_meta`).
- **The full domain schema is intentionally NOT finalized in Phase 00.** Complete entity-relationship modeling (ERD), table constraints, indexes, and SQL migrations are dedicated to **Phase 02**, subject to explicit Product Owner review and approval.
- Destructive commands (`prisma migrate reset`, `DROP SCHEMA`, `prisma db push --force-reset`) are **strictly prohibited**.

---

## 2. Core PostgreSQL Engineering Standards (Mandatory for Phase 02+)

### 2.1 Dual Identifiers: UUID Internal Keys + Human Document References

- Every primary entity uses an immutable **UUID (`@db.Uuid`)** primary key (`id`) so records remain globally unique when migrating later to a centralized multi-branch PostgreSQL server.
- Every operational document and catalog item carries a unique, stable, human-readable reference constrained by a PostgreSQL `UNIQUE` index:
  - Products: `PRD-0001` (or merchant-defined immutable internal code)
  - Sales Invoices: `INV-000001`
  - Sales Returns: `RET-000001`
  - Purchase Invoices: `PUR-000001`
  - Assembly Orders: `ASM-000001`
  - Maintenance Orders: `MNT-000001`
  - Stocktakes: `STK-000001`
- Confirmed document numbers are **never reused**.

### 2.2 Financial & Quantity Arithmetic Precision (Zero Floating-Point Money)

- **Never** use IEEE-754 `Float` / JavaScript floating-point math for currency, commission rates, or stock quantities.
- Monetary columns use PostgreSQL `NUMERIC(14, 2)` (or integer minor units / piastres with deterministic rounding rules) handled in TypeScript via `Prisma.Decimal` / integer piastre helpers.
- Stock quantities use `NUMERIC(14, 3)` to support fractional units (`meter`, `liter`) alongside integer units (`piece`, `set`, `carton`) with unit-level precision validation (`FR-CAT-04`).

### 2.3 Append-Only Ledgers & Historical Snapshots

- **Inventory Movement Ledger (`FR-INV-01`):** Cached location stock balances (`onHandQty`, `reservedQty`, `damagedQty`) are updated **only** inside the same ACID database transaction (`prisma.$transaction`) that inserts an immutable `StockMovement` row (`OPENING`, `PURCHASE_RECEIPT`, `SALE_ISSUE`, `SALES_RETURN`, `PURCHASE_RETURN`, `ASSEMBLY_COMPONENT_ISSUE`, `ASSEMBLY_OUTPUT_RECEIPT`, `MAINTENANCE_PART_ISSUE`, `MAINTENANCE_PART_RETURN`, `STOCKTAKE_ADJUSTMENT`, `LOCATION_TRANSFER`).
- **Database Check Constraints:** PostgreSQL `CHECK (on_hand_qty >= 0)` and `CHECK (on_hand_qty - reserved_qty >= 0)` enforce non-negative available stock at the database engine level in addition to service-layer checks.
- **Idempotency Keys:** Every confirmation/posting endpoint requires an `idempotencyKey` (or atomic state transition check `WHERE status = 'DRAFT'`) so double-clicking "تأكيد الفاتورة" or retrying never deducts stock or posts treasury movements twice.
- **Historical Snapshots:** Confirmed invoices freeze item names, unit costs (`frozenUnitCost` at Moving Weighted Average), base selling prices, seller attribution, commission rate (`commissionRatePct`), and commission amount (`commissionAmount`) so future price or commission-rate edits never mutate historical records.

### 2.4 Timestamps & Timezone Discipline

- All timestamps are stored in PostgreSQL as `TIMESTAMPTZ(3)` in **UTC**.
- Business-day filters, shift summaries, and printed receipts format and group timestamps explicitly in the **`Africa/Cairo`** timezone (`ar-EG`).

---

## 3. Local PostgreSQL Setup & Configuration (Windows V1)

1. **Installation Topology:** PostgreSQL 16+ runs as a local Windows service bound strictly to `127.0.0.1:5432` (no Docker Desktop required on the shop PC).
2. **Database & Encoding:**
   - Database name: `modern_store_erp`
   - Encoding: `UTF8` (full Arabic Unicode support)
3. **Connection String (`.env`):**
   ```env
   DATABASE_URL="postgresql://postgres:<STRONG_LOCAL_PASSWORD>@127.0.0.1:5432/modern_store_erp?schema=public"
   ```
4. **Safe Migration Workflow:**
   - Development (Phase 02+): `npx prisma migrate dev --name <descriptive_step>`
   - Production / Shop Upgrade: Pre-upgrade encrypted backup → `npx prisma migrate deploy` → `/api/v1/health` verification.
