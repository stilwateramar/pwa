const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const T = (k) => (window.t ? window.t(k) : k);
// The frontend is served from Firebase Hosting; the backend (Express + Claude)
// runs on App Engine. Same-origin in local dev, absolute backend URL in prod.
const API_BASE =
  location.hostname === 'localhost' || location.hostname === '127.0.0.1'
    ? ''
    : 'https://veganji-dot-stilwater01.appspot.com';
const apiUrl = (path) => API_BASE + path;
// Analytics: log meaningful backend calls (what the member actually did) to the
// portal. window.portalTrack is defined in gate.js; guarded so it never breaks.
function trackApi(url, body) {
  if (!window.portalTrack) return;
  try {
    if (url.indexOf('/api/meal-plan') === 0) {
      const m = url.match(/[?&]day=([^&]+)/);
      const day = (body && body.day) || (m ? decodeURIComponent(m[1]) : null);
      window.portalTrack('meal_plan', { day, generated: url.indexOf('generate') !== -1 });
    } else if (url.indexOf('/api/aria/chat') === 0) {
      const msgs = body && body.messages;
      const last = Array.isArray(msgs) ? [...msgs].reverse().find((m) => m.role === 'user') : null;
      window.portalTrack('question', { text: last ? String(last.content).slice(0, 500) : null });
    } else if (url.indexOf('/api/recipe') === 0 && url.indexOf('download') === -1) {
      window.portalTrack('recipe', { dish: (body && body.dish) || null });
    } else if (url.indexOf('/api/ingredients') === 0) {
      window.portalTrack('ingredients', { hasImage: !!(body && body.image), text: body && body.ingredients ? String(body.ingredients).slice(0, 300) : null });
    }
  } catch (_) {}
}
const api = (url, body) => {
  trackApi(url, body);
  return fetch(apiUrl(url), body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language: window.LANG, ...body }) } : {})
    .then(async (r) => {
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
      return data;
    });
};

let META = { days: [], today: 'Monday' };
let currentRecipe = null;
let currentVideos = [];
let currentShorts = [];
let currentPlan = null;

// Per-dish caches (mirrors the main site's _recipe3Cache): re-opening a dish
// renders instantly and never re-calls the API. In-flight de-dup too.
const recipeCache = {};
const recipeInFlight = {};
const videoCache = {};
const videoInFlight = {};
const shortsCache = {};
const shortsInFlight = {};

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

/* Inline YouTube glyph (same mark the main site uses). */
const YT_ICON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z"/><polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" fill="#fff"/></svg>';
const SEARCH_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';

/* "Your Fav. Breakfast" (and similar) are choose-your-own placeholders, not a
   real dish — tapping them should let the member search their own favourite. */
function isFavPlaceholder(dish) {
  return /\bfav(?:\.|ou?rite)?\b/i.test(String(dish || ''));
}

/* ---------------- Views (home + tabs) ---------------- */
function showView(name) {
  $$('.panel').forEach((p) => (p.hidden = p.dataset.panel !== name));
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  $('.app').classList.toggle('at-home', name === 'home');
  if (name === 'journal') renderJournal();
  if (name === 'reminder') renderReminder();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
const showTab = showView;
$$('.tab').forEach((t) => t.addEventListener('click', () => showView(t.dataset.tab)));
$$('.home-card').forEach((c) => c.addEventListener('click', () => showView(c.dataset.goto)));

/* ---------------- Meal plan ---------------- */
async function loadMeta() {
  META = await api('/api/meta');
  const sel = $('#daySelect');
  sel.innerHTML = META.days.map((d) => `<option value="${d}">${d}</option>`).join('');
  sel.value = META.today;
  sel.addEventListener('change', () => loadPlan(sel.value));
  await loadPlan(META.today);
}

async function loadPlan(day) {
  $('#planSub').textContent = `${day} · from ${META.coach || 'Stilwater'}'s weekly plan`;
  const plan = await api(`/api/meal-plan?day=${encodeURIComponent(day)}`);
  renderPlan(plan);
}

async function generatePlan() {
  const day = $('#daySelect').value;
  const btn = $('#generateBtn');
  btn.disabled = true;
  btn.textContent = T('plan.generating');
  try {
    const plan = await api('/api/meal-plan/generate', { day });
    renderPlan(plan);
    toast(T('toast.picked'));
  } catch (e) {
    toast(e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = T('plan.generate');
  }
}

// Water / skipped / milk rows have no recipe to watch.
function noRecipe(dish) {
  return /skip|warm water|detox water|litre|\b\d\s?l\b|skimmed milk/i.test(String(dish || ''));
}

function renderPlan(plan) {
  currentPlan = plan;
  const rows = [];
  if (plan.morningRitual) {
    rows.push({ slot: 'Morning ritual', time: 'On waking', dish: plan.morningRitual, note: '', ritual: true });
  }
  (plan.meals || []).forEach((m) => rows.push(m));

  $('#mealList').innerHTML = rows
    .map((m) => {
      const fav = isFavPlaceholder(m.dish);
      const canWatch = !m.ritual && !fav && !noRecipe(m.dish);
      const interactive = fav || canWatch;
      const action = fav
        ? '<button class="meal-action">' + T('plan.search') + '</button>'
        : canWatch
          ? '<button class="meal-action">&#9654; ' + T('plan.watch') + '</button>'
          : '';
      return `
      <div class="meal-row${interactive ? ' interactive' : ''}" data-dish="${escapeAttr(m.dish)}"${m.ritual ? ' data-ritual="1"' : ''}>
        <div class="meal-slot-col">
          <div class="meal-slot">${escapeHtml(T('slot.' + m.slot))}</div>
          <div class="meal-time">${escapeHtml(m.ritual ? T('slot.On waking') : (m.time || ''))}</div>
        </div>
        <div class="meal-main">
          <div class="meal-dish${m.ritual ? ' ritual' : ''}">${escapeHtml(m.dish)}</div>
          ${m.note ? `<div class="meal-note">${escapeHtml(m.note)}</div>` : ''}
        </div>
        <div class="meal-action-col">${action}</div>
      </div>`;
    })
    .join('');

  $$('#mealList .meal-row.interactive').forEach((el) =>
    el.addEventListener('click', () => {
      if (isFavPlaceholder(el.dataset.dish)) goToRecipeSearch();
      else openRecipeModal(el.dataset.dish);
    })
  );
}

/* ---------------- Recipes (search) ---------------- */
async function findRecipe(dishArg) {
  const dish = (dishArg || $('#recipeSearch').value || '').trim();
  if (!dish) return;
  openRecipeModal(dish);
}

// Send the member to the Recipes tab to type their own dish (used by the
// "Your Fav. Breakfast" placeholder — no real dish to look up).
function goToRecipeSearch() {
  showView('recipes');
  const s = $('#recipeSearch');
  s.value = '';
  s.placeholder = 'Search your favourite breakfast — e.g. poha, idli, oats…';
  $('#recipeArea').innerHTML = '<p class="empty">Type your favourite breakfast above and press Find for a recipe + videos.</p>';
  setTimeout(() => s.focus(), 320);
  toast('Search your favourite breakfast');
}

/* ---------------- Ingredient photo → recipe suggestions ---------------- */
function fileToDownscaledDataUrl(file, max = 1024) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('could not read that image'));
    img.src = URL.createObjectURL(file);
  });
}

