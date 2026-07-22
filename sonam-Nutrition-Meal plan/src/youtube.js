import { config } from './config.js';

/** Always-valid YouTube search URL (never a dead link, never a fabricated video ID). */
export function searchLink(query) {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

/** Three sensible cooking-video search phrases for a dish — no LLM needed. */
export function defaultQueries(dish) {
  const d = String(dish || '').trim();
  return [`${d} recipe`, `how to make ${d}`, `easy ${d} recipe`];
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36';

function decode(s) {
  return String(s)
    .replace(/\\u0026/g, '&')
    .replace(/\\"/g, '"')
    .replace(/\\\//g, '/')
    .replace(/\\\\/g, '\\');
}

/**
 * Scrape a YouTube search page for the top real videos (id + title). No API key
 * needed. Returns [] on any failure so callers can fall back to search links —
 * we never emit a fabricated video id.
 */
async function scrapeVideos(query, count) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(searchLink(query) + '&hl=en&gl=US', {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const html = await res.text();
    const re =
      /"videoRenderer":\{"videoId":"([0-9A-Za-z_-]{11})"[\s\S]{0,1200}?"title":\{"runs":\[\{"text":"((?:\\.|[^"\\])+)"/g;
    const seen = new Set();
    const out = [];
    let m;
    while ((m = re.exec(html)) && out.length < count) {
      const id = m[1];
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        title: decode(m[2]),
        url: `https://www.youtube.com/watch?v=${id}`,
        thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        source: 'youtube',
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** Top real videos for a dish via the YouTube Data API (used when a key is set). */
async function apiVideos(query, count) {
  try {
    const url =
      `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=${count}` +
      `&q=${encodeURIComponent(query)}&key=${config.youtubeApiKey}`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.items || []).map((item) => ({
      title: item.snippet.title,
      url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
      thumbnail: item.snippet.thumbnails?.medium?.url || null,
      source: 'youtube',
    }));
  } catch {
    return [];
  }
}

// Supported video languages: search suffix + the Unicode script to prefer.
const LANG_NAME = { hi: 'hindi', ta: 'tamil', te: 'telugu', mr: 'marathi', pa: 'punjabi', gu: 'gujarati' };
const LANG_SCRIPT = {
  hi: /[ऀ-ॿ]/, mr: /[ऀ-ॿ]/, ta: /[஀-௿]/,
  te: /[ఀ-౿]/, pa: /[਀-੿]/, gu: /[઀-૿]/,
};
const ANY_INDIC = /[ऀ-ൿ]/;

/** Rank candidates: real recipe > tips/shorts, and match the chosen language. */
function rankVideos(videos, dish, lang) {
  const words = dish.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const script = LANG_SCRIPT[lang];
  return videos
    .map((v, i) => {
      const title = v.title || '';
      const t = title.toLowerCase();
      let s = -i * 0.1; // slight tiebreak toward original order
      if (/\brecipe\b/.test(t)) s += 3;
      if (/how to (make|cook)/.test(t)) s += 2;
      s += words.filter((w) => t.includes(w)).length; // dish-name match
      if (/#?shorts\b/.test(t)) s -= 5;
      if (/\btips\b|\bhacks\b/.test(t)) s -= 3;
      if (/\d+\s*(recipes|ways|dishes|breakfast|snacks)/.test(t)) s -= 2; // compilations
      if (script) s += script.test(title) ? 6 : -3; // prefer the chosen language's script (others = fallback)
      else if (ANY_INDIC.test(title)) s -= 1; // English: prefer Latin, Indic allowed as fallback
      return { v, s };
    })
    .sort((a, b) => b.s - a.s)
    .map((x) => x.v);
}

/**
 * Get up to `count` cooking videos for a dish, best available source first:
 *   1. YouTube Data API  (if YOUTUBE_API_KEY is set)   → exact videos
 *   2. Scrape the search page (no key)                 → exact videos
 *   3. Honest search links                             → never a dead link
 * Fetches several candidates and ranks them so the top pick is a real recipe.
 */
export async function getVideosForDish(dish, count = 3, lang) {
  const clean = String(dish || '').trim();
  const query = LANG_NAME[lang] ? `${clean} recipe in ${LANG_NAME[lang]}` : `${clean} recipe`;
  const cand = Math.max(count, 8);

  let videos = config.youtubeApiKey ? await apiVideos(query, cand) : [];
  if (videos.length < cand) {
    const scraped = await scrapeVideos(query, cand);
    if (scraped.length > videos.length) videos = scraped;
  }
  if (videos.length) return rankVideos(videos, clean, lang).slice(0, count);

  // Fallback: honest search links (never a fabricated video id).
  return defaultQueries(clean)
    .map((q) => ({ title: q, url: searchLink(q), thumbnail: null, source: 'search' }))
    .slice(0, count);
}

/**
 * Scrape the YouTube search page for real Shorts (id + title). Shorts live in
 * "shortsLockupViewModel" blocks — an accessibilityText title followed by a
 * "/shorts/<id>" url — NOT the "videoRenderer" blocks scrapeVideos reads. Each
 * result links to a single Short (youtube.com/shorts/<id>), never a search list.
 */
async function scrapeShorts(query, count) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(searchLink(query) + '&hl=en&gl=US', {
      headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const html = await res.text();
    const re =
      /"accessibilityText":"((?:\\.|[^"\\])+?)"[\s\S]{0,400}?"url":"\/shorts\/([0-9A-Za-z_-]{11})"/g;
    const seen = new Set();
    const out = [];
    let m;
    while ((m = re.exec(html)) && out.length < count) {
      const id = m[2];
      if (seen.has(id)) continue;
      seen.add(id);
      const title = decode(m[1])
        .replace(/,\s*[\d.,]+\s*(million|thousand|billion|k|m|b)?\s*views?.*$/i, '') // drop ", N views…"
        .replace(/\s*-\s*play Short\s*$/i, '')
        .replace(/#\S+/g, '') // strip hashtags (#shorts #viral …)
        .replace(/\s{2,}/g, ' ')
        .replace(/[\s|·\-–—]+$/g, '') // tidy trailing separators
        .trim();
      out.push({
        title: title || 'Short',
        url: `https://www.youtube.com/shorts/${id}`,
        thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
        source: 'shorts',
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** Rank candidates to PREFER short-form clips (the opposite bias to rankVideos). */
function rankShorts(videos, dish, lang) {
  const words = dish.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const script = LANG_SCRIPT[lang];
  return videos
    .map((v, i) => {
      const title = v.title || '';
      const t = title.toLowerCase();
      let s = -i * 0.1; // slight tiebreak toward original order
      if (/#?shorts\b/.test(t)) s += 4; // prefer short-form
      if (/\brecipe\b/.test(t)) s += 1;
      s += words.filter((w) => t.includes(w)).length; // dish-name match
      if (script) s += script.test(title) ? 6 : -3; // prefer the chosen language's script
      else if (ANY_INDIC.test(title)) s -= 1; // English: prefer Latin, Indic as fallback
      return { v, s };
    })
    .sort((a, b) => b.s - a.s)
    .map((x) => x.v);
}

/**
 * Get up to `count` real YouTube Shorts for a dish. Each result opens a single
 * Short (youtube.com/shorts/<id>), like tapping a Short on YouTube. Falls back
 * to an honest "shorts" search link only if scraping finds nothing.
 */
export async function getShortsForDish(dish, count = 3, lang) {
  const clean = String(dish || '').trim();
  const query = LANG_NAME[lang]
    ? `${clean} recipe shorts in ${LANG_NAME[lang]}`
    : `${clean} recipe shorts`;

  const shorts = await scrapeShorts(query, Math.max(count, 6));
  if (shorts.length) return rankShorts(shorts, clean, lang).slice(0, count);

  // Fallback: a single honest Shorts search link (never a fabricated video id).
  return [{ title: `${clean} recipe · shorts`, url: searchLink(`${clean} recipe shorts`), thumbnail: null, source: 'search' }];
}
