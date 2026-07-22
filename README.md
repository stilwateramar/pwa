# Stilwater Nutrition PWA Ecosystem

Four member-facing nutrition PWAs, each with its own AI backend, plus one shared
Portal backend and one shared Supabase database. See
[STILWATER-ECOSYSTEM-KT.md](STILWATER-ECOSYSTEM-KT.md) for the full architecture.

## Branch layout

Each app lives on its own branch, holding that folder exactly as it sits on the
deploying machine.

| Branch | Folder | What it is |
|---|---|---|
| `main` | — | This README + the ecosystem KT document |
| `portal` | `subdomainpersonalportalnutriondatabase/` | Shared Portal backend — the only service that touches the database |
| `soni` | `prototype-for-nutrition-meal plan/` | Soni Ji — PWA + `soniji` AI backend |
| `sonam` | `sonam-Nutrition-Meal plan/` | Sonam Jaiswal — PWA + `sonamji` AI backend |
| `sharan` | `sharan-Nutrition-Meal plan/` | SHARAN — PWA + `sharanji` AI backend |
| `vegan` | `vegan-Nutrition-Meal plan/` | Stilwater Vegan — PWA + `veganji` AI backend |

```bash
git clone https://github.com/stilwateramar/pwa.git
cd pwa
git checkout sonam    # or portal / soni / sharan / vegan
```

## Secrets are not in this repository

Every backend reads its credentials from a gitignored `env_secrets.yaml`, merged
into `app.yaml` at deploy time via App Engine `includes:`. That file holds the
Supabase service-role key, the OpenAI and OpenRouter keys, and the per-site
dashboard logins. **It exists only on the deploying machine — back it up
somewhere safe, because it is not recoverable from here.**

Each folder ships an `.env.example` showing the variable names.

## Deploy

Authenticate first (`gcloud auth login`, `firebase login --reauth`), then from
inside the relevant folder:

```bash
gcloud app deploy app.yaml --project stilwater01 --quiet   # backend
firebase deploy --only hosting --project stilwater01       # frontend
```

When a change spans services, deploy **Portal first**, then the tenant backend,
then the tenant frontend. After a frontend change, bump `CACHE` in `public/sw.js`
so installed PWAs auto-update.
