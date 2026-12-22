# Deployment

The production setup is one Node process for the API, static files for the website, and a reverse proxy in front that serves both on one domain over HTTPS. Keeping a single origin makes cookies, CSRF and CSP simple.

```
https://skypadel.om ─► reverse proxy (nginx / Caddy)
                        ├─ /api, /uploads, /sitemap.xml, /robots.txt ─► Node API :4000
                        └─ everything else ─► frontend/dist (SPA: fall back to index.html)
```

## 1. Build

```bash
npm ci
npm run build                 # backend → backend/dist, frontend → frontend/dist
cd backend && npx prisma migrate deploy && npm run db:seed
```

Run the API with `node backend/dist/server.js` (env from `backend/.env` or your process manager), under systemd, PM2 or a container.

## 2. Environment (`backend/.env`)

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `4000` |
| `DATABASE_URL` | Managed PostgreSQL URL (with `sslmode=require` if the provider needs it) |
| `APP_ORIGIN` | `https://your-domain` (comma-separate several). Used for CORS and the CSRF origin check. |
| `PUBLIC_SITE_URL` | `https://your-domain`. Used for sitemap, canonical URLs and payment return URLs. |
| `COOKIE_SECURE` | `true` |
| `TRUST_PROXY` | `1` behind one proxy, so client IPs are correct for rate limiting |
| `SESSION_TTL_DAYS` | `14` |
| `CLUB_TIMEZONE` | `Asia/Muscat` |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Used only by the seed. Use a strong password, then change it after first login. |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB` | Persistent disk path and size limit |
| `THAWANI_*` | See below. Leave empty to keep online payment off. |

Never commit `.env`. It is in `.gitignore`.

Production safety checks: with `NODE_ENV=production` the API refuses to start if `TRUST_PROXY` is not set or `PUBLIC_SITE_URL` still points at localhost. Session cookies are `Secure` in production unless `COOKIE_SECURE=false` is set explicitly.

Email: no provider is connected yet. Password-reset messages are only printed to the log in local development; in production they are dropped (the body, which contains the reset link, is never logged). Connect a provider in `backend/src/common/mailer.ts` before relying on password reset.

## 3. nginx example

```nginx
server {
  server_name skypadel.om;
  root /srv/skypadel/frontend/dist;

  location ~ ^/(api|uploads)/ { proxy_pass http://127.0.0.1:4000; proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 6m; }
  location = /sitemap.xml { proxy_pass http://127.0.0.1:4000; }
  location = /robots.txt  { proxy_pass http://127.0.0.1:4000; }

  location /assets/ { expires 1y; add_header Cache-Control "public, immutable"; }
  location / { try_files $uri /index.html; }
  # TLS: certbot --nginx -d skypadel.om
}
```

## 4. Online payment (Thawani)

Online payment is **off** until all keys are present. The admin *Settings → Integrations* panel shows the status, and the server refuses to enable online mode without them.

1. Get UAT keys from Thawani and set `THAWANI_BASE_URL=https://uatcheckout.thawani.om`, `THAWANI_SECRET_KEY`, `THAWANI_PUBLISHABLE_KEY`, `THAWANI_WEBHOOK_SECRET`.
2. Register the webhook URL `https://your-domain/api/payments/webhooks/thawani`.
3. Restart the API. In *Admin → Settings*, choose *Pay online when booking* and/or enable *Online payment* for the store.
4. Test end to end in UAT, then switch to production keys and `THAWANI_BASE_URL=https://checkout.thawani.om`.

Payments are only marked **PAID** after the webhook signature is verified **and** the checkout session is re-fetched from Thawani. A forged webhook cannot mark anything paid.

## 5. Email

No email provider is connected yet. Password-reset links and notifications are logged on the server only, and *Settings → Integrations* shows “Not configured”. To add one, implement `backend/src/common/mailer.ts` with your provider (e.g. SMTP or an API) and set `configured: true`.

## 6. Checklist

- [ ] HTTPS on, `COOKIE_SECURE=true`, `TRUST_PROXY` set
- [ ] `APP_ORIGIN` / `PUBLIC_SITE_URL` match the real domain
- [ ] Database backups scheduled and `UPLOAD_DIR` on persistent, backed-up storage
- [ ] Seeded admin password changed and staff accounts created in *Team & roles*
- [ ] Court price, real products, policy, legal text, address and photos filled in (dashboard checklist is clear)
- [ ] Submit `https://your-domain/sitemap.xml` to Google Search Console
