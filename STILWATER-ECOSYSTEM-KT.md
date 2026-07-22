# Stilwater Nutrition Portals — Ecosystem KT

Knowledge-transfer reference for the whole system. Everything below is verified live as of **2026-07-22**. All resources live in the Google Cloud / Firebase project **`stilwater01`**.

---

## 1. The whole ecosystem in one table

Four member-facing PWAs, each with its own AI backend, plus **one shared Portal backend** and **one shared Supabase database**. This table is the map — every other section drills into a column.

| Tenant | Member URL (custom domain) | Firebase Hosting site | AI backend (App Engine) | `PORTAL_SITE` key | Diet policy | Local folder |
|---|---|---|---|---|---|---|
| **Soni Ji** | sonikumari.stilwaterhealth.com | `sonipwa` | `soniji` | `sonikumari` | Any diet (sheet-grounded plan) | `prototype-for-nutrition-meal plan` |
| **Stilwater Vegan** | vegan.stilwaterhealth.com | `vegan-stilwater` | `veganji` | `vegan` | Vegetarian search* | `vegan-Nutrition-Meal plan` |
| **SHARAN** | sharan.stilwaterhealth.com | `sharan-stilwater` | `sharanji` | `sharan` | Vegetarian search* | `sharan-Nutrition-Meal plan` |
| **Sonam Jaiswal** | sonam.stilwaterhealth.com | `sonam-pwa` | `sonamji` | `sonam` | Any diet (sheet-grounded plan) | `sonam-Nutrition-Meal plan` |
| **Portal (shared)** | — (no member UI) | — | `portal` | serves all 4 | — | `subdomainpersonalportalnutriondatabase` |

\* **Vegetarian search** = the recipe/video search refuses meat, fish, poultry and egg (dairy allowed). Meal plan and Aria chat stay fully plant-based. Soni & Sonam have **no** diet gate — they cook anything.

> **The main Stilwater site is App Engine service `default` — never touch it.** It is unrelated to these portals.

---

## 2. How it connects — the core rule

```
Member's browser (any of the 4 PWAs)
        │
        ├─────────────► its OWN AI backend        → OpenRouter (Claude) + YouTube
        │                (meal plan, chat, recipe, video)   — NO database
        │
        └─────────────► the SHARED Portal backend → Supabase (members + events)
                         (gate, analytics, voice)   → OpenAI (voice transcribe)
```

**One rule to remember: only the Portal touches the database.** No frontend and no AI backend holds a database credential. Every app sends its identity + analytics writes to the Portal, which is the single holder of the Supabase service-role key. The `site` column separates the four tenants inside the same two tables.

---

## 3. Which app calls which backend

| App | Calls its own AI backend for… | Calls the Portal for… | Reaches the database… |
|---|---|---|---|
| Soni Ji | meal plan · Aria chat · recipe · videos/shorts · ingredients | register (gate) · events · voice transcribe | only via Portal |
| Stilwater Vegan | same | same | only via Portal |
| SHARAN | same | same | only via Portal |
| Sonam Jaiswal | same | same | only via Portal |

Each frontend hard-codes two absolute URLs: its own backend (in `public/app.js`) and the Portal (`PORTAL_API` in `app.js` + `gate.js`). Both backends are cross-origin, so every tenant domain is listed in each backend's CORS allowlist (`ALLOWED_ORIGINS`).

---

## 4. Backends & URLs

| Service | URL | Role | Holds DB key? |
|---|---|---|---|
| `portal` | portal-dot-stilwater01.appspot.com | Gate, events, dashboard, voice — **the only DB writer** | **Yes** |
| `soniji` | soniji-dot-stilwater01.appspot.com | Soni AI features | No |
| `veganji` | veganji-dot-stilwater01.appspot.com | Vegan AI features | No |
| `sharanji` | sharanji-dot-stilwater01.appspot.com | SHARAN AI features | No |
| `sonamji` | sonamji-dot-stilwater01.appspot.com | Sonam AI features | No |

Health check any service: `curl https://<service>-dot-stilwater01.appspot.com/api/health`

---

## 5. Database (Supabase)

Project **"nutrition personal links"** — ref `qdsqtddffterdzimywct`, schema `public`. Both tables are **RLS-locked**: reachable only with the service-role key (held by the Portal). Multi-tenancy is the `site` column alone — no per-tenant tables.

