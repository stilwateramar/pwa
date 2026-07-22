# Stilwater Meal Planner — prototype

A focused prototype built on the existing Stilwater concept, with three parts:

1. **Aria chat** — Aria acts as **Soni Ji's assistant**. Members chat with Aria, who answers on Soni Ji's behalf, grounded in her weekly diet plan.
2. **Meal generation** — driven entirely by **Soni Ji's uploaded diet sheet** (`data/soni-diet-plan.json`). You get the exact sheet plan per day, plus an "✨ Generate with Aria" button that turns the sheet's options into concrete picks.
3. **Recipes (a separate entity)** — tap any meal, or search any dish, to get a recipe with **3 cooking videos** and a **"How to make it"** popup you can also **download as a text file**.

All LLM work runs through the **Claude API**.

---

## Quick start (local)

```bash
npm install
cp .env.example .env      # then paste your ANTHROPIC_API_KEY into .env
npm start                 # http://localhost:3000
```

## Deploy on Render

This repo includes `render.yaml`, so:

1. Push to GitHub.
2. Render → **New → Blueprint** → pick the repo.
3. Set the `ANTHROPIC_API_KEY` env var (and optionally `YOUTUBE_API_KEY`).
4. Deploy. Render runs `npm install` then `npm start` and provides `PORT` automatically.

Or without the blueprint: New → **Web Service**, Build `npm install`, Start `npm start`.

---

## Environment variables

| Var | Required | Purpose |
|-----|----------|---------|
| `ANTHROPIC_API_KEY` | ✅ | Powers Aria chat, meal generation, and recipes. |
| `ANTHROPIC_MODEL` | ➖ | Defaults to `claude-sonnet-5`. Use `claude-haiku-4-5-20251001` for cheaper/faster. |
| `YOUTUBE_API_KEY` | ➖ | See the note below. |
| `PORT` | ➖ | Set by Render automatically; `3000` locally. |

---

## ⚠️ About the YouTube "links" (important, honest note)

An LLM **cannot reliably invent working YouTube video URLs** — it hallucinates `watch?v=` IDs that lead to dead or wrong videos. So this prototype does **not** let the model fabricate links. Instead:

- **Default (no `YOUTUBE_API_KEY`):** Aria proposes 3 search phrases, and the server turns each into a **guaranteed-valid YouTube search link** (`youtube.com/results?search_query=…`). No dead links, ever.
- **With `YOUTUBE_API_KEY` set:** the server calls the **YouTube Data API v3** to resolve the **real top video** for each phrase, with real titles and thumbnails. Any failed lookup falls back to a search link.

Flip on real videos anytime by adding the key — get one at Google Cloud Console (enable "YouTube Data API v3"). No code change needed.

---

## Project structure

```
stilwater-meal-ai/
├─ server.js              Express app + API routes
├─ render.yaml            Render blueprint
├─ data/
│  └─ soni-diet-plan.json Soni Ji's weekly sheet (source of truth, verbatim)
├─ src/
│  ├─ config.js           env + loads the sheet
│  ├─ anthropic.js        Claude SDK wrapper (+ JSON helper)
│  ├─ prompts.js          Aria persona + meal-gen + recipe prompts
│  ├─ mealPlan.js         deterministic sheet plan + AI expansion
│  ├─ recipes.js          recipe generation + .txt builder
│  └─ youtube.js          search links / real videos
└─ public/                index.html, styles.css, app.js (no build step)
```

## API reference

| Method | Route | Body / Query | Returns |
|--------|-------|--------------|---------|
| GET | `/api/health` | — | key/model/video flags |
| GET | `/api/meta` | — | coach, days, today, slots |
| GET | `/api/meal-plan` | `?day=Monday` | day's plan from the sheet |
| POST | `/api/meal-plan/generate` | `{ day }` | AI-picked meals for the day |
| POST | `/api/aria/chat` | `{ messages: [{role,content}] }` | `{ reply }` |
| POST | `/api/recipe` | `{ dish }` | full recipe + `videos[]` |
| POST | `/api/recipe/download` | `{ recipe }` | `.txt` attachment |

## Editing the diet plan

Everything is grounded on `data/soni-diet-plan.json`. Edit that file (per-day slots + `generalGuidance`) and both the plan view and Aria's answers update — no other changes needed.

## Notes

- Chat context is trimmed to the last ~20 turns server-side.
- Aria is a wellness assistant, not a doctor. The prompts include a gentle "not medical advice" guardrail — worth keeping given Stilwater's chronic-condition audience.
- No database yet; state is per-session. Add Postgres (your existing stack) when you wire in accounts, saved plans, and journaling.