async function handleIngredientFile(file) {
  if (!file) return;
  showView('recipes');
  $('#textResults').innerHTML = ''; // keep results under their own input
  const area = $('#imageResults');
  area.innerHTML = '<p class="empty">' + T('recipes.looking') + '</p>';
  try {
    const dataUrl = await fileToDownscaledDataUrl(file);
    const { ingredients, suggestions } = await api('/api/ingredients', { image: dataUrl });
    renderIngredientSuggestions(ingredients, suggestions, area);
  } catch (e) {
    area.innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
  }
}

async function handleIngredientText() {
  const text = $('#ingredientText').value.trim();
  if (!text) return;
  showView('recipes');
  $('#imageResults').innerHTML = ''; // keep results under their own input
  const area = $('#textResults');
  area.innerHTML = '<p class="empty">' + T('recipes.looking') + '</p>';
  try {
    const { ingredients, suggestions } = await api('/api/ingredients', { ingredients: text });
    renderIngredientSuggestions(ingredients, suggestions, area);
  } catch (e) {
    area.innerHTML = `<p class="empty">${escapeHtml(e.message)}</p>`;
  }
}

function renderIngredientSuggestions(ingredients, suggestions, area) {
  area = area || $('#recipeArea');
  if (!suggestions.length) {
    area.innerHTML = '<p class="empty">' + T('recipes.empty') + '</p>';
    return;
  }
  area.innerHTML = `
    ${ingredients.length ? `<p class="ing-detected"><b>${T('recipes.spotted')}</b> ${ingredients.map(escapeHtml).join(', ')}</p>` : ''}
    <div class="section-title">${T('recipes.youcanmake')}</div>
    <div class="ing-suggest">
      ${suggestions.map((d) => `<button class="ing-dish" type="button">${escapeHtml(d)}</button>`).join('')}
    </div>`;
  $$('.ing-dish', area).forEach((b, i) => b.addEventListener('click', () => openRecipeModal(suggestions[i])));
}

/* ---------------- Full-screen recipe + videos popup ----------------
   One popup for everything: 3 cooking videos + "how to make it" +
   download-as-text. Opened from a meal row OR the Recipes search. */
function openModal() { $('#modal').hidden = false; document.body.classList.add('modal-open'); }
function closeModal() { $('#modal').hidden = true; document.body.classList.remove('modal-open'); }

// Vegan app: clearly non-vegan searches are refused up-front (no videos/recipe
// are ever fetched). The recipe AI is the backstop for subtler cases (dairy…).
// Mirrors src/diet.js on the server (which is the real enforcement point — this
// copy just means we never even fire a request for the obvious cases).
// POLICY: vegetarian. Only non-veg is blocked — meat, poultry, fish, egg.
// Dairy is NOT listed: paneer, cheese, ghee, curd, butter and honey are all
// searchable. Word boundaries keep "eggplant" and "peanut butter" working.
const NON_VEG_RE = /(chicken|chiken|chikken|chickan|murgh?|murga|murgi|turkey|duck|quail|mutton|lamb|goat|gosht|ghosht|bakra|beef|veal|venison|pork|bacon|ham|sausage|salami|pepperoni|steak|hot ?dog|keema|kheema|qeema|meat|meatball|meaty|nihari|haleem|rogan josh|fish|machli|machhli|macher|meen|prawns?|shrimps?|crab|lobster|squid|octopus|calamari|tuna|salmon|pomfret|rohu|hilsa|sardines?|anchov(?:y|ies)|oysters?|mussels?|clams?|seafood|eggs?|anda|ande|omelette?|frittata|gelatine?|lard)/i;
const looksNonVegan = (dish) => NON_VEG_RE.test(String(dish || ''));

