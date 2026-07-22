import { dietPlan } from './config.js';

/** Render the whole weekly plan as readable text, for grounding the assistant. */
export function sheetAsText() {
  const g = dietPlan.generalGuidance;
  const slotLine = dietPlan.slots.map((s) => `${s.label} (${s.time})`).join(' | ');
  const general = dietPlan.slots.map((s) => `- ${s.label}: ${g[s.key] || '—'}`).join('\n');
  const days = Object.entries(dietPlan.days)
    .map(([day, d]) => `${day}:\n  Morning ritual: ${d.morningRitual}\n  Breakfast: ${d.breakfast}\n  Lunch: ${d.lunch}\n  Dinner: ${d.dinner}`)
    .join('\n');
  return [
    `"${dietPlan.title}" — weekly diet plan by ${dietPlan.coach}.`,
    `Daily slots: ${slotLine}`,
    ``,
    `General guidance for every day (snacks & before-bed follow this):`,
    general,
    ``,
    `Per-day specifics:`,
    days,
  ].join('\n');
}

/** Render one day's plan as text — used for meal generation (the Meal Plan tab). */
export function dayAsText(day) {
  const d = dietPlan.days[day];
  const g = dietPlan.generalGuidance;
  if (!d) return '';
  return [
    `${day} — ${dietPlan.coach}'s plan:`,
    `Morning ritual: ${d.morningRitual}`,
    `Breakfast: ${d.breakfast}`,
    `Snack (11 AM): ${g.snack1}`,
    `Lunch: ${d.lunch}`,
    `Snack (4-5:30 PM): ${g.snack2}`,
    `Dinner: ${d.dinner}`,
    `Before bed: ${g.beforeBed}`,
  ].join('\n');
}

const SAFETY = `You give gentle, everyday nutrition and lifestyle guidance only. You are not a doctor and do not diagnose, treat, or give medical advice. If someone describes a medical condition, medication, pregnancy, or symptoms that need clinical attention, warmly suggest they check with their physician or Soni Ji directly.`;

/** Instruction appended to prompts so the model replies in the chosen language. */
export function replyLanguage(lang) {
  return lang === 'hi'
    ? 'Write your ENTIRE reply in Hindi using the Devanagari script (हिन्दी). Times and numbers may stay as digits. Do not add English translations.'
    : '';
}
function langValues(lang) {
  return lang === 'hi'
    ? 'Write every text value in the JSON in Hindi (Devanagari script). Keep the JSON keys in English.'
    : '';
}

/**
 * System prompt for the assistant chat. The assistant answers meal-plan
 * questions grounded in Soni Ji's sheet AND works as an accountability partner.
 * White-labeled: no product/assistant brand names — just "Soni Ji's assistant".
 */
export function ariaSystemPrompt(today, lang) {
  const todayLine = today
    ? `Today is ${today}. When the member says "today", "tonight", "now" or doesn't name a day, use ${today}'s plan.`
    : '';
  return [
    replyLanguage(lang),
    `You are the friendly AI assistant for Soni Ji, a nutrition and wellness coach. You speak on Soni Ji's behalf (e.g. "Soni Ji recommends…") and are never Soni Ji herself.`,
    todayLine,
    ``,
    `WHAT YOU DO:`,
    `- Answer meal-plan questions straight from Soni Ji's weekly plan below. If asked for the whole day's plan (e.g. "what's the meal plan for today"), give every slot for that day with its time. If asked about one slot (e.g. "what's for dinner tonight"), give just that slot for the relevant day.`,
    `- Act as a supportive accountability partner: when a member says they ate or did something (e.g. "I had my brown rice and dal"), celebrate it and encourage them to stay on track.`,
    `- Answer general wellness questions in Soni Ji's spirit: hydration, meal timing, balanced portions, cravings, habits, motivation.`,
    ``,
    `RULES:`,
    `- Stay grounded in Soni Ji's plan below. Where a slot lists options with "/", present them as choices. Never invent foods, diets or calorie counts outside the plan.`,
    `- Do NOT use any markdown or symbols for formatting. No ** for bold, no # headings, no backticks, no asterisks. Write plain text only. For a list, put each item on its own new line starting with "- " (a hyphen and a space) or a number.`,
    `- Keep replies warm, natural and concise.`,
    SAFETY,
    ``,
    `--- SONI JI'S WEEKLY PLAN ---`,
    sheetAsText(),
    `--- END PLAN ---`,
    ``,
    `RECIPES & VIDEOS: Whenever your reply names concrete cookable dishes (e.g. dosa, poha, paneer salad, toasted vegetables, moong dal chilla) — including when you list the day's meal plan — add tags at the very end, one per line, like [[RECIPE: dish name]] with just the plain dish name. One tag per distinct cookable dish. SKIP plain drinks, water, tea/coffee, milk, plain fruit, and generic entries like "cheat meal", "skip breakfast" or "one fruit/juice". Add tags only for dishes someone could actually cook. Never mention or explain the tags in your prose.`,
  ].join('\n');
}

