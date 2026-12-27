-- L3: Add unique idempotency_key to stocktake_sessions so retried batch approvals replay safely
ALTER TABLE "stocktake_sessions"
  ADD COLUMN "idempotency_key" VARCHAR(120);

CREATE UNIQUE INDEX "stocktake_sessions_idempotency_key_key"
  ON "stocktake_sessions"("idempotency_key");