function renderRecipeDenied(message) {
  currentRecipe = null;
  currentVideos = [];
  currentShorts = [];
  $('#downloadTxt').disabled = true;
  $('#modalBody').innerHTML = `
    <section class="rc-denied">
      <div class="section-title">${T('recipe.veganTitle')}</div>
      <p class="rc-mini">${escapeHtml(message || T('recipe.veganOnly'))}</p>
    </section>`;
}

async function openRecipeModal(dish) {
  const clean = String(dish || '').trim();
  if (!clean) return;
  const key = clean.toLowerCase();
  openModal();
  $('#modalTitle').textContent = clean;
  if (looksNonVegan(clean)) {
    if (window.portalTrack) window.portalTrack('recipe_denied', { dish: clean });
    renderRecipeDenied();
    return;
  }
  $('#downloadTxt').disabled = true;
  currentRecipe = null;
  currentVideos = [];
  currentShorts = [];

  // Two independent panes so videos show the instant they arrive, without
  // waiting on the slower recipe-text call.
  $('#modalBody').innerHTML = `
    <div class="rc-cols">
      <section class="rc-videos">
        <div class="section-title">${T('modal.video')}</div>
        <div class="vid-list" id="rcVideos"><p class="rc-mini">${T('modal.finding')}</p></div>
        <div class="section-title rc-shorts-title">${T('modal.shorts')}</div>
        <div class="vid-list" id="rcShorts"><p class="rc-mini">${T('modal.finding')}</p></div>
      </section>
      <section class="rc-howto" id="rcHowto">
        <div class="section-title">${T('modal.howto')}</div>
        <p class="rc-mini">${T('modal.writing')}</p>
      </section>
    </div>`;

  const stillOpen = () => $('#modalTitle').textContent === clean && !$('#modal').hidden;

  // The server gates every one of these three endpoints on a confirmed-vegan
  // verdict. If ANY of them refuses, the whole dish is off — show the refusal
  // once and make the other panes no-ops, so a non-vegan dish can never paint
  // videos on screen even for a moment.
  let denied = false;
  const deny = (message) => {
    if (denied) return;
    denied = true;
    if (window.portalTrack) window.portalTrack('recipe_denied', { dish: clean });
    if (stillOpen()) renderRecipeDenied(message);
  };

  // ---- Videos ----
  const videosP = videoCache[key]
    ? Promise.resolve(videoCache[key])
    : (videoInFlight[key] || (videoInFlight[key] = api('/api/videos', { dish: clean, language: window.VLANG })))
        .then((d) => { delete videoInFlight[key]; if (d && d.refused) return d; videoCache[key] = d.videos || []; return d.videos || []; })
        .catch(() => { delete videoInFlight[key]; return []; });
  videosP.then((d) => {
    if (d && d.refused) return deny(d.message);
    if (denied) return;
    currentVideos = d;
    if (stillOpen()) renderVideos(d, clean);
  });

  // ---- Shorts ----
  const shortsP = shortsCache[key]
    ? Promise.resolve(shortsCache[key])
    : (shortsInFlight[key] || (shortsInFlight[key] = api('/api/shorts', { dish: clean, language: window.VLANG })))
        .then((d) => { delete shortsInFlight[key]; if (d && d.refused) return d; shortsCache[key] = d.shorts || []; return d.shorts || []; })
        .catch(() => { delete shortsInFlight[key]; return []; });
  shortsP.then((d) => {
    if (d && d.refused) return deny(d.message);
    if (denied) return;
    currentShorts = d;
    if (stillOpen()) renderShorts(d, clean);
  });

  // ---- Recipe text (slower, LLM) ----
  const recipeP = recipeCache[key]
    ? Promise.resolve(recipeCache[key])
    : (recipeInFlight[key] || (recipeInFlight[key] = api('/api/recipe', { dish: clean })))
        .then((r) => { recipeCache[key] = r; delete recipeInFlight[key]; return r; });
  recipeP
    .then((recipe) => {
      if (recipe && recipe.refused) return deny(recipe.message);
      if (denied) return;
      currentRecipe = recipe;
      if (stillOpen()) {
        renderHowto(recipe);
        $('#downloadTxt').disabled = false;
      }
    })
    .catch((e) => {
      delete recipeInFlight[key];
      if (denied) return;
      if (stillOpen()) $('#rcHowto').innerHTML = `<div class="section-title">${T('modal.howto')}</div><p class="rc-mini">Couldn't load the recipe — ${escapeHtml(e.message)}</p>`;
    });
}

function vidLinkHtml(v, dish) {
  return `
      <a class="vid-link" href="${encodeURI(v.url)}" target="_blank" rel="noopener noreferrer">
        <span class="vid-yt">${YT_ICON}</span>
        <span class="vid-title">${escapeHtml(v.title || dish)}</span>
        <span class="vid-ext" aria-hidden="true">↗</span>
      </a>`;
}
function renderVideos(videos, dish) {
  const html = (videos || []).map((v) => vidLinkHtml(v, dish)).join('');
  $('#rcVideos').innerHTML = html || '<p class="rc-mini">No video found.</p>';
}
function renderShorts(shorts, dish) {
  const html = (shorts || []).map((v) => vidLinkHtml(v, dish)).join('');
  $('#rcShorts').innerHTML = html || '<p class="rc-mini">No shorts found.</p>';
}

