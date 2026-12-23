# Database ERD & Relational Design (`ERD.md`)

**Project:** Modern Store Desktop ERP (`مودرن أستور`)  
**Phase:** Phase 02 — Complete PostgreSQL Schema, Constraints & Safe Seeds  
**Engine:** Local PostgreSQL 16+ (UTF-8, bound to `127.0.0.1:5432`) via Prisma ORM

---

## 1. Design Principles Enforced

1. **Dual Identifiers:** Every table uses an immutable UUID primary key (`id UUID`), plus unique human-readable document codes (`PRD-`, `INV-`, `RET-`, `PO-`, `PUR-`, `PRET-`, `ASM-`, `MNT-`, `STK-`, `TRX-`) tracked in `document_sequences`.
2. **Zero Floating-Point Money:** All currency columns use `NUMERIC(14, 2)` (EGP); percentages use `NUMERIC(5, 2)`; stock quantities use `NUMERIC(14, 3)` (supporting `piece`, `set`, `meter`, `liter`, `carton`).
3. **UTC Timestamps:** All timestamps use `TIMESTAMPTZ(3)` stored in UTC, formatted in `Africa/Cairo` on UI and printouts.
4. **Approved 2-Role Model (`OD-03`):** `FixedRole` enum contains only `OWNER` and `STAFF`. `Employee` records exist independently of `UserAccount` PIN login credentials (`ERP-03`).
5. **Immutable Ledgers & Idempotency:** Confirmed invoices/orders are never overwritten or deleted (`ERP-24`); every stock change creates an append-only `stock_movements` row inside a `prisma.$transaction`; `idempotency_key` columns prevent duplicate postings on retry or double-click.
6. **Zero Invented Stock/Prices (`ERP-19`):** Seed script initializes categories, logical locations, default payment accounts, document sequences, and the bootstrap Owner PIN (`1234` with `must_change_pin = true`)—never fabricated quantities, costs, or prices.

---

## 2. High-Level Entity-Relationship Diagram

```mermaid
erDiagram
  %% Identity & Governance
  Employee ||--o| UserAccount : "optional PIN login"
  UserAccount ||--o{ AuditLog : "performs"
  Employee ||--o{ SalesInvoice : "attributed seller"
  Employee ||--o{ MaintenanceOrder : "assigned technician"
  Employee ||--o{ CommissionEntry : "earns"

  %% Catalog & Dynamic Attributes
  Category ||--o{ Category : "subcategories"
  Category ||--o{ CategoryAttribute : "defines"
  Category ||--o{ Product : "classifies"
  Product ||--o{ ProductVariant : "variants"
  Product ||--o{ ProductAttributeValue : "has specs"
  CategoryAttribute ||--o{ ProductAttributeValue : "typed schema"
  Product ||--o{ ProductImage : "local photos"

  %% Inventory & Stocktaking
  Location ||--o{ StockBalance : "holds"
  Product ||--o{ StockBalance : "tracked per location"
  Product ||--o{ StockMovement : "append-only ledger"
  Location ||--o{ StockMovement : "at location"
  StocktakeSession ||--o{ StocktakeItem : "expected vs actual"

  %% Purchasing & Suppliers
  Supplier ||--o{ PurchaseOrder : "optional PO"
  Supplier ||--o{ PurchaseInvoice : "bills"
  PurchaseOrder ||--o{ PurchaseOrderLine : "contains"
  PurchaseInvoice ||--o{ PurchaseInvoiceLine : "receives"
  PurchaseInvoice ||--o{ PurchaseReturn : "returns"

  %% Customers, Sales & Returns
  Customer ||--o{ SalesInvoice : "buys"
  SalesInvoice ||--o{ SalesInvoiceLine : "contains"
  SalesInvoice ||--o{ SalesReturn : "reversed by"
  SalesReturn ||--o{ SalesReturnLine : "returns"
  SalesInvoice ||--o{ CommissionEntry : "snapshots"

  %% Assembly & Maintenance
  Product ||--o{ BomTemplate : "finished SKU recipe"
  BomTemplate ||--o{ BomTemplateLine : "components"
  BomTemplate ||--o{ AssemblyOrder : "instantiates"
  AssemblyOrder ||--o{ AssemblyOrderComponent : "copied actual parts"
  Customer ||--o{ MaintenanceOrder : "owns repair device"
  MaintenanceOrder ||--o{ MaintenancePhoto : "intake/repair evidence"
  MaintenanceOrder ||--o{ MaintenancePartUsage : "actual used parts"
  MaintenanceOrder ||--o{ MaintenanceServiceLine : "labor/services"
  MaintenanceOrder ||--o| SalesInvoice : "linked customer invoice"

  %% Treasury, Shifts & Expenses
  TreasuryAccount ||--o{ TreasuryTransaction : "tracks"
  CashShift ||--o{ TreasuryTransaction : "groups shift cash"
  Expense ||--|| TreasuryTransaction : "outflow"
  PaymentAllocation ||--o{ SalesInvoice : "settles"
  PaymentAllocation ||--o{ PurchaseInvoice : "settles"
```

