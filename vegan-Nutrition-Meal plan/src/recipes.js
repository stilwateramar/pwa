import { completeJSON } from './anthropic.js';
import { config } from './config.js';
import { recipePrompt } from './prompts.js';
import { isAllowedDish, refusal } from './diet.js';

/**
 * Generate the "how to make it" recipe text for a dish (intro + ingredients +
 * steps + tips). Cooking videos are fetched separately (see /api/videos) so
 * they can appear instantly instead of waiting on this LLM call. Uses the fast
 * model to keep latency low.
 */
export async function generateRecipe(dish, lang) {
  const clean = String(dish || '').trim();
  if (!clean) {
    const err = new Error('Dish name is required.');
    err.status = 400;
    throw err;
  }
  // Hard gate: only a CONFIRMED vegetarian dish is ever cooked.
  if (!(await isAllowedDish(clean))) return refusal(clean);

  const { system, user } = recipePrompt(clean, lang);
  const recipe = await completeJSON({
    system,
    messages: [{ role: 'user', content: user }],
    maxTokens: 1200,
    model: config.fastModel,
  });
  // Backstop: the model itself may still spot a non-veg dish the gate let past.
  if (recipe && recipe.allowed === false) {
    return {
      refused: true,
      dish: recipe.dish || clean,
      message: recipe.message || refusal(clean).message,
    };
  }
  return recipe;
}

/** Plain-text version of a recipe — served as a downloadable .txt / shown in the popup. */
export function recipeToText(recipe) {
  const lines = [];
  lines.push(recipe.dish || 'Recipe');
  lines.push('='.repeat((recipe.dish || 'Recipe').length));
  lines.push('Recipe — not medical advice.');
  lines.push('');
  if (recipe.intro) lines.push(recipe.intro, '');
  const meta = [];
  if (recipe.servings) meta.push(`Servings: ${recipe.servings}`);
  if (recipe.prepTime) meta.push(`Time: ${recipe.prepTime}`);
  if (meta.length) lines.push(meta.join('   |   '), '');

  if (recipe.ingredients?.length) {
    lines.push('INGREDIENTS');
    lines.push('-----------');
    recipe.ingredients.forEach((i) => lines.push(`- ${i}`));
    lines.push('');
  }
  if (recipe.steps?.length) {
    lines.push('METHOD');
    lines.push('------');
    recipe.steps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
    lines.push('');
  }
  if (recipe.tips?.length) {
    lines.push('TIPS');
    lines.push('----');
    recipe.tips.forEach((t) => lines.push(`- ${t}`));
    lines.push('');
  }
  if (recipe.videos?.length) {
    lines.push('WATCH');
    lines.push('-----');
    recipe.videos.forEach((v) => lines.push(`- ${v.title}: ${v.url}`));
    lines.push('');
  }
  lines.push('Home-made, fully plant-based from Stilwater. Not medical advice — check with your physician for any condition.');
  return lines.join('\n');
}
