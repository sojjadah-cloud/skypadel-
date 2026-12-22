-- Identity hardening (additive, no data loss).
-- Customer.phone is no longer unique: an unverified phone must not link records across people.
DROP INDEX IF EXISTS "Customer_phone_key";
CREATE INDEX IF NOT EXISTS "Customer_phone_idx" ON "Customer"("phone");

-- Per-booking contact snapshot.
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "contactName" TEXT;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "contactPhone" TEXT;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "contactEmail" TEXT;

-- Scope for order idempotency keys.
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "idempotencyScope" TEXT;
