# Product Requirements Document — Equipment & Spare Parts ERP
**Version:** 1.0 | **Date:** 18 December 2026 | **Status:** Initial requirements baseline for Product Owner review  
**Product:** Windows Desktop ERP for an equipment retailer, assembly and repair workshop (working title; brand not yet selected).  
**Currency:** EGP (proposed default, configurable). **UI:** Arabic RTL, clear navigation and fast POS. The English identifiers in this document are technical labels.

## 1. Product goal
Replace paper records and disconnected stock/sales records with one offline system. Manage ready-made equipment, spare parts, assembled equipment, consumables and services. Track each customer's history, every stock movement, assembly and maintenance job, seller commissions, collections and outstanding balances. The first release targets one branch, one Windows computer and local storage. Prepare the codebase for later centralized web and mobile clients without requiring internet now.

### Scope
- Catalog, stock locations, inventory ledger, opening balances and physical stocktaking.
- POS, purchase invoices, suppliers, customers, payments, simple returns and reversals.
- Assembly orders/BOM, maintenance orders, device photo evidence, intake/delivery receipts and printable workshop tags.
- Staff/fixed roles, PIN login, commissions, financial operational reports and cash closing.
- Offline PDF/Excel exports, thermal printing, backups, restoration, versioned updates.
- No dynamic permission editor, barcode requirement, full accounting ledger, tax calculation, electronic invoicing integration, online payment integration, cloud sync, mobile app or e-commerce in V1. Regulatory suitability of operating invoices is to be checked separately before production use.

## 2. Product Owner decisions
| ID | Baseline |
|---|---|
| ERP-01 | Single-computer desktop offline, future server/web/mobile readiness. |
| ERP-02 | One branch; logical shop, stock and workshop locations may be configured. |
| ERP-03 | Fixed roles, owner/admin and staff; PIN authentication; employee records separate from login accounts. |
| ERP-04 | Dynamic categories, product attributes and variants, product images, ready goods/spare parts/assembled goods/services. |
| ERP-05 | Purchase cost, retail and wholesale selling prices; record seller per invoice. |
| ERP-06 | Configurable BOM templates and actual component quantities for custom assemblies. |
| ERP-07 | Superseded by ERP-21: consume components at assembly completion and stock the finished product; sale consumes finished product only. |
| ERP-08 | Moving weighted average for stock cost (recommended default delegated to design). |
| ERP-09 | Full maintenance intake, photographs, inspection, work and delivery; no mandatory in-system customer approval workflow. |
| ERP-10 | Admin sets employee percentage commission; customer surcharge; per-invoice snapshots and employee settlement reports. |
| ERP-11 | Cash, Vodafone Cash, InstaPay, credit/partial payments; small thermal invoice. |
| ERP-12 | Purchases and balances, optional PO, direct purchase invoice, receipts and purchase returns. |
| ERP-13 | Simple returns, superseded/confirmed by ERP-23. |
| ERP-14 | Full stocktaking, inventory movement reports, date-range reports, preview and PDF export. |
| ERP-15 | Operational finances (treasury, shifts, collections, payments, expenses), not general ledger accounting. |
| ERP-16 | Name/code search and unique document references; no barcode scanning requirement. |
| ERP-17 | PDF and Excel reports. |
| ERP-18 | Simple scheduled encrypted full backups, multiple versions, recovery and backup before upgrades. |
| ERP-19 | Opening inventory and balances; manual entry and Excel import; category/demo seed only, no invented real stock or costs. |
| ERP-20 | Offline V1; cloud/server/web/mobile later. |
| ERP-21 | A: component consumption and finished goods receipt at confirmed assembly completion; no double deduction at sale. |
| ERP-22 | Seller's configured percentage added to eligible invoice subtotal; commission not subtracted from the shop's base sale value. |
| ERP-23 | B: simple full and partial sales returns linked to the original sale, including stock condition and financial adjustment. |
| ERP-24 | B: draft edit/delete; finalized documents immutable; corrections by documented reversal/return and audit. |
| ERP-25 | A: no tax calculation or electronic invoice integration in V1. |
| ERP-26 | Customer name mandatory; phone optional on ordinary sales. Proposed operational rule: phone required on maintenance and credit, pending verification. |
| ERP-27 | See ERP-29 (repair parts stock timing). |
| ERP-28 | B: commission internal, never a separately labelled employee commission on customer invoices; full history retained internally. |
| ERP-29 | A: consume repair parts when actually used, not again when invoicing. Chosen to preserve the actual stock balance; customer repair invoice lists every charged part and service. |
| ERP-30 | B: intake photos/data, receipt, physical workshop label/tag identifying maintenance order. |

