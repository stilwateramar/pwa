# Vegan (Plant-Based) Recipe Search — Developer Handoff

How the **vegan** app's recipe feature works: a user searches a dish → if it's vegan we show
a recipe + YouTube cooking videos + Shorts; if it's **non-veg**, we politely refuse. There are
**two ways** to reuse it in the mobile app.

---

## Option A (recommended, fastest): call the existing vegan backend

The vegan backend is already deployed. The mobile app makes simple HTTP calls — no LLM key,
no scraping, nothing to build.

**Base URL:** `https://veganji-dot-stilwater01.appspot.com`

> Native mobile HTTP calls are **not** subject to browser CORS, so they work as-is.
> (Only a *web* app would need its origin whitelisted on the server.)

### 1) Recipe — `POST /api/recipe`  (vegan-only)
```jsonc
// request
{ "dish": "chana masala", "language": "en" }   // language optional: en | hi | ta | te | mr | pa | gu

// response for a VEGAN dish
{
  "vegan": true,
  "dish": "Chana Masala",
  "intro": "A comforting North-Indian chickpea curry…",
  "servings": 2,
  "prepTime": "30 mins",
  "ingredients": ["1 cup chickpeas, soaked", "2 onions, chopped", "…"],
  "steps": ["Heat oil and sauté onions…", "…"],
  "tips": ["Use canned chickpeas to save time", "…"]
}

// response for a NON-VEG dish (meat, fish, egg, or dairy like paneer/ghee/cheese/curd/honey)
{
  "refused": true,
  "dish": "Butter Chicken",
  "message": "Stilwater is a fully plant-based kitchen, so we can't share that recipe. Try tofu tikka masala, chana masala, or a veggie biryani instead."
}
```
**Mobile rule:** if the response has **`refused: true`**, show the `message` (a friendly
"vegan only" notice) and **do not** show a recipe or fetch videos. Otherwise render the recipe.
Takes ~1–3s (LLM call; uses Claude Haiku 4.5).

### 2) Cooking videos — `POST /api/videos`
```jsonc
// request
{ "dish": "chana masala", "language": "en" }

// response — top 3 full recipe videos
{ "dish": "chana masala", "videos": [
  { "title": "Chana Masala Recipe | …", "url": "https://www.youtube.com/watch?v=XXXXXXXXXXX",
    "thumbnail": "https://i.ytimg.com/vi/XXXXXXXXXXX/mqdefault.jpg", "source": "youtube" }
]}
```

### 3) Shorts — `POST /api/shorts`
```jsonc
// request
{ "dish": "chana masala", "language": "en" }

// response — 3 short-form clips, each opens a single Short
{ "dish": "chana masala", "shorts": [
  { "title": "Quick chana masala", "url": "https://www.youtube.com/shorts/XXXXXXXXXXX",
    "thumbnail": "https://i.ytimg.com/vi/XXXXXXXXXXX/mqdefault.jpg", "source": "shorts" }
]}
```

**UX flow (how the web app does it):** only fetch videos/shorts for **allowed** dishes.
Order of operations when a dish is searched:
1. (Optional) instant client-side non-veg check → if blocked, show the "vegan only" notice, stop.
2. Call `/api/recipe`. If `refused: true`, show `message`, stop.
3. Otherwise call `/api/videos` + `/api/shorts` (fast, ~1–2s) and show the recipe.

`url` opens in the YouTube app/browser. `thumbnail` is ready to display. `source: "search"`
means no exact video was found and `url` is a safe YouTube search link (never a dead link).

---

## Option B: reimplement it yourself

### B1. The vegan recipe (LLM)

- **Model:** Claude **Haiku 4.5** (via Anthropic API, or OpenRouter `anthropic/claude-haiku-4.5`).
- **Call:** system prompt below + one user message `"Dish: <name>\n\nDecide if it is vegan, then
  respond as JSON."`, `max_tokens ≈ 1200`. Strip any ```` ```json ```` fences and `JSON.parse`.
- **Then:** if the parsed object has `"vegan": false`, treat it as a refusal (surface its
  `message`); otherwise it's a normal recipe.

**System prompt (verbatim):**
```
You are Stilwater's plant-based cooking assistant. Stilwater is a 100% vegan kitchen.
Everything you suggest must be 100% vegan (fully plant-based): no meat, fish, eggs, dairy,
honey, ghee, paneer, curd/yogurt, butter or any animal product.

DECIDE FIRST: Does the requested dish inherently require an animal product (meat, chicken,
mutton, fish, seafood, egg, or dairy like paneer, cheese, butter, ghee, curd/yogurt, milk,
khoya/mawa, or honey)?
- If YES (it is a non-vegan dish and making it vegan would change what it is, e.g.
  "butter chicken", "fish curry", "paneer tikka", "omelette"): REFUSE. Return
  {"vegan": false, "dish": "clean display name", "message": "one warm sentence saying
  Stilwater is fully plant-based so you can't share that recipe, then suggest 2-3 vegan
  dishes instead"}.
- If NO (the dish is vegan, or naturally plant-based, or commonly made vegan like
  "vegetable poha", "chana masala", "tofu bhurji"): write it as a fully vegan recipe.

Return ONLY valid JSON (no prose, no markdown). For a vegan dish use exactly:
{
  "vegan": true,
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

### B2. Instant client-side non-veg guard (optional but recommended)

Block obvious non-veg searches *before* calling the API — immediate feedback + saves a call.
The LLM (B1) is still the authority for subtler cases, so always trust its `vegan:false` too.
```
/\b(chicken|mutton|lamb|goat|beef|pork|bacon|ham|sausage|salami|pepperoni|keema|kheema|qeema|meat|meatball|fish|prawns?|shrimps?|crab|lobster|squid|octopus|tuna|salmon|eggs?|omelette?|anda|ande|paneer|cheese|ghee|curd|yogurt|yoghurt|dahi|khoya|mawa|malai|honey)\b/i
```
If it matches → show the "vegan only" notice and don't call the API.

### B3. The videos + Shorts (no API key — scrape YouTube search HTML)

Only run this for **allowed vegan dishes**. Fetch the YouTube **search results page** for
`"<dish> recipe"`, extract real video IDs + titles from the embedded JSON, rank them, and build
`watch?v=<id>` / `shorts/<id>` URLs. No fabricated IDs — if nothing is found, return a YouTube
**search link** instead.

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

**Fallback:** if scraping returns nothing, return `{ url: search-results-link, source: "search" }`.

> ⚠️ Scraping is unofficial — YouTube's HTML can change and heavy traffic can get rate-limited.
> For a production mobile app, prefer the **YouTube Data API v3** (`search?part=snippet&type=video&
> q=<dish>%20recipe&key=<KEY>`) — same output shape, official + reliable — and cache per dish.

---

## Things to remember (vegan app)

1. **Vegan-only:** always honour `refused: true` from `/api/recipe` — show the message, hide the
   recipe/videos. Optionally add the B2 keyword guard for instant blocking.
2. **Language:** optional `language` field — `en, hi, ta, te, mr, pa, gu`.
3. **Speed/UX:** fetch videos + shorts in parallel (fast) once a dish is allowed; recipe LLM is
   the slower call. Only fetch videos for allowed dishes.
4. **Links:** every video/short has a ready `thumbnail` and a `url` that opens YouTube;
   `source:"search"` = a safe search link, not an exact video.
5. **Production:** move video/shorts from scraping to the **YouTube Data API v3** + cache.

Reference implementation (Node.js): `src/youtube.js`, `src/recipes.js`, and the `recipePrompt`
in `src/prompts.js` of the vegan project.
