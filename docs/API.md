# API

Base URL: `/api`. JSON in and out. Money is integer **baisa**. Times are ISO-8601 UTC; dates (`YYYY-MM-DD`) are club business days in `Asia/Muscat`. A business day runs 06:00 → 06:00, so 00:00–02:00 belongs to the previous evening.

## Conventions

- **Auth**: HTTP-only session cookie `sp_session` (set by login/register).
- **CSRF**: every non-GET request must send header `X-CSRF-Token` equal to the `sp_csrf` cookie (any GET sets it). The `Origin` header must be an allowed origin. Webhooks are exempt.
- **Errors**: `{ "error": { "code": "SLOT_TAKEN", "message": "…", "details"?: … } }` with a 4xx/5xx status.
- **Pagination**: `?page=1&pageSize=25` → `{ items…, total, page, pageSize }`.
- **Rate limits**: general API limit; stricter on auth and on write endpoints (holds, bookings, orders).
- **Guest access**: bookings and orders made without an account return an `accessToken`. Pass it as `?t=` to view or cancel.

## Public

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | Liveness |
| GET | `/settings` | Public site content, contact, booking rules (public subset), store settings, courts with hours, `payments.onlineConfigured` |
| GET | `/seo/local-business` | LocalBusiness JSON-LD |
| GET | `/sitemap.xml`, `/robots.txt` | Served at the site root |

## Auth — `/auth`

| Method | Path | Body |
| --- | --- | --- |
| POST | `/register` | `name, email, password (≥10), phone?, locale?` |
| POST | `/login` | `email, password` |
| POST | `/logout` | – |
| GET | `/me` | → `{ user | null }` |
| PATCH | `/me` | `name?, phone?, locale?` |
| POST | `/change-password` | `currentPassword, newPassword` |
| POST | `/forgot-password` | `email`. Always 202. Email delivery is not wired yet (logged only). |
| POST | `/reset-password` | `token, password` |

## Bookings — `/bookings`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/calendar?from&to` | Day states: `open, full, closed, past, beyond` |
| GET | `/availability?date` | Courts → slots with `status: available, reserved, held, unavailable, past` |
| POST | `/holds` | `courtId, date, startTimes[]` (contiguous hours). Returns `booking` (status HELD) and `holdToken`. **409 `SLOT_TAKEN`** if any hour is taken. |
| POST | `/holds/:id/quote` | `holdToken, promoCode?` → price breakdown |
| DELETE | `/holds/:id` | `holdToken`. Releases the hold. |
| POST | `/` | Confirm a hold: `holdId, holdToken, name, phone, email?, players, notes?, promoCode?`. Returns `booking`, `accessToken`, and `paymentUrl` in online mode. Errors: `HOLD_EXPIRED`, `SLOT_TAKEN`. |
| GET | `/my-bookings` | Signed-in customer's bookings |
| GET | `/:reference?t=` | Booking, cancellation policy, cutoff |
| PATCH | `/:reference/cancel` | `token?, reason?`. Only before the cutoff (403 `FORBIDDEN` after it: “please call the club”). |

Status flow: `HELD → PENDING | CONFIRMED → COMPLETED | CANCELLED | NO_SHOW`. Unconfirmed holds become `EXPIRED`.

## Store

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/categories` | Active categories |
| GET | `/products` | `category, q, featured, newArrival, inStock, sort (newest, best, price-asc, price-desc, name), page, pageSize` |
| GET | `/products/:slug` | Product and `related[]` |
| GET | `/cart` | Guest cart via `sp_cart` cookie; merged into the account cart on login |
| POST | `/cart/items` | `variantId, quantity` |
| PATCH / DELETE | `/cart/items/:itemId` | `quantity` / remove |
| DELETE | `/cart` | Empty the cart |
| POST | `/orders/quote` | `fulfillmentMethod, promoCode?` |
| POST | `/orders` | `idempotencyKey (uuid), name, phone, email?, fulfillmentMethod (PICKUP, DELIVERY), addressLine?, city?, notes?, paymentMethod (PAY_AT_PICKUP, CASH_ON_DELIVERY, ONLINE), promoCode?`. Stock is decremented atomically. Retrying with the same key returns the same order. |
| GET | `/orders/my-orders` | Signed-in customer's orders |
| GET | `/orders/:orderNumber?t=` | Order detail |

## Payments — `/payments`

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/status` | Is an online provider configured? |
| POST | `/webhooks/thawani` | HMAC-verified. The session is re-fetched from Thawani before anything is marked paid. |

## Admin — `/admin` (STAFF or ADMIN; ★ = ADMIN only)

| Area | Endpoints |
| --- | --- |
| Dashboard | `GET /dashboard`: counts, paid-only revenue, occupancy (last/next 7 days), bookings per day, popular products, low stock, recent activity |
| Bookings | `GET /bookings` (`q, status, from, to, courtId, sort`), `GET /bookings/:id` (with history), `POST /bookings` (walk-in or phone booking; `override` ★), `PATCH /bookings/:id` (`status, statusNote, paymentStatus, players, notes, reschedule`) |
| Courts | `GET /courts`, `POST /courts` ★, `PATCH /courts/:id` ★, `PUT /courts/:id/hours` ★ (`days[], applyToAll`), `POST/DELETE /courts/closures` ★, `POST/PATCH/DELETE /courts/price-rules` ★ |
| Products | `GET /products`, `GET /products/:id`, `POST` ★, `PATCH /products/:id` ★ (variants and stock), `DELETE` ★ (archives the product if it has orders), `PATCH /products/inventory/:variantId` (`quantity` or `delta`; staff allowed) |
| Categories | `GET /categories`, `POST/PATCH/DELETE` ★ |
| Orders | `GET /orders` (`q, status, paymentStatus`), `GET /orders/:id` (with customer history), `PATCH /orders/:id/status` (cancelling restocks) |
| Offers ★ | `GET/POST /promotions`, `PATCH/DELETE /promotions/:id` |
| Settings | `GET /settings` (includes integration status), `PUT /settings/:key` ★ for `site, contact, booking, store, general` |
| Customers | `GET /customers` |
| Users ★ | `GET/POST /users`, `PATCH /users/:id` (`role, isActive`; you cannot lock yourself out) |
| Audit ★ | `GET /audit-logs` |
| Uploads ★ | `POST /uploads` (multipart `file`; JPEG, PNG, WebP or AVIF checked by content, max `MAX_UPLOAD_MB`; SVG rejected) |
