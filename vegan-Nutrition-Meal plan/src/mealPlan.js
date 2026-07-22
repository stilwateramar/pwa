import { mealMeta, config } from './config.js';
import { completeJSON } from './anthropic.js';
import { mealGenPrompt } from './prompts.js';

export const DAYS = mealMeta.days;

export function todayName(date = new Date()) {
  const name = date.toLocaleDateString('en-US', { weekday: 'long' });
  return DAYS.includes(name) ? name : 'Monday';
}

/**
 * Vegan version: no sheet, so every plan is generated fresh by the model. Both
 * planForDay() and generatePlanForDay() produce a full plant-based day for the
 * given weekday via prompting.
 */
export async function generatePlanForDay(day, lang) {
  const theDay = DAYS.includes(day) ? day : todayName();
  const { system, user } = mealGenPrompt(theDay, lang);
  const plan = await completeJSON({
    system,
    messages: [{ role: 'user', content: user }],
    maxTokens: 1200,
    model: config.fastModel,
  });
  plan.day = theDay;
  plan.coach = mealMeta.coach;
  plan.generated = true;
  return plan;
}

// The initial Meal Plan load is the same fresh AI generation.
export const planForDay = generatePlanForDay;