// Fetch 3 videos for a dish (cached), shared by the popup and the chat card.
async function fetchVideos(dish) {
  const key = dish.toLowerCase();
  if (videoCache[key]) return videoCache[key];
  const req = videoInFlight[key] || (videoInFlight[key] = api('/api/videos', { dish, language: window.VLANG }).then((d) => d.videos || []));
  try {
    const v = await req;
    videoCache[key] = v;
    delete videoInFlight[key];
    return v;
  } catch {
    delete videoInFlight[key];
    return [];
  }
}

// Show recipe options for the dishes named in a reply: a single dish gets the
// inline video card; several get compact tappable chips (tap → full popup).
// Inline recipe card: each named dish shows its ONE best video. The dish name
// is tappable to open the full recipe + how-to popup.
async function renderChatDishes(dishes) {
  const list = (dishes || []).filter(Boolean);
  if (!list.length) return;
  const card = document.createElement('div');
  card.className = 'chat-recipe';
  card.innerHTML =
    (list.length > 1 ? '<div class="cr-title">' + T('chatrecipe.title') + '</div>' : '') +
    list
      .map(
        (d, i) => `
      <div class="cr-dish">
        <button class="cr-dish-name" data-i="${i}">${escapeHtml(d)} <span class="cr-arrow">→</span></button>
        <div class="vid-list" data-vi="${i}"><p class="rc-mini">${T('modal.finding')}</p></div>
      </div>`
      )
      .join('');
  $('#chatLog').appendChild(card);
  card.querySelectorAll('.cr-dish-name').forEach((b) =>
    b.addEventListener('click', () => openRecipeModal(list[b.dataset.i]))
  );
  scrollChatToEnd();
  // Fetch each dish's single best video in parallel.
  list.forEach(async (d, i) => {
    const videos = await fetchVideos(d);
    const slot = card.querySelector(`[data-vi="${i}"]`);
    if (slot) slot.innerHTML = videos.length ? vidLinkHtml(videos[0], d) : '<p class="rc-mini">No video found.</p>';
    scrollChatToEnd();
  });
}

