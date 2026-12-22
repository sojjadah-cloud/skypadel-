# Database

PostgreSQL via Prisma. Schema: `backend/prisma/schema.prisma`. Migrations: `backend/prisma/migrations/`.

## Conventions

- Money: integer **baisa** columns (`…Baisa`). There is no floating-point currency anywhere.
- Time: `timestamptz` in UTC. The club timezone is `CLUB_TIMEZONE` (default `Asia/Muscat`, no DST).
- Opening hours: minutes from midnight of the business day. `closeMinute` may exceed 1440, e.g. 16:00–02:00 is stored as `960–1560`.
- Bilingual content: `…En` / `…Ar` columns, or `{ en, ar }` JSON in settings.

## Models

| Group | Models |
| --- | --- |
| Accounts | `User` (role ADMIN / STAFF / CUSTOMER), `Session` (sha256 of the cookie token), `PasswordResetToken` |
| Customers | `Customer`: one per phone number; optionally linked to a `User` |
| Courts | `Court` (hourly rate), `CourtAvailability` (per weekday), `CourtClosure` (court or whole club), `PriceRule` (days and time window → rate, with priority) |
| Bookings | `Booking`, `BookingSlot`, `BookingStatusHistory` |
| Store | `ProductCategory`, `Product`, `ProductImage`, `ProductVariant` (SKU, size, colour, price override), `Inventory` (quantity, low-stock threshold), `Cart`, `CartItem` |
| Orders | `Order` (status, payment status and method, fulfilment, idempotency key, access token hash), `OrderItem` (name, SKU and price snapshots) |
| Payments | `Payment` (provider, providerRef unique, linked to a booking or an order) |
| Marketing | `Promotion` (code or automatic, percent or fixed, scope, min amount, window, max uses) |
| Config | `Setting` (key → JSON, validated with Zod on write), `AuditLog` |

## How double booking is prevented

Each booked hour is one `BookingSlot` row with a **unique index on `(courtId, slotStart)`**.

1. Creating a hold inserts the slot rows in the same transaction as the `HELD` booking. If another request already owns any hour, PostgreSQL rejects the insert (P2002) and the API returns **409 `SLOT_TAKEN`**. Exactly one of N concurrent requests can win. The test suite fires 8 parallel holds and expects 1 success and 7 conflicts.
2. Holds expire after `booking.holdMinutes`. A sweeper runs every 30 s, and also lazily before reads and writes. It marks stale holds `EXPIRED` and deletes their slot rows, which frees the hours.
3. Cancelling, no-show handling and rescheduling delete or re-insert slot rows inside a transaction, under `SELECT … FOR UPDATE` on the booking.

Store stock uses a conditional `UPDATE … SET quantity = quantity - n WHERE quantity >= n`, so overselling is impossible. Order creation is idempotent through `idempotencyKey`.

## Seeding

`npm run db:seed` (in `backend/`) is idempotent. It creates:

- the admin from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`;
- `Court 1` (rate 0 until the club sets it; open 16:00–02:00 daily);
- five categories;
- eight **sample** products (`isSample = true`). Set `SEED_SAMPLES=false` to skip them.

## Backups

Use `pg_dump` on a schedule, e.g. daily: `pg_dump "$DATABASE_URL" -Fc -f skypadel-$(date +%F).dump`. Uploaded images live in `UPLOAD_DIR` and must be backed up too.
