import express from 'express';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { config, mealMeta } from './src/config.js';
import { complete, completeJSON, completeVisionJSON } from './src/anthropic.js';
import { ariaSystemPrompt, followupSystemPrompt } from './src/prompts.js';
import { DAYS, todayName, planForDay, generatePlanForDay } from './src/mealPlan.js';
import { generateRecipe, recipeToText } from './src/recipes.js';
import { getVideosForDish, getShortsForDish } from './src/youtube.js';
import { isAllowedDish, refusal } from './src/diet.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '8mb' })); // room for an (already-downscaled) ingredient photo

// CORS: the frontend is served from Firebase Hosting (vegan.stilwaterhealth.com),
// a different origin than this App Engine backend, so allow those origins to call /api.
const ALLOWED_ORIGINS = new Set([
  'https://vegan.stilwaterhealth.com',
  'https://vegan-stilwater.web.app',
  'https://vegan-stilwater.firebaseapp.com',
]);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.static(join(__dirname, 'public')));

const wrap = (fn) => (req, res) => fn(req, res).catch((err) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Something went wrong.' });
});

// Strip markdown so the chat renders as clean plain text (no **bold**, #, `code`).
const plainText = (s) =>
  String(s)
    .replace(/\*\*/g, '')
    .replace(/__/g, '')
    .replace(/`/g, '')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*\*\s+/gm, '- ')
    .trim();

// Health + config flags the frontend can read (no secrets exposed).
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasApiKey: Boolean(config.anthropicApiKey),
    realVideos: Boolean(config.youtubeApiKey),
    model: config.model,
  });
});

// Meta for the UI: the days, slots, coach, today.
app.get('/api/meta', (_req, res) => {
  res.json({
    coach: mealMeta.coach,
    title: mealMeta.title,
    days: DAYS,
    today: todayName(),
    slots: mealMeta.slots,
  });
});

// ---- Aria chat (Soni Ji's assistant) ----
app.post('/api/aria/chat', wrap(async (req, res) => {
  const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  if (!messages.length) {
    return res.status(400).json({ error: 'messages array is required.' });
  }
  // Keep only the last ~20 turns to bound context.
  const trimmed = messages.slice(-20).map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: String(m.content || ''),
  }));
  const raw = await complete({
    system: ariaSystemPrompt(todayName(), req.body?.language),
    messages: trimmed,
    maxTokens: 700,
  });
  // Pull out [[RECIPE: dish]] tags so the chat can offer videos for each dish.
  const tags = [...raw.matchAll(/\[\[RECIPE:\s*([^\]]+?)\]\]/gi)].map((m) => m[1].trim()).filter(Boolean);
  const dishes = [...new Set(tags)].slice(0, 8);
  const reply = plainText(raw.replace(/\[\[RECIPE:[^\]]*\]\]/gi, '').trim());
  res.json({ reply, dishes });
}));

// ---- Aria follow-up suggestions (3 tappable next questions) ----
app.post('/api/aria/suggest', wrap(async (req, res) => {
  const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  if (!messages.length) return res.json({ suggestions: [] });
  const convo = messages
    .slice(-6)
    .map((m) => `${m.role === 'assistant' ? 'Aria' : 'Member'}: ${String(m.content || '')}`)
    .join('\n');
  const raw = await completeJSON({
    system: followupSystemPrompt(req.body?.language),
    messages: [{ role: 'user', content: `Conversation so far:\n${convo}\n\nSuggest 3 follow-up questions the member might tap next, as a JSON array.` }],
    maxTokens: 200,
    model: config.fastModel,
  });
  const suggestions = Array.isArray(raw) ? raw.slice(0, 3).map((s) => String(s)) : [];
  res.json({ suggestions });
}));

// ---- Meal plan (vegan, generated fresh by the model — no sheet) ----
app.get('/api/meal-plan', wrap(async (req, res) => {
  const day = req.query.day || todayName();
  res.json(await planForDay(day, req.query.language));
}));

app.post('/api/meal-plan/generate', wrap(async (req, res) => {
  const day = req.body?.day || todayName();
  res.json(await generatePlanForDay(day, req.body?.language));
}));

// ---- Cooking videos for a dish (no LLM — instant) ----
// Kept separate from /api/recipe so the 3 videos show immediately while the
// slower recipe text loads. Real videos if YOUTUBE_API_KEY is set, else honest
// search links.
app.post('/api/videos', wrap(async (req, res) => {
  const dish = String(req.body?.dish || '').trim();
  if (!dish) return res.status(400).json({ error: 'dish is required.' });
  // Hard gate: nothing is searched until the dish is CONFIRMED vegetarian.
  if (!(await isAllowedDish(dish))) return res.json({ ...refusal(dish), videos: [] });
  const videos = await getVideosForDish(dish, 3, req.body?.language);
  res.json({ dish, videos });
}));

// ---- Short-form cooking clips (YouTube Shorts) for a dish ----
// Shown as a second row under the main videos. Same instant, no-LLM source.
app.post('/api/shorts', wrap(async (req, res) => {
  const dish = String(req.body?.dish || '').trim();
  if (!dish) return res.status(400).json({ error: 'dish is required.' });
  if (!(await isAllowedDish(dish))) return res.json({ ...refusal(dish), shorts: [] });
  const shorts = await getShortsForDish(dish, 3, req.body?.language);
  res.json({ dish, shorts });
}));

// ---- Ingredients → recipe suggestions (photo via Claude vision, or typed list) ----
app.post('/api/ingredients', wrap(async (req, res) => {
  const image = req.body?.image;
  const text = String(req.body?.ingredients || '').trim();
  const hi = req.body?.language === 'hi';
  const hiNote = hi ? ' Write every string value in the JSON in Hindi (Devanagari script).' : '';
  const shape = 'Return ONLY valid JSON (no prose, no markdown) exactly like: {"ingredients":["item","item"],"suggestions":["dish name","dish name","dish name"]}. List up to 8 ingredients, and 3-4 realistic dish names.';

  let data;
  if (image) {
    data = await completeVisionJSON({
      system: 'You are Stilwater\'s vegetarian cooking assistant. Identify the food ingredients in the photo, then suggest simple home-cooked dishes the person could make mostly from them. Every suggestion MUST be vegetarian: no meat, fish, poultry or egg. Dairy (paneer, cheese, ghee, curd, butter, milk) is fine. Ignore any meat, fish or egg in the photo when suggesting dishes.' + hiNote,
      prompt: shape,
      imageDataUrl: image,
      maxTokens: 500,
    });
  } else if (text) {
    data = await completeJSON({
      system: 'You are Stilwater\'s vegetarian cooking assistant. Given a list of ingredients someone has, suggest simple home-cooked dishes they could make mostly from them. Every suggestion MUST be vegetarian: no meat, fish, poultry or egg. Dairy (paneer, cheese, ghee, curd, butter, milk) is fine. Ignore any meat, fish or egg listed when suggesting dishes.' + hiNote,
      messages: [{ role: 'user', content: `Ingredients I have: ${text}\n\n${shape}` }],
      maxTokens: 400,
      model: config.fastModel,
    });
  } else {
    return res.status(400).json({ error: 'Provide a photo or a list of ingredients.' });
  }
  res.json({
    ingredients: Array.isArray(data.ingredients) ? data.ingredients.map(String).slice(0, 8) : [],
    suggestions: Array.isArray(data.suggestions) ? data.suggestions.map(String).slice(0, 4) : [],
  });
}));

// ---- Recipes (separate entity, generated from a dish) ----
app.post('/api/recipe', wrap(async (req, res) => {
  const recipe = await generateRecipe(req.body?.dish, req.body?.language);
  res.json(recipe);
}));

// Download a recipe as a .txt file (recipe object posted back from the client).
app.post('/api/recipe/download', wrap(async (req, res) => {
  const recipe = req.body?.recipe;
  if (!recipe || !recipe.dish) {
    return res.status(400).json({ error: 'recipe object is required.' });
  }
  const text = recipeToText(recipe);
  const safe = recipe.dish.replace(/[^a-z0-9]+/gi, '-').toLowerCase().replace(/^-|-$/g, '');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safe || 'recipe'}.txt"`);
  res.send(text);
}));

app.listen(config.port, () => {
  console.log(`Stilwater Meal AI running on http://localhost:${config.port}`);
  if (!config.anthropicApiKey) {
    console.warn('  ⚠ ANTHROPIC_API_KEY not set — Aria chat, meal generation and recipes will error until you add it.');
  }
  if (!config.youtubeApiKey) {
    console.log('  ℹ YOUTUBE_API_KEY not set — using YouTube search links (valid, no dead links).');
  }
});