## 3. Personas and access
| Role | Proposed fixed scope |
|---|---|
| OWNER | Full access, staff/commission administration, reports/costs, stock adjustments, reversals, database backups and restoration. |
| ADMIN | Operational management and administration (subject to owner-only destructive/configuration rules); products, purchases, stock, sales, repair and assembly. |
| CASHIER | Customer lookup, permitted sale prices, POS, payment collection, printing and authorized returns; no confidential cost/commission reports or settings. |
| WORKER | Operational assembly/maintenance intake and progress; restricted financial and administrative access. |

Fixed role checks must be enforced by backend, not only hidden frontend elements. An employee may exist without credentials. Record the logged-in operator and the attributed seller/technician separately. Staff deactivation prevents new use but preserves history. Initial owner PIN 1234 is a bootstrap only; force change before live use, hash PINs, rate-limit attempts, auto-lock and define offline owner recovery. No plain text PIN storage. Exact role matrix requires confirmation before implementation.

## 4. Catalog and storage
**FR-CAT-01** Create/edit/archive categories/subcategories and define category-specific typed attributes (text, numeric, select, boolean, units). Examples: HP, liters, pressure, belt size, compatible models. Product can belong to relevant categories and compatible equipment types without hard-coded models.
**FR-CAT-02** Product: immutable unique internal code, name, type, category, image(s), brand/model, unit, purchase cost, wholesale/retail price, storage location, minimum-stock alert, active status, attributes, notes. Variants have independent identifiers, prices and stock. Services never move stock.
**FR-CAT-03** Search by Arabic/English name and code; filter category and availability. No mandatory barcode or manufacturer serial number; a serial or reference may optionally be recorded for device history.
**FR-CAT-04** Support piece, set, meter, liter and carton with defined unit conversions where applicable; stock quantity precision configurable by unit.

## 5. Inventory and stocktaking
**FR-INV-01** All changes through a stock movement ledger (opening, purchase receipt, sale, sales return, purchase return, assembly component issue/output, repair issue/return, physical adjustment, transfer). No direct overwrite of posted stock.
**FR-INV-02** Show on-hand, reserved (optional before assembly/repair), available and damaged/quarantined quantities by logical location. Prevent negative available stock. Use atomic transactions and idempotent posting to avoid duplicate deductions.
**FR-INV-03** Calculate moving weighted average per stocked item using actual incoming costs; freeze outgoing unit cost on posting. Assembly output cost = actual component issue costs + approved actual assembly labor/overhead; separate customer charges from labor costs.
**FR-INV-04** Physical stocktake: choose all/specific location/category/items, snapshot expected quantity, record actual count, calculate variance, reason, review/approve adjustment. Prevent stale counts from overwriting intervening movements (lock affected items or validate movement changes before posting).
**FR-INV-05** Daily/weekly/monthly/custom-period movement and end-balance reports, plus manual physical counts; reports do not imply goods were physically counted. Export and preview PDF/Excel.

## 6. Assembly (Manufacturing)
**FR-ASM-01** BOM templates linked to finished SKU; versioned component list, units, quantity and notes; support manual/custom assembly and approved substitutions. Copy actual components into each order so template edits do not change historical orders.
**FR-ASM-02** Order states Draft → In Progress → Completed, or Cancelled. A pending reservation may reduce available stock before completion; it is not a posted consumption.
**FR-ASM-03** At completion, verify components, post component issues and finished SKU receipt in one database transaction; assign actual costs and quantity, capture operator/time. Failed or duplicate completion must not affect stock.
**FR-ASM-04** Selling an assembled item consumes only finished product quantity. Do not consume BOM components again. Cancellation before completion releases reservations; post-completion reversal needs explicit documented inventory adjustments and must not reverse sold goods.
Example: 10 motors → one assembled compressor completed → 9 motors and 1 compressor available → compressor sold → 9 motors and 0 compressors. Component costs are not counted twice in stock valuation.

