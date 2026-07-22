import 'dotenv/config';

// Provider selection: if an OpenRouter key is present we route Claude calls
// through OpenRouter's Anthropic-compatible endpoint; otherwise we talk to the
// Anthropic API directly. Same SDK either way — only the baseURL/model differ.
const openrouterKey = process.env.OPENROUTER_API_KEY || '';
const useOpenRouter = Boolean(openrouterKey);

// Best Claude model per provider (override with ANTHROPIC_MODEL) — used for Aria.
const DEFAULT_MODEL = useOpenRouter ? 'anthropic/claude-opus-4.8' : 'claude-sonnet-5';
// A fast, cheap model for latency-sensitive generation (recipes, meal picks).
const DEFAULT_FAST_MODEL = useOpenRouter ? 'anthropic/claude-haiku-4.5' : 'claude-haiku-4-5-20251001';

// OpenRouter needs the "anthropic/" vendor prefix; accept a bare name too.
function resolveModel(name, fallback) {
  const m = name || fallback;
  if (useOpenRouter && !m.includes('/')) return `anthropic/${m}`;
  return m;
}

export const config = {
  provider: useOpenRouter ? 'openrouter' : 'anthropic',
  anthropicApiKey: openrouterKey || process.env.ANTHROPIC_API_KEY || '',
  baseURL: useOpenRouter ? 'https://openrouter.ai/api' : undefined,
  model: resolveModel(process.env.ANTHROPIC_MODEL, DEFAULT_MODEL),
  fastModel: resolveModel(process.env.ANTHROPIC_FAST_MODEL, DEFAULT_FAST_MODEL),
  youtubeApiKey: process.env.YOUTUBE_API_KEY || '',
  port: process.env.PORT || 3000,
};

// Vegan version: there is NO diet sheet. The daily structure (coach, title,
// slots, days) lives here in code, and the actual meals are generated fresh by
// the model via prompting — see src/mealPlan.js + src/prompts.js.
export const mealMeta = {
  coach: 'Stilwater',
  title: 'Plant-Based Plan',
  slots: [
    { key: 'breakfast', label: 'Breakfast', time: '8-10 AM' },
    { key: 'snack1', label: 'Snack', time: '11 AM' },
    { key: 'lunch', label: 'Lunch', time: '12-2 pm' },
    { key: 'snack2', label: 'Snack', time: '4-5:30 PM' },
    { key: 'dinner', label: 'Dinner', time: '6-7:30 PM' },
    { key: 'beforeBed', label: 'Before Bed', time: '30 mins before bed' },
  ],
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
};

export function assertApiKey() {
  if (!config.anthropicApiKey) {
    const err = new Error('No LLM API key set. Add OPENROUTER_API_KEY (or ANTHROPIC_API_KEY) to your environment (see .env.example).');
    err.status = 500;
    throw err;
  }
}
