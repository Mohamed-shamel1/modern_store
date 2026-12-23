# Approved Core Business Rules (`CORE_BUSINESS_RULES.md`)

This document codifies the non-negotiable business invariants from **`Equipment_ERP_PRD_V1.0.md`** and **Section 12**. Every backend service, database transaction, and test suite must enforce these rules.

---

## 1. Inventory & Costing Invariants (`FR-INV-01` – `FR-INV-05`, `ERP-08`)

1. **Movement-Only Stock Changes:** Every single change in stock quantity—including opening stock (`ERP-19`)—must create an immutable `StockMovement` record referencing its source document, actor, timestamp, location, quantity delta, and unit cost. Direct overwriting of posted stock balances is strictly prohibited.
2. **Zero Negative Available Stock:** `availableQty = onHandQty - reservedQty`. Any operation attempting to reduce `availableQty` below `0` must fail atomically and return a clear Arabic explanation naming the short item and current available quantity.
3. **Moving Weighted Average (MWA) Costing:**
   - Incoming stock receipts (opening stock, purchase receipts with allocated landed/transport costs, assembly finished-good receipts) recalculate the item's MWA unit cost:
     $$\text{New MWA} = \frac{(\text{Current OnHand} \times \text{Current MWA}) + (\text{Received Qty} \times \text{Incoming Unit Cost})}{\text{Current OnHand} + \text{Received Qty}}$$
   - Outgoing stock issues freeze the current MWA unit cost onto the movement and line item (`frozenUnitCost`) for accurate COGS and return reversal.
4. **Services Never Move Stock (`FR-CAT-02`):** Items of type `SERVICE` (e.g., labor, workshop service fees) bypass stock quantity checks and ledger movements.
5. **Stale Stocktake Protection (`FR-INV-04`):** Physical stocktaking snapshots expected quantities at count start and validates/locks intervening movements before posting variance adjustments so live sales are never overwritten by stale paper counts.

---

## 2. Equipment Assembly Invariants (`ERP-06`, `ERP-21`, `FR-ASM-01` – `FR-ASM-04`)

Real shop context: **Modern Store** assembles complete belt-driven air compressors (such as the `MODERN 50L` and `MODERN STORE 200L` units observed in shop reference photos) from stocked air tanks, compressor heads (`Z2080`, etc.), electric motors, pulleys, V-belts, wire belt guards, pressure switches, gauges, and braided discharge tubes.

1. **Snapshot BOM Components per Order:** Creating an Assembly Order copies the BOM template lines into order-specific component rows (allowing custom substitutions or quantity tweaks without mutating historical orders or future templates).
2. **Atomic Completion Transaction:** Confirming Assembly Order completion (`IN_PROGRESS -> COMPLETED`) executes in **one database transaction**:
   - Verifies all required component quantities are available.
   - Posts `ASSEMBLY_COMPONENT_ISSUE` movements deducting each component once.
   - Computes finished assembly unit cost = `sum(actual issued component costs) + approved direct assembly labor/overhead`.
   - Posts `ASSEMBLY_OUTPUT_RECEIPT` adding the finished equipment SKU to stock and updating its MWA cost.
3. **No Double Deduction at Sale:** Selling the finished assembled compressor deducts **only** the finished compressor SKU (`1` compressor). Its BOM components are **never deducted again** on sale.

---

## 3. Maintenance & Workshop Invariants (`ERP-09`, `ERP-29`, `ERP-30`, `FR-MNT-01` – `FR-MNT-06`)

1. **Customer Property Separation:** A customer's compressor or car-wash pump received for repair is tracked via an independent Maintenance Order (`MNT-XXXXXX`) and is **never** added to shop saleable inventory.
2. **Intake Evidence & Dual Printouts:** Intake records customer details, device type/model/optional serial, accessories received, reported defect, and intake photos, then prints:
   - Customer **Intake Receipt** (`إيصال استلام صيانة`).
   - Separate **Physical Device Identification Tag** (`ملصق تعريف الجهاز`) affixed to the machine showing `MNT` reference, customer name, device summary, and intake date (omitting unnecessary phone exposure on physical tags per `FR-MNT-02`).