### `members` — one row per first-time visitor

| Column | Type | Notes |
|---|---|---|
| `id` | uuid (PK) | auto |
| `name` | text | from the gate |
| `phone` | text | from the gate |
| `site` | text | `sonikumari` / `vegan` / `sharan` / `sonam` |
| `created_at` | timestamptz | auto |

### `events` — every meaningful action (analytics)

| Column | Type | Notes |
|---|---|---|
| `id` | bigint (PK) | auto identity |
| `member_id` | uuid | → `members.id` (nullable) |
| `name`, `phone` | text | denormalised (dashboard needs no join) |
| `site` | text | tenant separator |
| `type` | text | `open_module` · `meal_plan` · `question` · `recipe` · `ingredients` · `register` |
| `detail` | jsonb | flexible: `{ module }` / `{ day }` / `{ dish }` … |
| `created_at` | timestamptz | auto |

DDL lives in `subdomainpersonalportalnutriondatabase/schema.sql`.

---

## 6. Portal API endpoints

Base: `https://portal-dot-stilwater01.appspot.com`

| Method & path | Body → response | Touches DB |
|---|---|---|
| `POST /api/register` | `{name, phone, site}` → `{ok, memberId}` | insert `members` |
| `POST /api/event` | `{memberId, name, phone, site, type, detail}` | insert `events` |
| `POST /api/admin/login` | `{site, username, password}` → `{token}` | — |
| `POST /api/admin/data` | `{token}` → `{members, events}` for that site | read both |
| `POST /api/transcribe` | raw WAV body (`?language=`) → `{text}` | — |
| `GET /api/health` | `{ok, db, stt, sites[]}` | — |

## 7. AI backend endpoints (identical across all four tenants)

Base: `https://<tenant>ji-dot-stilwater01.appspot.com`

| Method & path | Purpose |
|---|---|
| `GET /api/meta` | days, slots, coach, today |
| `GET /api/meal-plan` · `POST /api/meal-plan/generate` | daily plan |
| `POST /api/aria/chat` · `/api/aria/suggest` | nutrition Q&A + follow-ups |
| `POST /api/recipe` | recipe text (diet-gated on vegan/sharan) |
| `POST /api/videos` · `/api/shorts` | YouTube results (scraped, no key) |
| `POST /api/ingredients` | photo/text → dish suggestions |
| `GET /api/health` | `{ok, hasApiKey, model}` |

---

## 8. Owner dashboards

Each tenant has an owner dashboard at **`<domain>/dashboard.html`** (chart icon, top-right of the app). Password-protected per link; shows that link's members + activity, grouped by module, with a date filter.

| Tenant | Dashboard URL | Username | Password |
|---|---|---|---|
| Soni Ji | sonikumari.stilwaterhealth.com/dashboard.html | `soni` | _see `env_secrets.yaml`_ |
| Stilwater Vegan | vegan.stilwaterhealth.com/dashboard.html | `vegan` | _see `env_secrets.yaml`_ |
| SHARAN | sharan.stilwaterhealth.com/dashboard.html | `sharan` | _see `env_secrets.yaml`_ |
| Sonam Jaiswal | sonam.stilwaterhealth.com/dashboard.html | `sonam` | _see `env_secrets.yaml`_ |

> Passwords are **not** kept in this file — this repository is public. They live
> in the Portal's gitignored `env_secrets.yaml` (`<KEY>_ADMIN_USER` / `_ADMIN_PASS`).

To change any login: edit the Portal's `env_secrets.yaml` (`<KEY>_ADMIN_USER` / `<KEY>_ADMIN_PASS`), then redeploy the Portal.

---

## 9. Tech stack

| Layer | Technology |
|---|---|
| Frontends | Vanilla HTML/CSS/JS PWAs (`public/`), no build step |
| Backends | Node 22 / Express (ES modules) — `server.js` + `src/` |
| LLM (chat/plan/recipe) | Claude via **OpenRouter** — `anthropic/claude-opus-4.8` (main) + `anthropic/claude-haiku-4.5` (fast) |
| Voice transcription | **OpenAI `gpt-4o-transcribe`** on the Portal (auto-detects ~90 languages) |
| Video / Shorts | YouTube search-page **scraping** (no API key) — `src/youtube.js` |
| Database | Supabase (`members` + `events`, RLS-locked, Portal-only) |
| Hosting (frontend) | Firebase Hosting |
| Hosting (backend) | Google App Engine (Node 22 standard) |