## 7. Maintenance and workshop
**FR-MNT-01** Intake order: unique MNT reference; customer; device type/model/optional serial, customer-provided accessories, intake condition, defect, photos, times, expected delivery date, employee and assigned technician. Device is customer property, not shop inventory.
**FR-MNT-02** Print intake receipt and separate physical tag showing MNT reference, customer name/device and intake date (avoid unnecessary phone on exposed tags). Search order by reference or customer. New intake for repeat visits preserves previous history.
**FR-MNT-03** Status Draft → Received → Inspecting → In Repair / Awaiting Parts → Completed / Ready → Delivered; support cancelled/returned unrepaired with documented treatment of issued parts. No customer approval gate; inspection and work notes remain recorded.
**FR-MNT-04** Record work performed, diagnosis, photos, technician, parts and actual quantities, service/labor lines and charges. Optional reserve before use. Post part issue when confirmed actually used; return unused parts through linked movement; damaged parts recorded separately.
**FR-MNT-05** Generate linked maintenance invoice from used parts and performed services, with descriptions, quantities, unit prices, line totals, labor and final payable total. No second stock issue on maintenance invoice creation or reprint. Additional parts after invoicing require a new linked adjustment/document.
**FR-MNT-06** Internal order/customer history includes costs, technician/seller, commission and payment records; customer copy shows work/parts and customer prices, not internal cost or employee commission. Print delivery receipt and mark delivered; capture outstanding balance if applicable.

## 8. Sales, invoice and returns
**FR-SAL-01** Fast POS with product lookup, stock availability, retail/wholesale selection, quantities, permitted custom sale price, discount, service lines, customer name (required), optional phone, seller attribution. Allow reusing customer records; when phone missing, suggest similar names rather than automatically merging them.
**FR-SAL-02** Draft preview before posting; confirmed sale atomically posts stock, invoice totals, commission snapshot and payments/receivables. Invoice number unique stable (e.g., INV-000001); no reuse. Reprinting never posts stock again.
**FR-SAL-03** Payment methods: cash, Vodafone Cash, InstaPay, credit and partial/mixed settlement using the supported collection methods. Offline entries record payment, not externally process money.
**FR-SAL-04** Every customer profile shows all sales/maintenance invoices, line items, date, amounts paid, due, returns, previous receipts and search by reference.
**FR-SAL-05** Customer thermal receipt lists billable item/service descriptions, quantities, actual charged prices, discounts and final total, amount paid/balance, payment mode, invoice number/date and necessary shop/customer information. Internal copy includes commission and attributed staff. Do not separately label employee commission or disclose employee earnings on customer receipt; show accurate charge totals (allocate surcharge proportionally to final customer-facing prices, with deterministic rounding). Optional PDF preview and reprint.
**FR-SAL-06** Simple partial/full return linked to invoice and original lines; cannot return more than net sold. Reverse proportional price and commission using original snapshots; return saleable stock at historical cost, quarantine damaged items; refund or reduce receivable. Preserve original invoice.
**FR-SAL-07** Draft delete allowed; confirmed invoice cannot be directly altered/deleted. Corrections via linked cancellation/return and repost if needed, with reason and actor. Cancel only when stock/payment consequences can be safely reversed.