3. **No Customer Approval Gate Blocking Progress:** Status progresses (`Draft -> Received -> Inspecting -> In Repair / Awaiting Parts -> Completed / Ready -> Delivered` or `Cancelled / Returned Unrepaired`) without a mandatory customer sign-off gate inside the software.
4. **Consume Spare Parts When Actually Used (`ERP-29`):**
   - Issuing a spare part (e.g., gasket set, connecting rod, pressure switch, belt) to a repair job posts `MAINTENANCE_PART_ISSUE` **at the moment of confirmed workshop usage**.
   - Unused issued parts are returned via a linked `MAINTENANCE_PART_RETURN` movement; damaged parts are quarantined separately.
   - **Generating, confirming, or reprinting the customer Maintenance Invoice MUST NEVER deduct those parts from stock a second time.**

---

## 4. Employee Commission Invariants (`ERP-10`, `ERP-22`, `ERP-28`, `FR-COM-01` – `FR-COM-04`)

1. **Additive Customer Surcharge Formula:**
   - Let $B$ = eligible billable invoice subtotal after discounts.
   - Let $r$ = attributed seller's configured commission percentage ($r \ge 0$).
   - Commission $C = \text{round}(B \times \frac{r}{100})$.
   - Customer Payable Total $T = B + C$.
   - _Verified Example:_ $B = 1{,}000\text{ EGP}$, $r = 2\% \implies C = 20\text{ EGP}$, $T = 1{,}020\text{ EGP}$. Shop retains full $1{,}000\text{ EGP}$ base revenue; employee accrues $20\text{ EGP}$ commission entitlement.
2. **Strict Internal Confidentiality (`ERP-28`):**
   - Commission rate, commission amount, employee earnings, and purchase costs are **strictly internal**.
   - Customer-facing thermal receipts and printed invoices must **never** display a line or label mentioning employee commission. (See `OPEN_DECISIONS.md` `OD-01` regarding deterministic proportional line allocation on receipts per `FR-SAL-05`).
3. **Immutable Historical Snapshots & Return Adjustments:**
   - Changing an employee's commission rate affects **future invoices only**; historical invoices retain their original snapshot.
   - Partial or full sales returns reverse the proportional commission entitlement using the original invoice's snapshot rate/allocation.

---

## 5. Customers, Sales Invoices & Returns (`ERP-11`, `ERP-23`, `ERP-24`, `ERP-26`, `FR-SAL-01` – `FR-SAL-07`)

1. **Mandatory Customer Association:** Every sales invoice links to a customer record (`customer.name` mandatory; `customer.phone` optional on ordinary paid sales; duplicate-name suggestions shown instead of silent auto-merging when phone is absent).
2. **Draft vs. Confirmed Immutability:**
   - `DRAFT` invoices hold no posted stock or treasury movements and may be edited or deleted freely.
   - `CONFIRMED` invoices are **immutable**—they cannot be edited or deleted. Corrections require a linked Return (`RET-`) or controlled Cancellation document recording actor, timestamp, and reason.
   - Reprinting an invoice or receipt is a pure read operation and **never** repeats stock, commission, or treasury postings.
3. **Linked Sales Returns:**
   - Return quantities are validated against `soldQty - previouslyReturnedQty` per original invoice line.
   - Returned items are classified by condition: **Saleable** (restocked to available inventory at original frozen issue cost) or **Damaged/Quarantined** (placed in quarantined stock without inflating available stock).
   - Financials settle either by reducing the customer's unpaid receivable balance (`فلوس عند العميل`) or recording a treasury refund outflow.

---

## 6. Fixed Roles, Treasury & Backups (`ERP-03`, `ERP-15`, `ERP-18`, `ERP-25`)

1. **Fixed Roles & Decoupled Staff Records:** Roles are fixed (`OWNER`, `ADMIN`, `CASHIER`, `WORKER`) and enforced on every backend route. Workshop technicians or floor sellers can exist as Employee records for invoice/repair attribution without having a login PIN. Bootstrap Owner PIN `1234` forces an immediate PIN change on first login; PINs are hashed, rate-limited, and never stored in plaintext.
2. **Operational Treasury (No V1 General Ledger or Tax):** Separate tracking for physical Cash shifts vs. electronic wallets (`Vodafone Cash`, `InstaPay`), customer receivables, supplier payables, operating expenses, commission disbursements, and owner deposits/withdrawals. Inventory purchases increase stock asset valuation and supplier payable/cash outflow—they are **not** double-counted as operating expenses when calculating operational profit (`FR-REP-03`). No VAT or e-invoicing in V1 (`ERP-25`).
3. **Encrypted Full Backups:** Backups bundle PostgreSQL dump + all runtime product/maintenance images + configuration + version/checksum manifest in an encrypted archive. Excel exports are **never** treated as system backups.