---

## 10. Per-tenant branding

| Tenant | Wordmark | Fonts | Primary | Background | Accent |
|---|---|---|---|---|---|
| Soni Ji | "Nourish" (text) | Fraunces + Outfit | moss `#2f4842` | cream `#f4f1ea` | clay `#c08457` |
| Stilwater Vegan | Stilwater logo (image) | Fraunces + Outfit | green `#16352c` | ivory `#f3eee1` | gold `#bc8a30` |
| SHARAN | SHARAN logo (image) | Playfair + Source Sans | blue `#0084c9` | pale `#f2f8fb` | gold band `#fbd97f` |
| Sonam Jaiswal | "Sonam Jaiswal" (text) | Poppins + Manrope | mocha `#9c6f52` | ivory `#faf7f1` | sage `#7e8c6a` |

The stylesheets use the **same token names** (`--moss` / `--clay` / `--sage` = primary / accent / muted) in every app, so re-skinning a tenant is a matter of editing one `:root` block in `public/styles.css`.

---

## 11. Deploy

Auth first (tokens expire often): `gcloud auth login` and `firebase login --reauth`.

| What | Command (run inside the folder) |
|---|---|
| Any backend | `gcloud app deploy app.yaml --project stilwater01 --quiet` |
| Any frontend | `firebase deploy --only hosting --project stilwater01` |

**Order matters** when changes span services: deploy the **Portal first** (so it recognises the site / new secrets), then the tenant backend, then the tenant frontend. After a frontend change, **bump `CACHE` in `public/sw.js`** so installed PWAs auto-update (no reinstall needed).

### Secrets (gitignored `env_secrets.yaml` per folder, merged via App Engine `includes:`)

| Backend | Keys it holds |
|---|---|
| Portal | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_TOKEN_SECRET`, per-site `*_ADMIN_USER/PASS`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY` |
| Each AI backend | `OPENROUTER_API_KEY` (+ optional `YOUTUBE_API_KEY`) |

---

## 12. PWA auto-update (all four apps)

Installed apps update themselves — **users never remove and re-add the home-screen icon**, and once a member enters name + phone they are never asked again (saved in localStorage **and** a 1-year cookie). The mechanism:

1. Firebase serves `sw.js` + shell files with `Cache-Control: no-cache`.
2. The service worker is **network-first** (`cache:'reload'`) with `skipWaiting()` + `clients.claim()`.
3. `index.html` calls `reg.update()` on load / hourly / on refocus, and reloads once on `controllerchange`.

**The one manual step each release: bump `CACHE` in `public/sw.js`** so the worker file changes and the chain fires.

---

## 13. Adding a fifth tenant

No database changes — the `site` column absorbs it.

1. Create a Firebase Hosting site + an App Engine service (clone a tenant folder); set the site in `firebase.json` and the service name in `app.yaml`.
2. In the new frontend: set `window.PORTAL_SITE = '<key>'` before `gate.js`, and point `app.js` at the new backend URL.
3. In the Portal: add the key to `KNOWN_SITES`, add its three domains to `ALLOWED_ORIGINS`, add an admin login (`<KEY>_ADMIN_USER/PASS` in the Portal's secrets).
4. Deploy **Portal → new backend → new frontend**. Same `members`/`events` tables absorb it via the `site` column.

---

## 14. Gotchas worth flagging in KT

- **Portal is the single point of DB access.** If it's down, gates and analytics fail across all four apps — but the AI features (own backends) keep working.
- **Fail-closed diet gate** (vegan & sharan): if the classifier errors, the dish is refused. Correct behaviour, but means a mis-set API key makes *every* recipe refuse.
- **Soni & Sonam meal plans are sheet-grounded** (`data/*-diet-plan.json`). Sonam currently ships a copy of Soni's sheet as a placeholder — swap in Sonam's real weekly plan when available.
- **Favicons cache hard** in browsers, outside the service worker. The app updates instantly; a browser *tab* icon may lag until a hard refresh.
- **`env_secrets.yaml` is gitignored** and lives only on the deploying machine. Back it up somewhere safe — it holds every key and every dashboard password.
- The vegan/sharan/sonam folders and the Portal are **not git repos yet** (local only). Only the Soni app is on GitHub.
