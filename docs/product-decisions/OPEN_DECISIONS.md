# Open Product Decisions & Clarifications (`OPEN_DECISIONS.md`)

> **Status Update (2026-12-22):** All business decisions **`OD-01` through `OD-07`** have been **approved by the Product Owner** and promoted into [`docs/product-decisions/DECISIONS.md`](./DECISIONS.md) (Section 3). This file retains the decision history for audit traceability alongside remaining non-blocking supplied asset notes.

---

## 1. Reconciled Nuance Between Kickoff Prompt & PRD (Requires Confirmation)

### OD-01 — How Customer-Facing Receipt Displays Total When Seller Commission Surcharge Applies

- **Context:**
  - Kickoff Prompt (Section 11 & 12): _"Commission is added to the customer's payable total. Example: EGP 1,000 + 2% commission = EGP 1,020. EGP 20 is recorded as the employee's commission entitlement. Commission details are visible internally only. Customer-facing receipts must not display internal employee commission details."_
  - PRD (`ERP-28` & `FR-SAL-05`): _"Do not separately label employee commission or disclose employee earnings on customer receipt; show accurate charge totals (allocate surcharge proportionally to final customer-facing prices, with deterministic rounding)."_
- **Why Confirmation Matters:** If an item has a displayed shelf/unit price of `1,000 ج.م` and a `2%` seller commission surcharge applies (`Total = 1,020 ج.م`), displaying `1 × 1,000 = 1,000` with a bottom total of `1,020` without explanation would look like an arithmetic discrepancy on the receipt, whereas proportionally baking the `2%` into customer-facing unit/line prices (`1 × 1,020 = 1,020`) keeps the receipt arithmetically exact without revealing employee commission.
- **Recommended Default (from PRD `FR-SAL-05`):** Allocate the commission surcharge proportionally across eligible customer-facing line totals (with deterministic piastre rounding so `sum(customerLineTotals) === customerPayableTotal`), while storing `baseUnitPrice`, `allocatedSurcharge`, and `commissionSnapshot` separately internally.
- **Target Phase Gate:** Must be confirmed before **Phase 06 (POS & Invoices)** and **Phase 09 (Commissions)**.

---

## 2. Critical Business Rule Clarifications (From PRD Section 3, 8, 9, 12, 17)

### OD-02 — Mandatory Customer Phone Number on Credit Sales & Maintenance Intake

- **Baseline (`ERP-26`):** Customer name is mandatory on all sales; phone number is optional on ordinary fully-paid cash sales.
- **Question:** Confirm the proposed operational rule in `ERP-26`: Should **customer phone number be mandatory** whenever (a) an invoice has an unpaid credit balance (`آجل / فلوس عند العميل`) or (b) a device is received for maintenance (`استلام جهاز للصيانة`)?
- **Recommended Default:** **Yes** — require phone number for credit sales and maintenance intake (with an Owner-only override flag if a known repeat workshop client temporarily lacks a phone).
- **Target Phase Gate:** Before **Phase 06 (Customers & POS)** and **Phase 08 (Maintenance)**.

### OD-03 — Exact Fixed Role Permission Matrix (`OWNER`, `ADMIN`, `CASHIER`, `WORKER`)

- **Baseline (`ERP-03` & Section 3):** Four fixed roles exist; `CASHIER` cannot view purchase costs/profits/commission reports; `WORKER` handles assembly/maintenance execution.
- **Questions to Confirm:**
  1. Can `ADMIN` view purchase costs and gross profit reports, or is profit visibility strictly `OWNER`-only?
  2. Can `CASHIER` grant line/invoice discounts freely, up to a configured ceiling (e.g., max % or never below wholesale price), or only `OWNER`/`ADMIN`?
  3. Can `CASHIER` process a sales return directly, or does confirming a sales return require `ADMIN`/`OWNER` PIN approval?
- **Target Phase Gate:** Before **Phase 03 (Authentication & Fixed Roles)**.

### OD-04 — Commission Eligibility on Credit Sales & Maintenance / Technician Compensation