function renderHowto(r) {
  const ing = (r.ingredients || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('');
  const steps = (r.steps || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('');
  const tips = (r.tips || []).map((t) => `<li>${escapeHtml(t)}</li>`).join('');
  $('#rcHowto').innerHTML = `
    ${r.intro ? `<p class="rc-intro">${escapeHtml(r.intro)}</p>` : ''}
    <div class="rc-meta">
      ${r.servings ? `<span>${T('modal.serves')} ${escapeHtml(String(r.servings))}</span>` : ''}
      ${r.prepTime ? `<span>${escapeHtml(r.prepTime)}</span>` : ''}
    </div>
    <div class="section-title">${T('modal.howto')}</div>
    ${ing ? `<h4>${T('modal.ingredients')}</h4><ul>${ing}</ul>` : ''}
    ${steps ? `<h4>${T('modal.method')}</h4><ol>${steps}</ol>` : ''}
    ${tips ? `<h4>${T('modal.tips')}</h4><ul>${tips}</ul>` : ''}`;
}

async function downloadTxt() {
  if (!currentRecipe) return;
  try {
    // Fold the separately-fetched videos into the recipe so the .txt has links.
    const recipe = { ...currentRecipe, videos: currentVideos };
    const res = await fetch(apiUrl('/api/recipe/download'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipe }),
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(currentRecipe.dish || 'recipe').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  } catch {
    toast('Download failed');
  }
}

/* ---------------- Aria chat ---------------- */
const chatHistory = [];

// Fixed first-time starters (fit Aria's role: accountability + wellness, never
// meal-plan requests). Hidden once any is tapped; replaced by dynamic
// follow-ups after every answer.
const getStarters = () => [T('starter.1'), T('starter.2'), T('starter.3')];

function scrollChatToEnd() {
  const log = $('#chatLog');
  // Wait a frame so layout (e.g. new suggestions) is applied before scrolling.
  requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
}
function addBubble(role, text, cls = '') {
  const b = document.createElement('div');
  b.className = `bubble ${role === 'user' ? 'user' : 'aria'} ${cls}`;
  b.textContent = text;
  $('#chatLog').appendChild(b);
  scrollChatToEnd();
  return b;
}

function clearSuggestions() {
  const el = $('#chatSuggest');
  if (el) el.remove();
}
function renderSuggestions(items) {
  clearSuggestions();
  if (!items || !items.length) return;
  // Live inside the chat log so they scroll with the conversation.
  const box = document.createElement('div');
  box.className = 'chat-suggest';
  box.id = 'chatSuggest';
  box.innerHTML = items.map((q) => `<button class="suggest" type="button">${escapeHtml(q)}</button>`).join('');
  $('#chatLog').appendChild(box);
  $$('#chatSuggest .suggest').forEach((b) =>
    b.addEventListener('click', () => sendChat(b.textContent))
  );
  scrollChatToEnd();
}

async function loadFollowups() {
  try {
    const { suggestions } = await api('/api/aria/suggest', { messages: chatHistory });
    renderSuggestions(Array.isArray(suggestions) ? suggestions.slice(0, 3) : []);
  } catch {
    /* no suggestions on failure — leave hidden */
  }
}

async function sendChat(preset) {
  const input = $('#chatInput');
  const text = String(preset !== undefined ? preset : input.value).trim();
  if (!text) return;
  if (preset === undefined) input.value = '';
  renderSuggestions([]); // hide suggestions while Aria thinks
  addBubble('user', text);
  chatHistory.push({ role: 'user', content: text });
  const typing = addBubble('aria', T('chat.typing'), 'typing');
  try {
    const { reply, dishes } = await api('/api/aria/chat', { messages: chatHistory });
    typing.remove();
    addBubble('aria', reply);
    chatHistory.push({ role: 'assistant', content: reply });
    renderChatDishes(dishes); // one dish → inline videos; several → tappable chips
    loadFollowups();
  } catch (e) {
    typing.remove();
    addBubble('aria', `Sorry — ${e.message}`);
  }
}

/* ---------------- Journaling (client-side; saved to localStorage) ---------------- */
const JOURNAL_CATS = [
  { key: 'food', label: 'Food', prompt: 'What did you eat? e.g. brown rice and dal for lunch' },
  { key: 'exercise', label: 'Exercise', prompt: 'How did you move today?' },
  { key: 'sleep', label: 'Sleep', prompt: 'How did you sleep?' },
  { key: 'mood', label: 'Mood', prompt: 'How are you feeling right now?' },
  { key: 'gratitude', label: 'Gratitude', prompt: 'What are you grateful for today?' },
  { key: 'sugar', label: 'Blood sugar', prompt: 'Log your blood sugar reading.' },
  { key: 'bp', label: 'Blood pressure', prompt: 'Log your blood pressure reading.' },
];
let journalCat = 'food';
let journalPhoto = null; // attached photo (data URL) for the entry being written
let journalListening = false;

function loadJournal() {
  try { return JSON.parse(localStorage.getItem('stilwater_journal') || '[]'); } catch { return []; }
}
function saveJournal(entries) {
  try { localStorage.setItem('stilwater_journal', JSON.stringify(entries)); } catch { /* ignore */ }
}
function catFor(key) { return JOURNAL_CATS.find((c) => c.key === key) || { label: 'Note', prompt: 'Log your day…' }; }
function nowTime() {
  const n = new Date();
  return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
}
// WhatsApp-style date + time stamp for journal entries.
function fmtStamp(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function updateComposer() {
  const c = catFor(journalCat);
  $('#journalCatLabel').textContent = T('cat.' + journalCat).toUpperCase();
  $('#journalText').placeholder = T('prompt.' + journalCat);
}

function renderJournal() {
  $('#journalCats').innerHTML = JOURNAL_CATS.map(
    (c) => `<button class="jcat ${c.key === journalCat ? 'active' : ''}" data-cat="${c.key}">${escapeHtml(T('cat.' + c.key))}</button>`
  ).join('');
  $$('#journalCats .jcat').forEach((b) =>
    b.addEventListener('click', () => {
      journalCat = b.dataset.cat;
      $$('#journalCats .jcat').forEach((x) => x.classList.toggle('active', x.dataset.cat === journalCat));
      updateComposer();
    })
  );
  updateComposer();
  renderJournalEntries();
}

function renderJournalEntries() {
  const entries = loadJournal();
  const log = $('#journalLog');
  if (!entries.length) {
    log.innerHTML = '<p class="journal-empty">' + T('journal.empty') + '</p>';
    return;
  }
  log.innerHTML = entries
    .slice()
    .reverse()
    .map((e) => {
      const c = catFor(e.cat);
      return `<div class="journal-entry">
        <div class="je-head"><span class="je-cat">${escapeHtml(T('cat.' + e.cat))}</span><span class="je-time">${escapeHtml(e.ts ? fmtStamp(e.ts) : (e.time || ''))}</span></div>
        ${e.text ? `<div class="je-text">${escapeHtml(e.text)}</div>` : ''}
        ${e.photo ? `<img class="je-photo" src="${e.photo}" alt="journal photo">` : ''}
      </div>`;
    })
    .join('');
}

function resetPhotoBtn() {
  journalPhoto = null;
  $('#journalPhotoLabel').textContent = T('journal.addphoto');
  $('#journalPhoto').classList.remove('has-photo');
}

function sendJournal() {
  const text = $('#journalText').value.trim();
  if (!text && !journalPhoto) return;
  const entries = loadJournal();
  entries.push({ cat: journalCat, text, time: nowTime(), photo: journalPhoto, ts: Date.now() });
  saveJournal(entries);
  if (window.portalTrack) window.portalTrack('journal', { category: journalCat, text: text ? String(text).slice(0, 500) : '', hasPhoto: !!journalPhoto });
  $('#journalText').value = '';
  resetPhotoBtn();
  renderJournalEntries();
  toast(T('toast.saved'));
}

// ---- Voice journaling: record PCM → encode WAV → transcribe on the server ----
// We capture raw mic audio and encode a 16 kHz mono WAV in the browser (works on
// Android + iPhone alike), then POST it to the portal, which transcribes it via
// the existing OpenRouter key (Google Gemini). Recording WAV avoids browser codec
// differences (Chrome records webm, Safari records mp4).
const PORTAL_API = 'https://portal-dot-stilwater01.appspot.com';
let audioCtx = null, micSource = null, micProc = null, micStream = null, pcmChunks = [], pcmRate = 44100, recWanted = false;

// Hold-to-talk (WhatsApp style): press & hold to record, release to transcribe.
async function startJournalRecording() {
  if (journalListening) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!navigator.mediaDevices || !AC) { toast('Voice input is not supported in this browser'); return; }
  try { micStream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (_) { toast('Microphone permission was blocked'); return; }
  if (!recWanted) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; return; } // released before mic granted

  audioCtx = new AC();
  try { if (audioCtx.state === 'suspended') await audioCtx.resume(); } catch (_) { /* ignore */ }
  pcmRate = audioCtx.sampleRate;
  micSource = audioCtx.createMediaStreamSource(micStream);
  micProc = audioCtx.createScriptProcessor(4096, 1, 1);
  pcmChunks = [];
  micProc.onaudioprocess = (e) => { pcmChunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
  const mute = audioCtx.createGain(); mute.gain.value = 0; // no mic feedback through speakers
  micSource.connect(micProc); micProc.connect(mute); mute.connect(audioCtx.destination);

  journalListening = true;
  $('#journalRecord').classList.add('recording');
}

async function stopJournalRecording() {
  if (!journalListening) return;
  journalListening = false;
  $('#journalRecord').classList.remove('recording');
  await finishJournalRecording();
}

async function finishJournalRecording() {
  try { if (micProc) micProc.disconnect(); if (micSource) micSource.disconnect(); } catch (_) { /* ignore */ }
  if (micStream) { micStream.getTracks().forEach((t) => t.stop()); micStream = null; }
  const chunks = pcmChunks; pcmChunks = [];
  const rate = pcmRate;
  if (audioCtx) { try { await audioCtx.close(); } catch (_) { /* ignore */ } audioCtx = null; }
  let total = 0; chunks.forEach((c) => (total += c.length));
  if (total < rate * 0.3) return; // ignore < ~0.3s (accidental tap)
  await transcribeJournalAudio(encodeWav16k(chunks, total, rate));
}

// Flatten Float32 chunks, downsample to 16 kHz mono, encode a 16-bit PCM WAV Blob.
function encodeWav16k(chunks, total, inRate) {
  const merged = new Float32Array(total); let off = 0;
  for (const c of chunks) { merged.set(c, off); off += c.length; }
  const outRate = 16000, ratio = inRate / outRate, outLen = Math.floor(merged.length / ratio);
  const pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const s = Math.max(-1, Math.min(1, merged[Math.floor(i * ratio)] || 0));
    pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const buf = new ArrayBuffer(44 + pcm.length * 2), dv = new DataView(buf);
  const wr = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  wr(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); wr(8, 'WAVE'); wr(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, outRate, true); dv.setUint32(28, outRate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  wr(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) dv.setInt16(44 + i * 2, pcm[i], true);
  return new Blob([buf], { type: 'audio/wav' });
}

async function transcribeJournalAudio(blob) {
  const rec = $('#journalRecord');
  rec.classList.add('transcribing');
  toast('Transcribing…');
  try {
    const res = await fetch(PORTAL_API + '/api/transcribe?language=' + encodeURIComponent(window.LANG || 'en'), {
      method: 'POST',
      headers: { 'Content-Type': 'audio/wav' },
      body: blob,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Transcription failed');
    const text = String(data.text || '').trim();
    if (text) {
      const ta = $('#journalText');
      ta.value = (ta.value.trim() ? ta.value.trim() + ' ' : '') + text;
    } else {
      toast('Didn’t catch that — please try again');
    }
  } catch (_) {
    toast('Voice failed — please try again');
  } finally {
    rec.classList.remove('transcribing');
  }
}

$('#journalSend').addEventListener('click', sendJournal);
(() => {
  const recBtn = $('#journalRecord');
  const startHold = (e) => { if (e.cancelable) e.preventDefault(); if (recWanted) return; recWanted = true; startJournalRecording(); };
  const endHold = () => { if (!recWanted) return; recWanted = false; stopJournalRecording(); };
  recBtn.addEventListener('pointerdown', startHold);
  recBtn.addEventListener('pointerup', endHold);
  recBtn.addEventListener('pointerleave', endHold);
  recBtn.addEventListener('pointercancel', endHold);
  recBtn.addEventListener('contextmenu', (e) => e.preventDefault()); // no long-press menu on mobile
})();
$('#journalPhoto').addEventListener('click', () => $('#journalPhotoFile').click());
$('#journalPhotoFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    journalPhoto = await fileToDownscaledDataUrl(file);
    $('#journalPhotoLabel').textContent = T('journal.photoadded');
    $('#journalPhoto').classList.add('has-photo');
  } catch { toast('Could not read that photo'); }
});

/* ---------------- Book appointment (client-side prototype) ----------------
   Design-only: day-wise slots, some pre-marked as taken. "Booking" shows a
   confirmation — nothing is persisted or sent anywhere yet. */
const SLOTS_BY_DAY = {
  Monday:    [{ time: '9:30 AM' }, { time: '11:00 AM', taken: true }, { time: '1:30 PM' }, { time: '4:00 PM' }, { time: '6:00 PM' }],
  Tuesday:   [{ time: '10:00 AM' }, { time: '12:00 PM' }, { time: '3:30 PM', taken: true }, { time: '5:00 PM' }],
  Wednesday: [{ time: '9:00 AM' }, { time: '11:30 AM' }, { time: '2:00 PM' }, { time: '4:30 PM', taken: true }],
  Thursday:  [{ time: '10:30 AM' }, { time: '1:00 PM' }, { time: '3:00 PM' }, { time: '5:30 PM' }],
  Friday:    [{ time: '9:30 AM', taken: true }, { time: '11:00 AM' }, { time: '12:30 PM' }, { time: '4:00 PM' }],
  Saturday:  [{ time: '10:00 AM' }, { time: '11:30 AM' }, { time: '1:00 PM' }],
  Sunday:    [{ time: '10:00 AM' }, { time: '12:00 PM' }],
};
let bookDay = null;
let bookSlot = null;

function renderBooking() {
  bookSlot = null;
  const days = (META.days && META.days.length ? META.days : Object.keys(SLOTS_BY_DAY));
  $('#bookArea').innerHTML = `
    <div class="book-daybar" id="bookDays">
      ${days.map((d) => `<button class="book-day" data-day="${escapeAttr(d)}">${escapeHtml(d)}</button>`).join('')}
    </div>
    <div class="section-title">${T('book.availTimes')} <span id="bookDayLabel"></span></div>
    <div class="book-slots" id="bookSlots"></div>
    <div class="book-form">
      <input id="bookName" type="text" placeholder="${T('book.name')}" autocomplete="off" />
      <button class="btn primary" id="bookConfirm" disabled>${T('book.confirm')}</button>
    </div>
    <p class="book-hint">Prototype — this shows Stilwater’s availability; no booking is sent yet.</p>`;
  $$('#bookDays .book-day').forEach((b) => b.addEventListener('click', () => selectBookDay(b.dataset.day)));
  $('#bookConfirm').addEventListener('click', confirmBooking);
  const start = META.today && SLOTS_BY_DAY[META.today] ? META.today : days[0];
  selectBookDay(start);
}

function selectBookDay(day) {
  bookDay = day;
  bookSlot = null;
  $$('#bookDays .book-day').forEach((b) => b.classList.toggle('active', b.dataset.day === day));
  $('#bookDayLabel').textContent = `· ${day}`;
  const slots = SLOTS_BY_DAY[day] || [];
  $('#bookSlots').innerHTML =
    slots
      .map(
        (s, i) =>
          `<button class="slot ${s.taken ? 'taken' : ''}" data-i="${i}" ${s.taken ? 'disabled' : ''}>${escapeHtml(s.time)}${s.taken ? ' · booked' : ''}</button>`
      )
      .join('') || '<p class="book-hint">' + T('book.noTimes') + '</p>';
  $$('#bookSlots .slot:not(.taken)').forEach((b) =>
    b.addEventListener('click', () => {
      bookSlot = slots[b.dataset.i].time;
      $$('#bookSlots .slot').forEach((x) => x.classList.remove('sel'));
      b.classList.add('sel');
      $('#bookConfirm').disabled = false;
    })
  );
  if ($('#bookConfirm')) $('#bookConfirm').disabled = true;
}

function confirmBooking() {
  if (!bookSlot) return;
  const name = $('#bookName').value.trim();
  $('#bookArea').innerHTML = `
    <div class="book-done">
      <h3 class="display">${T('book.requested')}</h3>
      <p>${name ? escapeHtml(name) + ', your' : 'Your'} session with <b>Stilwater</b> is set for<br><b>${escapeHtml(bookDay)} at ${escapeHtml(bookSlot)}</b>.</p>
      <p class="book-hint">This is a prototype — no real booking was sent. Stilwater’s team would confirm by email.</p>
      <button class="btn primary" id="bookAgain">${T('book.another')}</button>
    </div>`;
  $('#bookAgain').addEventListener('click', renderBooking);
  toast(T('toast.booked'));
}

/* ---------------- Reminder (client-side prototype) ---------------- */
const REMINDER_FREQ = [
  { v: 'daily', label: 'Every day' },
  { v: 'twice', label: 'Twice a day' },
  { v: 'weekdays', label: 'Every weekday' },
  { v: 'weekly', label: 'Every week' },
];
function loadReminder() {
  try { return JSON.parse(localStorage.getItem('stilwater_reminder') || 'null'); } catch { return null; }
}

function renderReminder() {
  const r = loadReminder() || {};
  $('#reminderArea').innerHTML = `
    <div class="card form-card">
      <label class="field-label" for="remWhats">WhatsApp number</label>
      <input class="field-input" id="remWhats" type="tel" placeholder="e.g. +91 98765 43210" value="${escapeAttr(r.whats || '')}" />

      <label class="field-label" for="remWhat">What should we remind you about?</label>
      <input class="field-input" id="remWhat" type="text" placeholder="e.g. Drink warm water, take lunch" value="${escapeAttr(r.what || '')}" />

      <label class="field-label" for="remTime">What time should we call / message?</label>
      <input class="field-input" id="remTime" type="time" value="${escapeAttr(r.time || '')}" />

      <div class="field-row">
        <div class="field-col">
          <label class="field-label" for="remFreq">How often?</label>
          <select class="field-input" id="remFreq">
            ${REMINDER_FREQ.map((f) => `<option value="${f.v}" ${r.freq === f.v ? 'selected' : ''}>${f.label}</option>`).join('')}
          </select>
        </div>
        <div class="field-col">
          <label class="field-label" for="remCount">How many times?</label>
          <input class="field-input" id="remCount" type="number" min="1" max="20" value="${escapeAttr(String(r.count || 3))}" />
        </div>
      </div>

      <button class="btn dark form-submit" id="remSave">Set reminder</button>
      <p class="rem-hint">Prototype — reminders aren’t sent to WhatsApp yet.</p>
    </div>`;
  $('#remSave').addEventListener('click', saveReminder);
}

function saveReminder() {
  const whats = $('#remWhats').value.trim();
  const time = $('#remTime').value;
  const what = $('#remWhat').value.trim();
  if (!whats) { toast('Add your WhatsApp number'); return; }
  if (!time) { toast('Pick a time'); return; }
  const freq = REMINDER_FREQ.find((f) => f.v === $('#remFreq').value) || REMINDER_FREQ[0];
  const count = Math.max(1, parseInt($('#remCount').value, 10) || 1);
  const rec = { whats, what, time, freq: freq.v, count };
  try { localStorage.setItem('stilwater_reminder', JSON.stringify(rec)); } catch { /* ignore */ }
  if (window.portalTrack) window.portalTrack('reminder', { what: what || '', whatsapp: whats, time, freq: freq.v, count });
  $('#reminderArea').innerHTML = `
    <div class="book-done">
      <h3 class="display">Reminder set</h3>
      <p>We’ll send a WhatsApp reminder to <b>${escapeHtml(whats)}</b>${what ? ` about <b>${escapeHtml(what)}</b>` : ''}<br>at <b>${escapeHtml(time)}</b>, <b>${escapeHtml(freq.label.toLowerCase())}</b>, up to <b>${count}</b> time${count > 1 ? 's' : ''}.</p>
      <p class="rem-hint">This is a prototype — no WhatsApp message is actually sent yet.</p>
      <button class="btn dark" id="remEdit">Edit reminder</button>
    </div>`;
  $('#remEdit').addEventListener('click', renderReminder);
  toast('Reminder set');
}

/* ---------------- helpers & wiring ---------------- */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) { return escapeHtml(s); }

$('#generateBtn').addEventListener('click', generatePlan);
$('#recipeFind').addEventListener('click', () => findRecipe());
$('#recipeSearch').addEventListener('keydown', (e) => { if (e.key === 'Enter') findRecipe(); });
$('#ingredientUpload').addEventListener('click', () => $('#ingredientFile').click());
$('#ingredientFile').addEventListener('change', (e) => { handleIngredientFile(e.target.files[0]); e.target.value = ''; });
$('#ingredientTextBtn').addEventListener('click', handleIngredientText);
$('#ingredientText').addEventListener('keydown', (e) => { if (e.key === 'Enter') handleIngredientText(); });
$('#chatSend').addEventListener('click', () => sendChat());
$('#chatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendChat(); });
$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });
$('#downloadTxt').addEventListener('click', downloadTxt);
$('#backBtn').addEventListener('click', () => showView('home'));

/* ---------------- Install (PWA) prompt ---------------- */
let deferredInstall = null;
function showInstallBar() { if (!localStorage.getItem('installDismissed')) $('#installBar').hidden = false; }
function hideInstallBar() { $('#installBar').hidden = true; }

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();       // stop Chrome's default mini-infobar
  deferredInstall = e;      // stash it to trigger on tap
  showInstallBar();
});
window.addEventListener('appinstalled', () => { deferredInstall = null; hideInstallBar(); });

