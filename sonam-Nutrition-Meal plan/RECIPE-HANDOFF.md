# Recipe + Cooking Videos/Shorts — Developer Handoff

How the "Recipes" feature works (recipe text via an LLM + real YouTube videos and
Shorts for a dish). There are **two ways** to reuse it in the mobile app.

---

## Option A (recommended, fastest): just call the existing backend

The backend is already deployed. The mobile app makes 3 simple HTTP calls. No LLM
key, no scraping, nothing to build.

**Base URL:** `https://soniji-dot-stilwater01.appspot.com`

> Native mobile HTTP calls are **not** subject to browser CORS, so they work as-is.
> (Only a *web* app would need its origin whitelisted on the server.)

### 1) Recipe text — `POST /api/recipe`
```jsonc
// request
{ "dish": "aloo paratha", "language": "en" }   // language optional: en | hi | ta | te | mr | pa | gu

// response
{
  "dish": "Aloo Paratha",
  "intro": "Aloo paratha is a beloved Indian flatbread…",
  "servings": 4,
  "prepTime": "45 mins",
  "ingredients": ["2 cups whole wheat flour", "4 potatoes, boiled & mashed", "…"],
  "steps": ["Knead a soft dough…", "…"],
  "tips": ["Rest the dough 15 min for softer parathas", "…"]
}
```
Takes ~1–3s (LLM call). Uses the fast model (Claude Haiku 4.5).

### 2) Cooking videos — `POST /api/videos`
```jsonc
// request
{ "dish": "aloo paratha", "language": "en" }

// response — top 3 full recipe videos
{ "dish": "aloo paratha", "videos": [
  { "title": "Aloo Paratha Recipe | …", "url": "https://www.youtube.com/watch?v=XXXXXXXXXXX",
    "thumbnail": "https://i.ytimg.com/vi/XXXXXXXXXXX/mqdefault.jpg", "source": "youtube" }
]}
```

### 3) Shorts — `POST /api/shorts`
```jsonc
// request
{ "dish": "aloo paratha", "language": "en" }

// response — 3 short-form clips, each opens a single Short
{ "dish": "aloo paratha", "shorts": [
  { "title": "5 layered Aloo paratha recipe", "url": "https://www.youtube.com/shorts/XXXXXXXXXXX",
    "thumbnail": "https://i.ytimg.com/vi/XXXXXXXXXXX/mqdefault.jpg", "source": "shorts" }
]}
```

**UX tip (how the web app does it):** call `/api/videos` **and** `/api/shorts` immediately
(they're fast, ~1–2s) so the clips show right away, and call `/api/recipe` in parallel —
the slower recipe text fills in when ready. `url` fields open in the YouTube app/browser.
`thumbnail` is ready to display in a list. `source: "search"` means no exact video was
found and `url` is a safe YouTube search link (never a dead/fake link).

---

## Option B: reimplement it yourself

### B1. The recipe (LLM)

- **Model:** Claude **Haiku 4.5** (fast/cheap) via the Anthropic API — or through
  OpenRouter (`anthropic/claude-haiku-4.5`). Any capable LLM works; the prompt is what matters.
- **Call:** system prompt below + one user message `"Dish: <name>\n\nWrite the recipe as JSON."`,
  `max_tokens ≈ 1200`. Then strip any ```` ```json ```` fences and `JSON.parse`.

**System prompt (verbatim):**
```
You are a helpful cooking assistant. Write a clear, home-cook recipe for the requested
dish — ANY cuisine, vegetarian or non-vegetarian — staying true to how it is traditionally
made. Never refuse or substitute ingredients based on diet; cook the dish the member asked for.

You give gentle, everyday nutrition and lifestyle guidance only. You are not a doctor and do
not diagnose, treat, or give medical advice.

Return ONLY valid JSON (no prose, no markdown) in exactly this shape:
{
  "dish": "clean display name",
  "intro": "1-2 friendly sentences about the dish",
  "servings": 2,
  "prepTime": "e.g. 20 mins",
  "ingredients": ["item with quantity", "..."],
  "steps": ["step 1", "step 2", "..."],
  "tips": ["optional short tip", "..."]
}
```
For a non-English recipe, prepend: *"Write every text value in the JSON in Hindi (Devanagari
script). Keep the JSON keys in English."* (swap language as needed).

### B2. The videos + Shorts (no API key — scrape YouTube search HTML)

The approach: fetch the YouTube **search results page** for `"<dish> recipe"`, extract real
video IDs + titles from the embedded JSON, rank them, and build `watch?v=<id>` / `shorts/<id>`
URLs. No fabricated IDs — if nothing is found, return a YouTube **search link** instead.

**Fetch:** `GET https://www.youtube.com/results?search_query=<dish>+recipe&hl=en&gl=US`
with a desktop `User-Agent` header. (For Shorts, search `"<dish> recipe shorts"`.)

**Extract full videos** — match `videoRenderer` blocks:
```
/"videoRenderer":\{"videoId":"([0-9A-Za-z_-]{11})"[\s\S]{0,1200}?"title":\{"runs":\[\{"text":"((?:\\.|[^"\\])+)"/g
```
→ `url = https://www.youtube.com/watch?v=<id>`, `thumbnail = https://i.ytimg.com/vi/<id>/mqdefault.jpg`

**Extract Shorts** — they're in `shortsLockupViewModel` blocks, not `videoRenderer`. Match the
accessibility title followed by a `/shorts/<id>` url:
```
/"accessibilityText":"((?:\\.|[^"\\])+?)"[\s\S]{0,400}?"url":"\/shorts\/([0-9A-Za-z_-]{11})"/g
```
→ `url = https://www.youtube.com/shorts/<id>`. Clean the title (drop `, N views`, `- play Short`,
and `#hashtags`).

**Rank** the candidates (fetch ~8, keep top 3): +score for titles containing `recipe` /
`how to make`; +1 per dish word matched; **videos** penalize `#shorts`/`tips`/compilations,
**Shorts** reward `#shorts`. For a chosen language, strongly prefer titles in that script.

**Fallback:** if scraping returns nothing, return `{ url: search-results-link, source: "search" }`
so the user still gets valid results.

> ⚠️ Scraping is unofficial — YouTube's HTML can change, and heavy traffic can get rate-limited.
> For a production mobile app at scale, prefer the **YouTube Data API v3** (`search?part=snippet&
> type=video&q=<dish>%20recipe&key=<KEY>`) — same output shape, official + reliable — and/or cache
> results per dish for a few hours.

Reference implementation (Node.js) is in `src/youtube.js`, `src/recipes.js`, `src/prompts.js`.

---

## What to send the mobile developer

- **This file.**
- If reimplementing (Option B), also send: `src/youtube.js`, `src/recipes.js`, and the
  `recipePrompt` function from `src/prompts.js`.
- Simplest path: **Option A** — hand them the 3 endpoints above and they're done.
