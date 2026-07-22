# Nutrition Portal Backend (Supabase)

One shared backend for all the Stilwater nutrition subdomains. Its job right now:
**force every first-time visitor to enter their name + phone**, and store it in
Supabase — one database for all links (`sonikumari`, `vegan`, and future ones).

```
Firebase frontends  ──►  this backend (App Engine: portal)  ──►  Supabase (members table)
 sonikumari / vegan       POST /api/register
```

## One-time setup

1. **Create the Supabase project** named `nutrition personal links`.
2. **Create the table:** Supabase dashboard → SQL Editor → paste + run [`schema.sql`](schema.sql).
3. **Get the keys:** Project Settings → API. Copy:
   - **Project URL** → `SUPABASE_URL`
   - **service_role** secret key (NOT the anon key) → `SUPABASE_SERVICE_ROLE_KEY`
4. Put both into [`env_secrets.yaml`](env_secrets.yaml) (gitignored).

## Deploy

```bash
gcloud app deploy app.yaml --project stilwater01
```

Runs as App Engine service **`portal`** → `https://portal-dot-stilwater01.appspot.com`
(separate from `default`, `soniji`, `veganji`).

## Endpoints

- `GET  /api/health` → `{ ok, db, sites }`
- `POST /api/register` → body `{ name, phone, site }` → inserts a row, returns `{ ok: true }`

## Adding a future link

1. Add the site key to `KNOWN_SITES` in [`server.js`](server.js).
2. Add its domains to `ALLOWED_ORIGINS` in [`server.js`](server.js).
3. In that frontend, set `window.PORTAL_SITE = '<site>'` before loading `gate.js`.