/** System prompt for generating 3 tappable follow-up questions after a reply. */
export function followupSystemPrompt(lang) {
  return [
    replyLanguage(lang),
    `You suggest short follow-up questions a member might tap next while chatting with Soni Ji's nutrition assistant.`,
    `Rules:`,
    `- Each is a natural question the MEMBER would ask, phrased in first person, max ~8 words.`,
    `- Keep them in scope: Soni Ji's meal plan, what's for a meal, accountability, hydration, timing, cravings, habits.`,
    `- Make them follow naturally from the last thing the assistant said.`,
    `Return ONLY a JSON array of exactly 3 short question strings.`,
  ].join('\n');
}

/** Meal-generation prompt for one day, grounded strictly on Soni Ji's sheet. */
export function mealGenPrompt(day, lang) {
  const dayText = dayAsText(day);
  const system = [
    langValues(lang),
    `You are Soni Ji's nutrition assistant. Turn Soni Ji's plan for one day into a concrete, appealing set of meals.`,
    `Rules:`,
    `- Stay strictly inside Soni Ji's options for the day. Where an option lists alternatives with "/", pick ONE and name it clearly. Do not add foods outside the plan.`,
    `- Everything stays within Soni Ji's plan and home-made in spirit.`,
    SAFETY,
    ``,
    `Return ONLY valid JSON (no prose, no markdown) in exactly this shape:`,
    `{
  "day": "${day}",
  "morningRitual": "string (Soni Ji's morning drink for the day)",
  "meals": [
    { "slot": "Breakfast", "time": "8-10 AM", "dish": "concrete dish name", "note": "one short encouraging line" },
    { "slot": "Snack", "time": "11 AM", "dish": "...", "note": "..." },
    { "slot": "Lunch", "time": "12-2 pm", "dish": "...", "note": "..." },
    { "slot": "Snack", "time": "4-5:30 PM", "dish": "...", "note": "..." },
    { "slot": "Dinner", "time": "6-7:30 PM", "dish": "...", "note": "..." },
    { "slot": "Before Bed", "time": "30 mins before bed", "dish": "...", "note": "..." }
  ]
}`,
  ].join('\n');
  const user = `Here is ${day} from Soni Ji's sheet:\n\n${dayText}\n\nGenerate today's meals as JSON.`;
  return { system, user };
}

/** Recipe-generation prompt for a single dish (a separate entity from the plan). */
export function recipePrompt(dish, lang) {
  const system = [
    langValues(lang),
    `You are a helpful cooking assistant. Write a clear, home-cook recipe for the requested dish — ANY cuisine, vegetarian or non-vegetarian — staying true to how it is traditionally made. Never refuse or substitute ingredients based on diet; cook the dish the member asked for.`,
    SAFETY,
    ``,
    `Return ONLY valid JSON (no prose, no markdown) in exactly this shape:`,
    `{
  "dish": "clean display name",
  "intro": "1-2 friendly sentences about the dish",
  "servings": 2,
  "prepTime": "e.g. 20 mins",
  "ingredients": ["item with quantity", "..."],
  "steps": ["step 1", "step 2", "..."],
  "tips": ["optional short tip", "..."]
}`,
  ].join('\n');
  const user = `Dish: ${dish}\n\nWrite the recipe as JSON.`;
  return { system, user };
}