---

## 3. Domain Module Table Summary

| Domain                | Tables                                                                                                                                             | Key Business Invariants                                                                                                                                                                                                                                                |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **System & Auth**     | `system_runtime_meta`, `shop_settings`, `document_sequences`, `employees`, `user_accounts`, `audit_logs`, `backup_records`                         | `FixedRole` (`OWNER`, `STAFF`); hashed PINs only (`pin_hash`); `must_change_pin` forces bootstrap `1234` change; separate `operator_user_id` vs `attributed_employee_id`.                                                                                              |
| **Catalog**           | `locations`, `categories`, `category_attributes`, `products`, `product_variants`, `product_attribute_values`, `product_images`                     | Immutable unique `internal_code`; `ProductType` (`READY_GOOD`, `ASSEMBLED_GOOD`, `SPARE_PART`, `SERVICE`); `SERVICE` items never move stock.                                                                                                                           |
| **Inventory**         | `stock_balances`, `stock_movements`, `stocktake_sessions`, `stocktake_items`                                                                       | PostgreSQL `CHECK (on_hand_qty >= 0)` and `CHECK (on_hand_qty - reserved_qty >= 0)`; immutable `stock_movements` with `frozen_unit_cost`; `last_movement_at` snapshot guard prevents stale stocktake overwrites (`FR-INV-04`).                                         |
| **Purchasing**        | `suppliers`, `purchase_orders`, `purchase_order_lines`, `purchase_invoices`, `purchase_invoice_lines`, `purchase_returns`, `purchase_return_lines` | PO is non-stocking; purchase receipt updates stock once with allocated `landed_cost` updating MWA; purchase returns linked to source invoice lines.                                                                                                                    |
| **Customers & Sales** | `customers`, `sales_invoices`, `sales_invoice_lines`, `sales_returns`, `sales_return_lines`                                                        | Mandatory `customer_id` (`name` required; phone mandatory on credit & maintenance per `OD-02`); `DRAFT` editable/deletable, `CONFIRMED` immutable (`ERP-24`); stores both `base_unit_price` and `customer_unit_price` (proportional surcharge allocation per `OD-01`). |
| **Assembly**          | `bom_templates`, `bom_template_lines`, `assembly_orders`, `assembly_order_components`                                                              | Versioned BOM templates; components copied into order so template edits never mutate history; atomic completion consumes components once and receives finished SKU once (`ERP-21`).                                                                                    |
| **Maintenance**       | `maintenance_orders`, `maintenance_photos`, `maintenance_part_usages`, `maintenance_service_lines`                                                 | Customer device is not shop inventory; no mandatory approval gate (`ERP-09`); `maintenance_part_usages` posts stock issue when actually used (`ERP-29`) — linking `sales_invoice_id` never deducts parts again.                                                        |
| **Commissions**       | `commission_entries`, `commission_settlements`                                                                                                     | Snapshot of `commission_rate_pct`, `base_amount`, `commission_amount`; **pending on credit / payable proportionally on collection** (`OD-04`); proportional reversal on sales returns (`ERP-23`).                                                                      |
| **Treasury & Shifts** | `treasury_accounts`, `cash_shifts`, `treasury_transactions`, `expenses`                                                                            | Cash drawer kept strictly separate from `VODAFONE_CASH` and `INSTAPAY` (`FR-FIN-02`); supplier inventory purchases are NOT duplicated as operating `expenses` (`FR-REP-03`).                                                                                           |
