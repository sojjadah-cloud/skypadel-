-- Payment lifecycle (additive).
ALTER TYPE "PaymentStatus" ADD VALUE IF NOT EXISTS 'REFUND_DUE';
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "paymentExpiresAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "Order_unpaid_online_idx" ON "Order"("paymentExpiresAt") WHERE "paymentMethod" = 'ONLINE' AND "status" = 'PENDING';
CREATE INDEX IF NOT EXISTS "Booking_hold_expiry_idx" ON "Booking"("holdExpiresAt") WHERE "status" IN ('HELD', 'PENDING');
