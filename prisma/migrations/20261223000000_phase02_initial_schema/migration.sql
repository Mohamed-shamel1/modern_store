-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "FixedRole" AS ENUM ('OWNER', 'STAFF');

-- CreateEnum
CREATE TYPE "ProductType" AS ENUM ('READY_GOOD', 'ASSEMBLED_GOOD', 'SPARE_PART', 'SERVICE');

-- CreateEnum
CREATE TYPE "MeasurementUnit" AS ENUM ('PIECE', 'SET', 'METER', 'LITER', 'CARTON');

-- CreateEnum
CREATE TYPE "AttributeDataType" AS ENUM ('TEXT', 'NUMBER', 'SELECT', 'BOOLEAN');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM ('OPENING', 'PURCHASE_RECEIPT', 'PURCHASE_RETURN', 'SALE_ISSUE', 'SALES_RETURN', 'SALES_RETURN_QUARANTINE', 'ASSEMBLY_COMPONENT_ISSUE', 'ASSEMBLY_OUTPUT_RECEIPT', 'MAINTENANCE_PART_ISSUE', 'MAINTENANCE_PART_RETURN', 'STOCKTAKE_ADJUSTMENT', 'LOCATION_TRANSFER_OUT', 'LOCATION_TRANSFER_IN');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PriceTier" AS ENUM ('RETAIL', 'WHOLESALE');

-- CreateEnum
CREATE TYPE "ReturnCondition" AS ENUM ('SALEABLE', 'DAMAGED_QUARANTINE');