## 9. Commissions
**FR-COM-01** Admin/owner configures employee percentage (including zero), active status; applies to selected attributed seller on each posted eligible invoice. Technician compensation/commission records separate from customer-facing labor/service charges. Exact technician formula remains to be confirmed when needed; no automatic unapproved duplicate commission.
**FR-COM-02** Proposed mathematical baseline: B = billable sales/service subtotal after discounts; commission C = round(B × percentage / 100); customer payable T = B + C. Example: B=1,000; 2%=20; T=1,020 EGP. If discounts/returns apply, recalculate based on original line allocations; never compound commission on itself.
**FR-COM-03** Store rate, base, amount, seller, source invoice and historical adjustments. Do not recalculate old invoices when rate changes. Track earned, settled and outstanding amounts per employee and period; record disbursement as treasury outflow. Internal financial reports reconcile base revenue, customer surcharge, total collected/due and employee payable without double-counting commission as revenue/cost.
**FR-COM-04** Owner sees employee daily/weekly/monthly/date-range report: invoices, gross base sales, returns, commission base, accrued commission, adjustments, payments and outstanding. Whether commissions on credit become eligible for payout at sale or collection requires confirmation.

## 10. Purchases, suppliers, returns
**FR-PUR-01** Supplier profile and balance; optionally create purchase order, also support direct invoice. Purchase order is not stock. Receipt updates stock once; support partial receipts and link supplier invoice; prevent double receipt.
**FR-PUR-02** Record supplier, external invoice ref/date, items, quantity, cost, discounts, transport/approved landed costs, payment/due. Allocate landed cost consistently to received lines and update inventory valuation. Purchases do not automatically become operating expense.
**FR-PUR-03** Supplier payments and credit, account statement and purchase returns linked to source with outstanding returnable quantities and valuation/financial adjustments. Preserve posted history.

## 11. Treasury, expenses and reporting
**FR-FIN-01** Opening balances by configured cash/payment account; record sale/supplier settlements, receipts, refunds, expenses, employee commission payments, transfers and owner withdrawals/deposits as separate movement types.
**FR-FIN-02** Open/close day or cashier shift: expected balance, actual cash, variance/reason/review. Keep electronic payment records separate from physical cash. Track client/supplier debts and partial settlements.
**FR-REP-01** Dashboard: today sales, collected vs due, stock value/low stock, active repair orders, ready assemblies, expenses and gross/operational profit estimates. Date filters and group by item/customer/seller.
**FR-REP-02** Reports: sales/returns, purchases/supplier balances, customer statements, stock movement/valuation, historical stock, low/slow stock, physical counts and differences, assembly orders/costs, maintenance history/used parts/labor, commission settlement, treasury and expenses. Daily/weekly/monthly/custom date range. Preview, PDF and Excel. Access to confidential cost/profit based on fixed role.
**FR-REP-03** Financial definitions: net customer billings minus reversals; collected amounts separate; COGS uses immutable issue cost; customer labor revenue distinct from labor expense; profit report accounts for supplier goods when consumed/sold, not simultaneously as purchase expense. No full statutory ledger.

## 12. Data entry and safeguarding
**FR-DAT-01** First-run setup: shop profile/logo, currency, owner credential, locations, invoice numbering, printer, opening inventory quantity/cost, balances, suppliers/customers. Category seed derived from visible products: compressors, compressor mechanical spares, motors, tanks, belts/hoses, pressure fittings, washer/foam equipment, hand/power tools, cleaning supplies and accessories. Product names/model variants are illustrative until merchant verifies them; never seed real quantities/prices inferred from photos.
**FR-DAT-02** Excel template importer with preview, validation, duplicate detection, per-row errors and explicit confirm. Opening entries post ledger once; no duplicates on retry. Import must not overwrite confirmed historical invoices.
**FR-BKP-01** One-click encrypted full backup plus daily scheduled backup, retention of multiple dated copies, optional external storage. Store DB archive, product/repair photos, attachment files, app configuration, schema/application version and manifest/checksums. Protect recovery key separately; never store raw credentials in export files.
**FR-BKP-02** Restore with preview/version compatibility, backup current state before restoring, validate integrity and report results; test recovery on clean computer. Excel is a data/report export, not a full backup.
**FR-UPD-01** Windows installer/upgrade must preserve data directories, service settings and images; verified full backup before migration; apply versioned migrations only, health check after update; recovery/rollback plan. Uninstallation must not silently erase user data.

