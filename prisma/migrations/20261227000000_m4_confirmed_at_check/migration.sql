-- M4: Ensure every CONFIRMED sales invoice has a non-null confirmed_at timestamp
-- Step 1: Backfill any historical/imported CONFIRMED rows safely from created_at
UPDATE "sales_invoices"
SET "confirmed_at" = "created_at"
WHERE "status" = 'CONFIRMED'
  AND "confirmed_at" IS NULL;

-- Step 2: Enforce invariant so confirmed_at can never be NULL for CONFIRMED invoices
ALTER TABLE "sales_invoices"
  ADD CONSTRAINT "chk_sales_invoices_confirmed_at"
  CHECK ("status" <> 'CONFIRMED' OR "confirmed_at" IS NOT NULL);
