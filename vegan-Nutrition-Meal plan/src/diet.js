/* The diet gate — the single place that decides whether a dish may be cooked,
 * searched or shown.
 *
 * POLICY: VEGETARIAN.
 * Blocked  = non-veg only: meat, poultry, fish, shellfish, egg (+ gelatin, lard).
 * Allowed  = every vegetarian dish, INCLUDING dairy — paneer, cheese, ghee,
 *            curd, butter, cream, honey. A member searching "paneer paratha"
 *            gets a real paneer paratha.
 *
 * (This used to be a strict vegan gate, which refused paneer. Widened on
 * request: the rule is Indian "veg vs non-veg", not vegan.)
 *
 * WHY THIS IS NOT JUST A WORD LIST:
 * A keyword list only blocks what it has heard of. "Chiken" (misspelt),
 * "murgh" (Hindi) and "rogan josh" (no meat word in the name at all) each slip
 * past one. So the list is only a free FAST PATH; the real decision is an LLM
 * classifier that judges the dish as a cook would.
 *
 * Two layers:
 *   1. DENYLIST   — instant, free, no network. Catches the obvious non-veg.
 *   2. CLASSIFIER — the backstop, for anything the list doesn't recognise.
 *
 * FAIL CLOSED: if the classifier errors, times out, or answers anything other
 * than a clean "allowed", the dish is REFUSED. A vegetarian kitchen must never
 * serve meat because an API call failed. This costs little in practice — the
 * recipe text needs the same model anyway.
 *
 * Verdicts are cached per dish, so the model call is paid once, not per view.
 */

import { completeJSON } from './anthropic.js';
import { config } from './config.js';

/* ---------- Layer 1: instant denylist (fast path only) ---------- */

const NON_VEG_TERMS = [
  // poultry
  'chicken', 'chiken', 'chikken', 'chickan', 'murg', 'murgh', 'murga', 'murgi',
  'turkey', 'duck', 'quail',
  // red meat
  'mutton', 'lamb', 'goat', 'gosht', 'ghosht', 'bakra', 'beef', 'veal', 'venison',
  'pork', 'bacon', 'ham', 'sausage', 'salami', 'pepperoni', 'steak', 'hot dog', 'hotdog',
  'keema', 'kheema', 'qeema', 'meat', 'meatball', 'meaty', 'nihari', 'haleem',
  // Definitively meat dishes. NOT listed: korma / kebab / tikka masala — those
  // have real vegetarian forms, so the classifier decides them.
  'rogan josh',
  // fish + seafood
  'fish', 'machli', 'machhli', 'macher', 'meen', 'prawn', 'prawns', 'shrimp', 'shrimps',
  'crab', 'lobster', 'squid', 'octopus', 'calamari', 'tuna', 'salmon', 'pomfret',
  'rohu', 'hilsa', 'sardine', 'sardines', 'anchovy', 'anchovies',
  'oyster', 'oysters', 'mussel', 'mussels', 'clam', 'clams', 'seafood',
  // egg
  'egg', 'eggs', 'anda', 'ande', 'omelet', 'omelette', 'frittata',
  // non-veg by origin
  'gelatin', 'gelatine', 'lard',
];

/* Deliberately NOT blocked — these are vegetarian and must stay searchable:
 *   paneer · cheese · ghee · butter · curd · dahi · yogurt · malai · cream
 *   khoya · mawa · milk · honey
 * Word boundaries also keep "eggplant" and "peanut butter" searchable. */

const NON_VEG_RE = new RegExp(
  '\\b(' + NON_VEG_TERMS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b',
  'i'
);

/** Instant, free check. A `true` here is final; a `false` means "ask the model". */
export function looksNonVeg(dish) {
  return NON_VEG_RE.test(String(dish || ''));
}

/* ---------- Layer 2: LLM classifier (the actual guarantee) ---------- */

const verdictCache = new Map(); // dish (lowercased) -> boolean (true = allowed)

const CLASSIFIER_SYSTEM = [
  'You decide whether a named dish may be cooked in a strictly VEGETARIAN kitchen.',
  '',
  'Vegetarian here means the Indian sense of "veg": no meat, no poultry, no fish, no',
  'shellfish, no egg. DAIRY IS FINE — paneer, cheese, ghee, butter, curd, cream, milk and',
  'honey are all allowed.',
  '',
  'Answer false (NOT allowed) only when the dish is built on meat, poultry, fish, shellfish',
  'or egg — remove that and the dish no longer exists:',
  '  rogan josh, butter chicken, carbonara, coq au vin, bouillabaisse, sushi, egg curry,',
  '  mutton biryani, prawn masala, shepherd\'s pie.',
  '',
  'Answer true (allowed) for every vegetarian dish, including dairy-based ones:',
  '  paneer paratha, paneer tikka, malai kofta, palak paneer, cheese pizza, dal makhani,',
  '  pav bhaji, vegetable korma, chana masala, masala dosa, tofu bhurji, baingan bharta,',
  '  gulab jamun, kheer, lassi.',
  '',
  'If the dish is ordinarily vegetarian but some cooks add meat, answer true.',
  'If you are unsure whether the dish is meat-, fish- or egg-based, answer false.',
  '',
  'Return ONLY JSON: {"allowed": true|false}',
].join('\n');

/**
 * The real gate. Returns true ONLY if the dish is confirmed vegetarian.
 * Fails closed — any error, timeout or malformed answer returns false.
 */
export async function isAllowedDish(dish) {
  const clean = String(dish || '').trim();
  if (!clean) return false;

  // Fast path: the denylist already knows this is non-veg.
  if (looksNonVeg(clean)) return false;

  const key = clean.toLowerCase();
  if (verdictCache.has(key)) return verdictCache.get(key);

  let allowed = false;
  try {
    const out = await completeJSON({
      system: CLASSIFIER_SYSTEM,
      messages: [{ role: 'user', content: `Dish: ${clean}\n\nIs it vegetarian? Return only {"allowed": true|false}.` }],
      maxTokens: 20,
      model: config.fastModel,
    });
    // Strictly true — anything else (null, a string, a thrown parse) is a refusal.
    allowed = out && out.allowed === true;
  } catch (err) {
    console.error('diet classifier failed, refusing dish:', clean, err.message);
    allowed = false; // fail closed
  }

  verdictCache.set(key, allowed);
  return allowed;
}

/** The refusal payload every endpoint returns, so the client renders one thing. */
export function refusal(dish, brand = 'Stilwater') {
  return {
    refused: true,
    dish: String(dish || '').trim(),
    message: `${brand} is a vegetarian kitchen — we don't share meat, fish or egg recipes. Try a vegetarian dish instead.`,
  };
}