- **Baseline (`FR-COM-01`, `FR-COM-04`):**
  1. **Credit Sales Payout Timing:** When a sale is made on credit (`آجل`), does the seller's commission become payable upon **invoice confirmation** (accrual) or proportionally upon **cash collection**?
  2. **Maintenance Invoices & Technicians:** Does seller percentage surcharge apply to maintenance invoices, or do technicians receive a separate fixed/percentage share of labor (`مصنعية الصيانة`) without surcharging the customer?
  3. **Discount & Line Eligibility:** Confirm `FR-COM-02` baseline (`B = billable subtotal after discounts`) and whether any item types (e.g., pure pass-through items) can be marked commission-exempt.
- **Target Phase Gate:** Before **Phase 08 (Maintenance)** and **Phase 09 (Commissions)**.

### OD-05 — Shop Profile, Official Receipt Header/Footer Wording & Brand Confirmation

- **Discovery Finding:** Supplied official logo establishes the brand name **`MODERN STORE` / `مودرن أستور — معدات ومستلزمات مغاسل السيارات`**.
- **Information Needed from Merchant:**
  1. Shop physical address and phone/WhatsApp number(s) to print on 80mm thermal receipts and maintenance intake slips.
  2. Receipt footer policy text in Arabic (e.g., return policy days, warranty/maintenance pickup terms such as _"المحل غير مسؤول عن الأجهزة بعد 30 يوماً من الإبلاغ بانتهاء الصيانة"_).
- **Target Phase Gate:** Configurable in **Phase 06 / Phase 12** shop settings; default placeholders used until supplied.

### OD-06 — Thermal Printer & Maintenance Tag Hardware Model

- **Baseline (PRD Section 16):** 80mm USB thermal receipt printer recommended.
- **Question:** Will the shop use the **same 80mm thermal receipt printer** to print maintenance device tags (affixed via pouch/tape/tie), or a dedicated adhesive thermal label printer (e.g., 50×30mm / 60×40mm)?
- **Target Phase Gate:** Before **Phase 06 (POS Printing)** and **Phase 08 (Maintenance Tags)**.

### OD-07 — Encrypted Backup Schedule, Retention Count & Recovery Key Custody

- **Baseline (`ERP-18`, `FR-BKP-01`):** Daily scheduled encrypted full backup + manual one-click backup + pre-upgrade backup.
- **Question:** Confirm default retention policy (e.g., keep last **30 daily backups** + **all pre-upgrade backups** on secondary drive/external USB SSD) and how the Owner wants the offline encryption passphrase/recovery key presented and printed during first-run setup.
- **Target Phase Gate:** Before **Phase 12 (Backup & Restoration)**.

---

## 3. Missing Raw Documents / Assets Recorded in Phase 00

| Item                                                              | Status in Workspace                                                        | Impact & Handling                                                                                                                                                                                      |
| ----------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Standalone `BRD` file (separate from `Equipment_ERP_PRD_V1.0.md`) | Not present as a separate file                                             | `Equipment_ERP_PRD_V1.0.md` comprehensively covers business goals, personas, PO decisions, and functional rules. Confirm no separate BRD exists.                                                       |
| Vector Logo (`.svg` / transparent `.png`)                         | High-resolution `.jpg` logo provided (`73 KB` & `61 KB`); no vector `.svg` | Current `.jpg` renders cleanly on white containers and thermal printouts. Request `.svg` or transparent `.png` if available from designer; otherwise retain official `.jpg` unchanged.                 |
| External UI Sketch / Figma / Screenshot Exports                   | None supplied in raw files                                                 | `docs/design/references/` created and ready; visual direction derived directly from official `مودرن أستور` shield palette (Industrial Navy `#0F2744`, Royal Blue `#1B4D9B`, Compressor Red `#C8232C`). |
| Verified SKU-level Seed Product Photos & Opening Inventory        | Not yet supplied (raw photos are multi-item showroom/workshop references)  | Per `ERP-19` & Section 06, `assets/seed/products/` is intentionally kept empty of unverified shop photos; real stock/prices will be entered via First-Run Setup or Excel Import.                       |