$('#installBtn').addEventListener('click', async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  try { await deferredInstall.userChoice; } catch { /* ignore */ }
  deferredInstall = null;
  hideInstallBar();
});
$('#installDismiss').addEventListener('click', () => { hideInstallBar(); try { localStorage.setItem('installDismissed', '1'); } catch { /* ignore */ } });

// iOS Safari has no install prompt API — show the manual "Add to Home Screen" hint.
(function iosInstallHint() {
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (isIOS && !standalone && !localStorage.getItem('installDismissed')) {
    setTimeout(() => {
      $('#installTxt').textContent = 'Install Stilwater: tap Share, then “Add to Home Screen”.';
      $('#installBtn').hidden = true;
      $('#installBar').hidden = false;
    }, 1800);
  }
})();

/* ---------------- Video-language switch (UI stays English) ---------------- */
function setVideoLang(l) {
  window.VLANG = l || 'en';
  localStorage.setItem('vlang', window.VLANG);
  $$('.js-lang').forEach((s) => { s.value = window.VLANG; });
  // Drop cached videos + shorts so they re-fetch in the new language.
  Object.keys(videoCache).forEach((k) => delete videoCache[k]);
  Object.keys(shortsCache).forEach((k) => delete shortsCache[k]);
}
$$('.js-lang').forEach((s) => {
  s.value = window.VLANG;
  s.addEventListener('change', (e) => setVideoLang(e.target.value));
});

// Greet + init
applyStaticI18n();
addBubble('aria', T('chat.greeting'));
renderSuggestions(getStarters());
showView('home');
loadMeta()
  .then(renderBooking)
  .catch((e) => { toast(e.message); renderBooking(); });