## 13. Architecture and stack
Single-computer topology: Electron desktop renderer (React/TypeScript) → local Express.js REST API → Prisma ORM → local PostgreSQL Windows service. Backend and DB bind locally; no public ports. Local file storage through backend abstraction; bundled logos/fonts/styles, no runtime CDN dependencies. Background start/stop/health checks; no Docker Desktop requirement for the shop. Electron hardened IPC, context isolation, renderer no direct DB/OS access. Modular monolith, fixed roles and service-layer transaction rules. REST versioning/OpenAPI, UUID internal IDs plus human references; schema versioned migrations. Currency arithmetic in decimal or integer minor units; never floating point for money. Use UTC timestamps with Egypt display timezone.  
Frontend: React, TypeScript, Tailwind/shadcn UI, React Hook Form/Zod, TanStack Query, Zustand, Recharts. Exports: ExcelJS, local PDF generation, HTML thermal templates. Tests: Vitest/Supertest and Playwright/Electron E2E. Packaging: electron-builder.  
Future: same API and PostgreSQL on hosted server; web/mobile clients, secure network authentication, remote storage and backup. Multi-device offline synchronization is a separate future design requiring conflict handling; no claim that it already exists.

## 14. Screen inventory
PIN login/lock; dashboard; POS; invoice details/history; sales returns; customers/profile; products/categories/attributes; stock ledger/locations/adjustment/physical count; purchase invoices/orders/receipts/returns; suppliers; BOM templates/assembly orders; workshop intake/list/details/photos/parts/work/invoice/delivery/tag; employees/commissions; treasury/shift/receipts/payments/expenses; report center; setup/printer/settings/backup-restore. Accessible Arabic RTL with fast keyboard search and clear confirmation before final posting.

## 15. Minimum acceptance testing
| Test | Expected outcome |
|---|---|
| Boot without network | All V1 features, images, fonts, PDF/Excel and printing work locally. |
| User PIN/role | Force bootstrap PIN change; cashier cannot read supplier cost or alter owner settings; worker cannot access restricted reports. |
| Direct purchase receipt | Stock and cost updated exactly once; debt/payment correct. |
| Negative stock or repeated confirm | Reject invalid issue, retry posts no duplicates; atomic rollback on failure. |
| Assembly | Components consumed once, finished SKU stocked, its sale consumes finished SKU only. |
| Maintenance | Intake/photo/tag searchable; actual part issue once; detailed customer invoice and delivery; no extra stock deduction. |
| Commission | 1,000 × 2% = 20; total 1,020; internal detail present, customer receipt accurate but no employee commission label. |
| Customer and credit | Customer searchable; all invoices and payments linked; debt and collection reconcile. |
| Return | Partial quantities validated; inventory/receivable/refund/commission reversed correctly. |
| Immutable invoice | Finalized bill cannot be silently edited/deleted; correction auditable. |
| Physical count | Expected vs actual differences recorded, adjustment approved, historical report correct. |
| Financial report | Collection vs billed and cost vs base revenue distinguishable; cash shift balances reconcile. |
| Backup/restore | Full recovery on a separate clean environment with DB and images; encryption and recovery tested. |
| Upgrade | Existing stock, invoice numbers, photos and balances survive version change; failed migration recoverable. |

## 16. Deployment equipment
Proposed Windows 11 64-bit PC, i5/Ryzen 5-class CPU, 16 GB RAM, 512 GB SSD, Full HD display, USB thermal receipt printer (80 mm recommended), optional compatible cash drawer and USB camera, external SSD/HDD backup and UPS. Validate printer drivers and actual printable width before rollout. No barcode scanner required. Use ordinary label/tag printout compatible with installed printer and securely affix to devices.

## 17. Open implementation details / verification
The decisions above define a usable V1 baseline, not a deployed or tested application. Confirm: exact role access matrix; shop branding/receipt wording; phone required for maintenance/credit versus optional; commission payout timing for credit and technician compensation; exact discount/commission eligibility and invoice line allocation; retention schedule and recovery key custody; printer model; actual initial inventory, prices and customer/supplier balances. No invented seed stock quantities. Release sequencing: foundation/catalog/stock → purchasing/POS/customers → assembly/maintenance → returns/commissions/finance/reports → installation/backup/acceptance. Validate operational accounting and applicable invoice obligations before live use.
