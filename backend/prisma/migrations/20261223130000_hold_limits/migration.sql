-- Concurrent hold limits (additive).
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "holderKey" TEXT;
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "holderIp" TEXT;
CREATE INDEX IF NOT EXISTS "Booking_status_holderKey_idx" ON "Booking"("status", "holderKey");
CREATE INDEX IF NOT EXISTS "Booking_status_holderIp_idx" ON "Booking"("status", "holderIp");