-- CreateEnum
CREATE TYPE "AssemblyStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MaintenanceStatus" AS ENUM ('DRAFT', 'RECEIVED', 'INSPECTING', 'IN_REPAIR', 'AWAITING_PARTS', 'COMPLETED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StocktakeStatus" AS ENUM ('OPEN', 'REVIEW', 'APPROVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TreasuryAccountType" AS ENUM ('CASH_DRAWER', 'VODAFONE_CASH', 'INSTAPAY');

-- CreateEnum
CREATE TYPE "TreasuryTxType" AS ENUM ('OPENING_BALANCE', 'SALE_PAYMENT', 'CUSTOMER_COLLECTION', 'SALES_REFUND', 'PURCHASE_PAYMENT', 'SUPPLIER_PAYMENT', 'PURCHASE_REFUND', 'EXPENSE', 'COMMISSION_PAYOUT', 'ACCOUNT_TRANSFER_OUT', 'ACCOUNT_TRANSFER_IN', 'OWNER_DEPOSIT', 'OWNER_WITHDRAWAL');

-- CreateEnum
CREATE TYPE "CashShiftStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "CommissionStatus" AS ENUM ('PENDING_COLLECTION', 'ELIGIBLE_PAYABLE', 'PARTIALLY_PAID', 'PAID', 'REVERSED');

-- CreateEnum
CREATE TYPE "InvoiceSourceType" AS ENUM ('POS_SALE', 'MAINTENANCE');

-- CreateTable
CREATE TABLE "system_runtime_meta" (
    "id" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "value" TEXT NOT NULL,
    "schema_version" VARCHAR(40) NOT NULL DEFAULT '0.2.0-phase02',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "system_runtime_meta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_settings" (
    "id" UUID NOT NULL,
    "shop_name_ar" VARCHAR(160) NOT NULL,
    "shop_subtitle_ar" VARCHAR(240),
    "shop_name_en" VARCHAR(160),
    "address_ar" VARCHAR(300),
    "phone_primary" VARCHAR(40),
    "phone_secondary" VARCHAR(40),
    "receipt_footer_ar" TEXT,
    "maintenance_terms_ar" TEXT,
    "currency" VARCHAR(10) NOT NULL DEFAULT 'EGP',
    "timezone" VARCHAR(60) NOT NULL DEFAULT 'Africa/Cairo',
    "thermal_printer_name" VARCHAR(200),
    "thermal_width_mm" INTEGER NOT NULL DEFAULT 80,
    "backup_directory" VARCHAR(500),
    "backup_retention_days" INTEGER NOT NULL DEFAULT 30,
    "daily_backup_enabled" BOOLEAN NOT NULL DEFAULT true,
    "auto_lock_minutes" INTEGER NOT NULL DEFAULT 15,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "shop_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_sequences" (
    "id" UUID NOT NULL,
    "prefix" VARCHAR(16) NOT NULL,
    "last_value" INTEGER NOT NULL DEFAULT 0,
    "padding" INTEGER NOT NULL DEFAULT 6,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "document_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "full_name" VARCHAR(160) NOT NULL,
    "job_title_ar" VARCHAR(100),
    "phone" VARCHAR(40),
    "commission_rate_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_accounts" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "username" VARCHAR(60) NOT NULL,
    "display_name_ar" VARCHAR(120) NOT NULL,
    "role" "FixedRole" NOT NULL DEFAULT 'STAFF',
    "pin_hash" VARCHAR(255) NOT NULL,
    "must_change_pin" BOOLEAN NOT NULL DEFAULT true,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "action" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(80) NOT NULL,
    "entity_id" UUID,
    "summary_ar" VARCHAR(400) NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backup_records" (
    "id" UUID NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "file_path" VARCHAR(500) NOT NULL,
    "backup_type" VARCHAR(40) NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "sha256_checksum" VARCHAR(64) NOT NULL,
    "schema_version" VARCHAR(40) NOT NULL,
    "app_version" VARCHAR(40) NOT NULL,
    "is_encrypted" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backup_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locations" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name_ar" VARCHAR(120) NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name_ar" VARCHAR(120) NOT NULL,
    "name_en" VARCHAR(120),
    "parent_id" UUID,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category_attributes" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "key" VARCHAR(60) NOT NULL,
    "label_ar" VARCHAR(120) NOT NULL,
    "data_type" "AttributeDataType" NOT NULL,
    "unit_ar" VARCHAR(40),
    "select_options" JSONB,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "category_attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "internal_code" VARCHAR(60) NOT NULL,
    "name_ar" VARCHAR(200) NOT NULL,
    "name_en" VARCHAR(200),
    "product_type" "ProductType" NOT NULL,
    "category_id" UUID NOT NULL,
    "unit" "MeasurementUnit" NOT NULL DEFAULT 'PIECE',
    "brand" VARCHAR(100),
    "model" VARCHAR(100),
    "storage_note" VARCHAR(120),
    "purchase_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "moving_avg_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "retail_price" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "wholesale_price" DECIMAL(14,2),
    "min_stock_alert" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "preferred_supplier_id" UUID,
    "is_commission_eligible" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_variants" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "internal_code" VARCHAR(60) NOT NULL,
    "label_ar" VARCHAR(120) NOT NULL,
    "retail_price" DECIMAL(14,2) NOT NULL,
    "wholesale_price" DECIMAL(14,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_attribute_values" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "attribute_id" UUID NOT NULL,
    "value_text" VARCHAR(255) NOT NULL,

    CONSTRAINT "product_attribute_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_images" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "relative_path" VARCHAR(400) NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_balances" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "on_hand_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reserved_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "damaged_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "last_movement_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "movement_type" "StockMovementType" NOT NULL,
    "qty_delta" DECIMAL(14,3) NOT NULL,
    "balance_after" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(14,2) NOT NULL,
    "total_cost" DECIMAL(14,2) NOT NULL,
    "reference_type" VARCHAR(60) NOT NULL,
    "reference_id" UUID,
    "reference_code" VARCHAR(60),
    "idempotency_key" VARCHAR(120),
    "reason_ar" VARCHAR(300),
    "actor_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stocktake_sessions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "location_id" UUID NOT NULL,
    "status" "StocktakeStatus" NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "created_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stocktake_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stocktake_items" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "expected_qty" DECIMAL(14,3) NOT NULL,
    "counted_qty" DECIMAL(14,3),
    "variance_qty" DECIMAL(14,3),
    "snapshot_last_movement_at" TIMESTAMPTZ(3),
    "reason_ar" VARCHAR(300),

    CONSTRAINT "stocktake_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "phone" VARCHAR(40),
    "address" VARCHAR(250),
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "expected_date" TIMESTAMPTZ(3),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_lines" (
    "id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "ordered_qty" DECIMAL(14,3) NOT NULL,
    "received_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "expected_cost" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoices" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "external_invoice_ref" VARCHAR(100),
    "invoice_date" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "subtotal_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "landed_cost_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paid_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "remaining_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "idempotency_key" VARCHAR(120),
    "operator_id" UUID,
    "notes" TEXT,
    "confirmed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_invoice_lines" (
    "id" UUID NOT NULL,
    "purchase_invoice_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "returned_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(14,2) NOT NULL,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "allocated_landed_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "effective_unit_cost" DECIMAL(14,2) NOT NULL,
    "line_total" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "purchase_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_returns" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "purchase_invoice_id" UUID NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'CONFIRMED',
    "total_amount" DECIMAL(14,2) NOT NULL,
    "reason_ar" VARCHAR(300) NOT NULL,
    "idempotency_key" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_return_lines" (
    "id" UUID NOT NULL,
    "purchase_return_id" UUID NOT NULL,
    "purchase_invoice_line_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(14,2) NOT NULL,
    "line_total" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "purchase_return_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "phone" VARCHAR(40),
    "address" VARCHAR(250),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoices" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "source_type" "InvoiceSourceType" NOT NULL DEFAULT 'POS_SALE',
    "customer_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "seller_employee_id" UUID,
    "operator_id" UUID,
    "status" "DocumentStatus" NOT NULL DEFAULT 'DRAFT',
    "price_tier" "PriceTier" NOT NULL DEFAULT 'RETAIL',
    "base_subtotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "commission_base" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "commission_rate_pct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "commission_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "customer_payable" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paid_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "remaining_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "idempotency_key" VARCHAR(120),
    "notes" TEXT,
    "confirmed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "sales_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoice_lines" (
    "id" UUID NOT NULL,
    "sales_invoice_id" UUID NOT NULL,
    "product_id" UUID,
    "description_ar" VARCHAR(240) NOT NULL,
    "is_service" BOOLEAN NOT NULL DEFAULT false,
    "skip_stock_deduction" BOOLEAN NOT NULL DEFAULT false,
    "qty" DECIMAL(14,3) NOT NULL,
    "returned_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "frozen_unit_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "base_unit_price" DECIMAL(14,2) NOT NULL,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "allocated_surcharge" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "customer_unit_price" DECIMAL(14,2) NOT NULL,
    "customer_line_total" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "sales_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_returns" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "sales_invoice_id" UUID NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'CONFIRMED',
    "refund_customer_amt" DECIMAL(14,2) NOT NULL,
    "reversed_base_amt" DECIMAL(14,2) NOT NULL,
    "reversed_commission" DECIMAL(14,2) NOT NULL,
    "reason_ar" VARCHAR(300) NOT NULL,
    "idempotency_key" VARCHAR(120),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_return_lines" (
    "id" UUID NOT NULL,
    "sales_return_id" UUID NOT NULL,
    "sales_invoice_line_id" UUID NOT NULL,
    "qty" DECIMAL(14,3) NOT NULL,
    "condition" "ReturnCondition" NOT NULL DEFAULT 'SALEABLE',
    "reversed_base_amt" DECIMAL(14,2) NOT NULL,
    "reversed_commission" DECIMAL(14,2) NOT NULL,
    "refund_customer_amt" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "sales_return_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_templates" (
    "id" UUID NOT NULL,
    "name_ar" VARCHAR(160) NOT NULL,
    "finished_product_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bom_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bom_template_lines" (
    "id" UUID NOT NULL,
    "bom_template_id" UUID NOT NULL,
    "component_product_id" UUID NOT NULL,
    "standard_qty" DECIMAL(14,3) NOT NULL,
    "notes" VARCHAR(200),

    CONSTRAINT "bom_template_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assembly_orders" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "bom_template_id" UUID,
    "finished_product_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "output_qty" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "labor_cost_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_output_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "AssemblyStatus" NOT NULL DEFAULT 'DRAFT',
    "operator_id" UUID,
    "idempotency_key" VARCHAR(120),
    "notes" TEXT,
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "assembly_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assembly_order_components" (
    "id" UUID NOT NULL,
    "assembly_order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "actual_qty" DECIMAL(14,3) NOT NULL,
    "frozen_unit_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "line_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,

    CONSTRAINT "assembly_order_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_orders" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "customer_id" UUID NOT NULL,
    "device_type_ar" VARCHAR(120) NOT NULL,
    "device_brand_model" VARCHAR(160),
    "device_serial" VARCHAR(100),
    "received_accessories" VARCHAR(300),
    "reported_defect_ar" TEXT NOT NULL,
    "diagnosis_notes_ar" TEXT,
    "status" "MaintenanceStatus" NOT NULL DEFAULT 'RECEIVED',
    "assigned_employee_id" UUID,
    "operator_id" UUID,
    "sales_invoice_id" UUID,
    "expected_delivery_date" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "maintenance_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_photos" (
    "id" UUID NOT NULL,
    "maintenance_order_id" UUID NOT NULL,
    "stage" VARCHAR(30) NOT NULL DEFAULT 'INTAKE',
    "relative_path" VARCHAR(400) NOT NULL,
    "caption_ar" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_part_usages" (
    "id" UUID NOT NULL,
    "maintenance_order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "used_qty" DECIMAL(14,3) NOT NULL,
    "returned_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "frozen_unit_cost" DECIMAL(14,2) NOT NULL,
    "charged_unit_price" DECIMAL(14,2) NOT NULL,
    "idempotency_key" VARCHAR(120),
    "issued_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_part_usages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "maintenance_service_lines" (
    "id" UUID NOT NULL,
    "maintenance_order_id" UUID NOT NULL,
    "description_ar" VARCHAR(240) NOT NULL,
    "labor_charge" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "maintenance_service_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_entries" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "sales_invoice_id" UUID NOT NULL,
    "rate_pct" DECIMAL(5,2) NOT NULL,
    "base_amount" DECIMAL(14,2) NOT NULL,
    "accrued_amount" DECIMAL(14,2) NOT NULL,
    "eligible_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reversed_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paid_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "CommissionStatus" NOT NULL DEFAULT 'PENDING_COLLECTION',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "commission_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_settlements" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "treasury_transaction_id" UUID,
    "notes" VARCHAR(300),
    "paid_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "treasury_accounts" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name_ar" VARCHAR(120) NOT NULL,
    "account_type" "TreasuryAccountType" NOT NULL,
    "opening_balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "current_balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "treasury_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_shifts" (
    "id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "status" "CashShiftStatus" NOT NULL DEFAULT 'OPEN',
    "opening_cash" DECIMAL(14,2) NOT NULL,
    "expected_cash" DECIMAL(14,2),
    "counted_cash" DECIMAL(14,2),
    "variance_cash" DECIMAL(14,2),
    "variance_reason" VARCHAR(300),
    "opened_by_id" UUID,
    "closed_by_id" UUID,
    "opened_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "cash_shifts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "treasury_transactions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "account_id" UUID NOT NULL,
    "cash_shift_id" UUID,
    "tx_type" "TreasuryTxType" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "customer_id" UUID,
    "supplier_id" UUID,
    "reference_type" VARCHAR(60),
    "reference_id" UUID,
    "description_ar" VARCHAR(300) NOT NULL,
    "idempotency_key" VARCHAR(120),
    "actor_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "treasury_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "category_ar" VARCHAR(120) NOT NULL,
    "description_ar" VARCHAR(300) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "expense_date" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "treasury_transaction_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "system_runtime_meta_key_key" ON "system_runtime_meta"("key");

-- CreateIndex
CREATE UNIQUE INDEX "document_sequences_prefix_key" ON "document_sequences"("prefix");

-- CreateIndex
CREATE INDEX "employees_is_active_idx" ON "employees"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "user_accounts_employee_id_key" ON "user_accounts"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_accounts_username_key" ON "user_accounts"("username");

-- CreateIndex
CREATE INDEX "user_accounts_role_is_active_idx" ON "user_accounts"("role", "is_active");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "locations_code_key" ON "locations"("code");

-- CreateIndex
CREATE UNIQUE INDEX "categories_code_key" ON "categories"("code");

-- CreateIndex
CREATE INDEX "categories_parent_id_is_archived_idx" ON "categories"("parent_id", "is_archived");

-- CreateIndex
CREATE UNIQUE INDEX "category_attributes_category_id_key_key" ON "category_attributes"("category_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "products_internal_code_key" ON "products"("internal_code");

-- CreateIndex
CREATE INDEX "products_name_ar_idx" ON "products"("name_ar");

-- CreateIndex
CREATE INDEX "products_category_id_is_active_idx" ON "products"("category_id", "is_active");

-- CreateIndex
CREATE INDEX "products_product_type_is_active_idx" ON "products"("product_type", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_internal_code_key" ON "product_variants"("internal_code");

-- CreateIndex
CREATE UNIQUE INDEX "product_attribute_values_product_id_attribute_id_key" ON "product_attribute_values"("product_id", "attribute_id");

-- CreateIndex
CREATE INDEX "product_images_product_id_idx" ON "product_images"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_balances_product_id_location_id_key" ON "stock_balances"("product_id", "location_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_movements_idempotency_key_key" ON "stock_movements"("idempotency_key");

-- CreateIndex
CREATE INDEX "stock_movements_product_id_created_at_idx" ON "stock_movements"("product_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_movements_location_id_created_at_idx" ON "stock_movements"("location_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_movements_reference_type_reference_id_idx" ON "stock_movements"("reference_type", "reference_id");

-- CreateIndex
CREATE UNIQUE INDEX "stocktake_sessions_code_key" ON "stocktake_sessions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "stocktake_items_session_id_product_id_key" ON "stocktake_items"("session_id", "product_id");

-- CreateIndex
CREATE INDEX "suppliers_name_idx" ON "suppliers"("name");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_code_key" ON "purchase_orders"("code");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_code_key" ON "purchase_invoices"("code");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_invoices_idempotency_key_key" ON "purchase_invoices"("idempotency_key");

-- CreateIndex
CREATE INDEX "purchase_invoices_supplier_id_invoice_date_idx" ON "purchase_invoices"("supplier_id", "invoice_date");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_code_key" ON "purchase_returns"("code");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_idempotency_key_key" ON "purchase_returns"("idempotency_key");

-- CreateIndex
CREATE INDEX "customers_name_idx" ON "customers"("name");

-- CreateIndex
CREATE INDEX "customers_phone_idx" ON "customers"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_code_key" ON "sales_invoices"("code");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_idempotency_key_key" ON "sales_invoices"("idempotency_key");

-- CreateIndex
CREATE INDEX "sales_invoices_customer_id_created_at_idx" ON "sales_invoices"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "sales_invoices_status_confirmed_at_idx" ON "sales_invoices"("status", "confirmed_at");

-- CreateIndex
CREATE UNIQUE INDEX "sales_returns_code_key" ON "sales_returns"("code");

-- CreateIndex
CREATE UNIQUE INDEX "sales_returns_idempotency_key_key" ON "sales_returns"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "bom_templates_finished_product_id_version_key" ON "bom_templates"("finished_product_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "assembly_orders_code_key" ON "assembly_orders"("code");

-- CreateIndex
CREATE UNIQUE INDEX "assembly_orders_idempotency_key_key" ON "assembly_orders"("idempotency_key");

-- CreateIndex
CREATE INDEX "assembly_orders_status_created_at_idx" ON "assembly_orders"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_orders_code_key" ON "maintenance_orders"("code");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_orders_sales_invoice_id_key" ON "maintenance_orders"("sales_invoice_id");

-- CreateIndex
CREATE INDEX "maintenance_orders_status_created_at_idx" ON "maintenance_orders"("status", "created_at");

-- CreateIndex
CREATE INDEX "maintenance_orders_customer_id_idx" ON "maintenance_orders"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_part_usages_idempotency_key_key" ON "maintenance_part_usages"("idempotency_key");

-- CreateIndex
CREATE INDEX "commission_entries_employee_id_status_idx" ON "commission_entries"("employee_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "commission_settlements_treasury_transaction_id_key" ON "commission_settlements"("treasury_transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "treasury_accounts_code_key" ON "treasury_accounts"("code");

-- CreateIndex
CREATE INDEX "cash_shifts_status_opened_at_idx" ON "cash_shifts"("status", "opened_at");

-- CreateIndex
CREATE UNIQUE INDEX "treasury_transactions_code_key" ON "treasury_transactions"("code");

-- CreateIndex
CREATE UNIQUE INDEX "treasury_transactions_idempotency_key_key" ON "treasury_transactions"("idempotency_key");

-- CreateIndex
CREATE INDEX "treasury_transactions_account_id_created_at_idx" ON "treasury_transactions"("account_id", "created_at");

-- CreateIndex
CREATE INDEX "treasury_transactions_customer_id_idx" ON "treasury_transactions"("customer_id");

-- CreateIndex
CREATE INDEX "treasury_transactions_supplier_id_idx" ON "treasury_transactions"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_treasury_transaction_id_key" ON "expenses"("treasury_transaction_id");

-- CreateIndex
CREATE INDEX "expenses_expense_date_idx" ON "expenses"("expense_date");

-- AddForeignKey
ALTER TABLE "user_accounts" ADD CONSTRAINT "user_accounts_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category_attributes" ADD CONSTRAINT "category_attributes_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_preferred_supplier_id_fkey" FOREIGN KEY ("preferred_supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_attribute_values" ADD CONSTRAINT "product_attribute_values_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_attribute_values" ADD CONSTRAINT "product_attribute_values_attribute_id_fkey" FOREIGN KEY ("attribute_id") REFERENCES "category_attributes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_sessions" ADD CONSTRAINT "stocktake_sessions_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_sessions" ADD CONSTRAINT "stocktake_sessions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_items" ADD CONSTRAINT "stocktake_items_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "stocktake_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktake_items" ADD CONSTRAINT "stocktake_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoices" ADD CONSTRAINT "purchase_invoices_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_lines" ADD CONSTRAINT "purchase_invoice_lines_purchase_invoice_id_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_invoice_lines" ADD CONSTRAINT "purchase_invoice_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_purchase_invoice_id_fkey" FOREIGN KEY ("purchase_invoice_id") REFERENCES "purchase_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_lines" ADD CONSTRAINT "purchase_return_lines_purchase_return_id_fkey" FOREIGN KEY ("purchase_return_id") REFERENCES "purchase_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_lines" ADD CONSTRAINT "purchase_return_lines_purchase_invoice_line_id_fkey" FOREIGN KEY ("purchase_invoice_line_id") REFERENCES "purchase_invoice_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_lines" ADD CONSTRAINT "purchase_return_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_seller_employee_id_fkey" FOREIGN KEY ("seller_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_lines" ADD CONSTRAINT "sales_invoice_lines_sales_invoice_id_fkey" FOREIGN KEY ("sales_invoice_id") REFERENCES "sales_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoice_lines" ADD CONSTRAINT "sales_invoice_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_sales_invoice_id_fkey" FOREIGN KEY ("sales_invoice_id") REFERENCES "sales_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_return_lines" ADD CONSTRAINT "sales_return_lines_sales_return_id_fkey" FOREIGN KEY ("sales_return_id") REFERENCES "sales_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_return_lines" ADD CONSTRAINT "sales_return_lines_sales_invoice_line_id_fkey" FOREIGN KEY ("sales_invoice_line_id") REFERENCES "sales_invoice_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_templates" ADD CONSTRAINT "bom_templates_finished_product_id_fkey" FOREIGN KEY ("finished_product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_template_lines" ADD CONSTRAINT "bom_template_lines_bom_template_id_fkey" FOREIGN KEY ("bom_template_id") REFERENCES "bom_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bom_template_lines" ADD CONSTRAINT "bom_template_lines_component_product_id_fkey" FOREIGN KEY ("component_product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_orders" ADD CONSTRAINT "assembly_orders_bom_template_id_fkey" FOREIGN KEY ("bom_template_id") REFERENCES "bom_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_orders" ADD CONSTRAINT "assembly_orders_finished_product_id_fkey" FOREIGN KEY ("finished_product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_orders" ADD CONSTRAINT "assembly_orders_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_orders" ADD CONSTRAINT "assembly_orders_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_order_components" ADD CONSTRAINT "assembly_order_components_assembly_order_id_fkey" FOREIGN KEY ("assembly_order_id") REFERENCES "assembly_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_order_components" ADD CONSTRAINT "assembly_order_components_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_orders" ADD CONSTRAINT "maintenance_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_orders" ADD CONSTRAINT "maintenance_orders_assigned_employee_id_fkey" FOREIGN KEY ("assigned_employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_orders" ADD CONSTRAINT "maintenance_orders_operator_id_fkey" FOREIGN KEY ("operator_id") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_orders" ADD CONSTRAINT "maintenance_orders_sales_invoice_id_fkey" FOREIGN KEY ("sales_invoice_id") REFERENCES "sales_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_photos" ADD CONSTRAINT "maintenance_photos_maintenance_order_id_fkey" FOREIGN KEY ("maintenance_order_id") REFERENCES "maintenance_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_part_usages" ADD CONSTRAINT "maintenance_part_usages_maintenance_order_id_fkey" FOREIGN KEY ("maintenance_order_id") REFERENCES "maintenance_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_part_usages" ADD CONSTRAINT "maintenance_part_usages_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_part_usages" ADD CONSTRAINT "maintenance_part_usages_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_service_lines" ADD CONSTRAINT "maintenance_service_lines_maintenance_order_id_fkey" FOREIGN KEY ("maintenance_order_id") REFERENCES "maintenance_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_entries" ADD CONSTRAINT "commission_entries_sales_invoice_id_fkey" FOREIGN KEY ("sales_invoice_id") REFERENCES "sales_invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_settlements" ADD CONSTRAINT "commission_settlements_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_settlements" ADD CONSTRAINT "commission_settlements_treasury_transaction_id_fkey" FOREIGN KEY ("treasury_transaction_id") REFERENCES "treasury_transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_opened_by_id_fkey" FOREIGN KEY ("opened_by_id") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_shifts" ADD CONSTRAINT "cash_shifts_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_transactions" ADD CONSTRAINT "treasury_transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "treasury_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_transactions" ADD CONSTRAINT "treasury_transactions_cash_shift_id_fkey" FOREIGN KEY ("cash_shift_id") REFERENCES "cash_shifts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_transactions" ADD CONSTRAINT "treasury_transactions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_transactions" ADD CONSTRAINT "treasury_transactions_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "treasury_transactions" ADD CONSTRAINT "treasury_transactions_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "user_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_treasury_transaction_id_fkey" FOREIGN KEY ("treasury_transaction_id") REFERENCES "treasury_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ============================================================================
-- Phase 02 Custom PostgreSQL Domain Integrity Constraints
-- ============================================================================

-- Prevent negative on-hand, reserved, damaged, or available stock at DB engine level (FR-INV-02)
ALTER TABLE "stock_balances"
  ADD CONSTRAINT "chk_stock_balances_on_hand_non_negative" CHECK ("on_hand_qty" >= 0),
  ADD CONSTRAINT "chk_stock_balances_reserved_non_negative" CHECK ("reserved_qty" >= 0),
  ADD CONSTRAINT "chk_stock_balances_damaged_non_negative" CHECK ("damaged_qty" >= 0),
  ADD CONSTRAINT "chk_stock_balances_available_non_negative" CHECK ("on_hand_qty" - "reserved_qty" >= 0);

-- Bound commission rates cleanly between 0% and 100%
ALTER TABLE "employees"
  ADD CONSTRAINT "chk_employees_commission_rate_bounds" CHECK ("commission_rate_pct" >= 0 AND "commission_rate_pct" <= 100);

ALTER TABLE "sales_invoices"
  ADD CONSTRAINT "chk_sales_invoices_commission_rate_bounds" CHECK ("commission_rate_pct" >= 0 AND "commission_rate_pct" <= 100),
  ADD CONSTRAINT "chk_sales_invoices_amounts_non_negative" CHECK ("customer_payable" >= 0 AND "paid_amount" >= 0 AND "remaining_amount" >= 0);

-- Prevent returning more than originally sold/received on invoice lines
ALTER TABLE "sales_invoice_lines"
  ADD CONSTRAINT "chk_sales_invoice_lines_return_bounds" CHECK ("returned_qty" >= 0 AND "returned_qty" <= "qty");

ALTER TABLE "purchase_invoice_lines"
  ADD CONSTRAINT "chk_purchase_invoice_lines_return_bounds" CHECK ("returned_qty" >= 0 AND "returned_qty" <= "qty");

-- Prevent returning more spare parts than issued in workshop maintenance
ALTER TABLE "maintenance_part_usages"
  ADD CONSTRAINT "chk_maintenance_part_usages_return_bounds" CHECK ("returned_qty" >= 0 AND "returned_qty" <= "used_qty");
