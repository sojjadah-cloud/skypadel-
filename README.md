# SKY PADEL — Sohar

Website, court booking, store and club admin for **SKY PADEL**, a padel club in Sohar, Oman.

- **Public site** (English + Arabic/RTL): home, court booking, store, cart & checkout, account, about, contact, legal pages.
- **Booking engine**: hourly slots (default 16:00 → 02:00, crossing midnight), temporary holds with expiry, server-side double-booking protection, booking references, cancellation cutoff, admin override.
- **Store**: categories, variants (size/colour), live stock, persistent cart, pickup or delivery, cash/pay-at-pickup, orders with tracking links.
- **Admin** (`/admin`): dashboard, bookings, courts & hours, price rules, closures, orders, products & stock, offers, customers, website content, settings, team & roles, audit log.

Prices are stored as integer **baisa** (1 OMR = 1000 baisa) and shown as `12.500 OMR`.

## Stack

| Part | Tech |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Motion, GSAP, React Router, TanStack Query, React Hook Form + Zod, i18next, Lucide |
| Backend | Node 20+, TypeScript, Express 5, Prisma, PostgreSQL, Zod, argon2id |
| Tests | Vitest + Supertest against a real PostgreSQL test database |

## Run it locally

Requirements: Node.js 20 or newer. Docker is **not** required: an embedded PostgreSQL is included for development.

```bash
npm install
cp backend/.env.example backend/.env       # then edit SEED_ADMIN_PASSWORD

# 1. start PostgreSQL (keeps running; leave this terminal open)
LOCAL_PG_EXTRA_DB=skypadel_test npm run db:local

# 2. in another terminal: create tables and seed data
cd backend && npx prisma migrate deploy && npm run db:seed && cd ..

# 3. run API (http://localhost:4000) and website (http://localhost:5173)
npm run dev
```

Sign in at `http://localhost:5173/login` with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `backend/.env`, then open `/admin`.

Already have PostgreSQL? Skip step 1 and point `DATABASE_URL` at it.

### Useful commands

| Command | What it does |
| --- | --- |
| `npm run dev` | API + website with hot reload |
| `npm test` | Backend test suite (uses the `skypadel_test` database only) |
| `npm run typecheck` | Type-check backend and frontend |
| `npm run build` | Production build of both |
| `node frontend/scripts/make-samples.mjs` | Regenerate the sample product illustrations |

## Before going live: what the club must provide

The site deliberately **does not invent** business details. These are left as clearly marked placeholders that the admin dashboard's *Setup checklist* tracks:

1. **Court hourly price**: seeded as `0.000`. Until it is set, the site says “price confirmed by the club”. Set it in *Admin → Courts & hours*.
2. **Real products**: the store ships with 8 **sample** items (badged “Sample”, simple illustrations, sample prices). Replace or archive them in *Admin → Products*.
3. **Cancellation policy and legal text**: the defaults (12-hour cutoff, placeholder terms/privacy) are marked provisional. Review them in *Admin → Settings* and *Admin → Website content*.
4. **Online payment**: switched off until Thawani keys are added on the server (see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)). Until then bookings use *club confirms, pay at the club* and orders use *pay at pickup* / *cash on delivery*.
5. **Address and map link**, plus **photos** for the hero, experience sections and banners (*Admin → Website content*).
6. **Change the seeded admin password** (*Account → Profile*).

Known facts already configured: phone **+968 9388 3553**, Instagram **@sky.padel**, SCCORA booking link field.

## Project layout

```
backend/   Express API, Prisma schema & migrations, seed, tests
frontend/  React site + admin (src/features/*, src/locales/{en,ar}.ts)
docs/      API.md, DATABASE.md, DEPLOYMENT.md
logo.png   Original brand logo (used unmodified)
```

## Brand

Colours are sampled from `logo.png`: ink `#021A2B`, navy `#00345A`, teal `#14707F`, mist `#D2E1EC`. The accent sky blue `#4FC3D1` is derived from them, not sampled. Typefaces: Barlow Condensed (display), Manrope (text), Cairo (Arabic).

## More

- [docs/API.md](docs/API.md): every endpoint
- [docs/DATABASE.md](docs/DATABASE.md): data model and how double booking is prevented
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): production setup, environment variables, payments
