import { dietPlan, config } from './config.js';
import { completeJSON } from './anthropic.js';
import { mealGenPrompt, uploadedPlanGenPrompt } from './prompts.js';

export const DAYS = Object.keys(dietPlan.days);

export function todayName(date = new Date()) {
  const name = date.toLocaleDateString('en-US', { weekday: 'long' });
  return DAYS.includes(name) ? name : 'Monday';
}

/** Deterministic plan straight from the sheet (no LLM). */
export function planForDay(day) {
  const d = dietPlan.days[day];
  if (!d) {
    const err = new Error(`Unknown day: ${day}`);
    err.status = 400;
    throw err;
  }
  const g = dietPlan.generalGuidance;
  return {
    day,
    coach: dietPlan.coach,
    morningRitual: d.morningRitual,
    meals: [
      { slot: 'Breakfast', time: '8-10 AM', dish: d.breakfast, source: 'sheet' },
      { slot: 'Snack', time: '11 AM', dish: g.snack1, source: 'sheet' },
      { slot: 'Lunch', time: '12-2 pm', dish: d.lunch, source: 'sheet' },
      { slot: 'Snack', time: '4-5:30 PM', dish: g.snack2, source: 'sheet' },
      { slot: 'Dinner', time: '6-7:30 PM', dish: d.dinner, source: 'sheet' },
      { slot: 'Before Bed', time: '30 mins before bed', dish: g.beforeBed, source: 'sheet' },
    ],
  };
}

/** AI-expanded plan: picks concrete dishes from the sheet's options and adds notes. */
export async function generatePlanForDay(day, lang) {
  const { system, user } = mealGenPrompt(day, lang);
  const plan = await completeJSON({
    system,
    messages: [{ role: 'user', content: user }],
    maxTokens: 1200,
    model: config.fastModel,
  });
  plan.coach = dietPlan.coach;
  plan.generated = true;
  return plan;
}

/**
 * Alternatives for a member who has a plan Sonam Ji uploaded for them.
 * Grounded in that document only: same slots and timings, comparable foods.
 * `ctx` comes from the Portal via the frontend:
 *   { title, day: { day, meals: [{slot,time,dish,note}] }, sourceText }
 */
export async function generateFromUploaded(ctx, lang) {
  const { system, user } = uploadedPlanGenPrompt(ctx, lang);
  const plan = await completeJSON({
    system,
    messages: [{ role: 'user', content: user }],
    maxTokens: 1600,
    model: config.fastModel,
  });
  plan.coach = dietPlan.coach;
  plan.generated = true;
  plan.fromUploaded = true;
  // The member's own plan decides the day and the slot times — never the model.
  plan.day = ctx?.day?.day || plan.day;
  if (Array.isArray(plan.meals) && Array.isArray(ctx?.day?.meals)) {
    plan.meals = plan.meals.slice(0, ctx.day.meals.length).map((m, i) => ({
      ...m,
      slot: ctx.day.meals[i].slot || m.slot,
      time: ctx.day.meals[i].time || m.time,
    }));
  }
  return plan;
}
