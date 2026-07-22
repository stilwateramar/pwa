import express from 'express';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import 'dotenv/config';

// ---------------------------------------------------------------------------
// Shared portal backend for ALL Stilwater nutrition subdomains.
// Right now it does ONE job: capture each first-time visitor's name + phone
// (per site) into a Supabase table. It's built as a single multi-site backend
// so future links can reuse it — just add the site to KNOWN_SITES + CORS.
// ---------------------------------------------------------------------------

const app = express();
app.use(express.json({ limit: '1mb' }));

// The frontends live on Firebase Hosting (different origins), so allow them to
// call this backend. Add new sites here as more links go live.
const ALLOWED_ORIGINS = new Set([
  'https://sonikumari.stilwaterhealth.com',
  'https://sonipwa.web.app',
  'https://sonipwa.firebaseapp.com',
  'https://vegan.stilwaterhealth.com',
  'https://vegan-stilwater.web.app',
  'https://vegan-stilwater.firebaseapp.com',
  'https://sharan.stilwaterhealth.com',
  'https://sharan-stilwater.web.app',
  'https://sharan-stilwater.firebaseapp.com',
  'https://sonam.stilwaterhealth.com',
  'https://sonam-pwa.web.app',
  'https://sonam-pwa.firebaseapp.com',
  'https://bikram.stilwaterhealth.com',
  'https://bikramdemo.web.app',
  'https://bikramdemo.firebaseapp.com',
]);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    // X-Admin-Token carries the dashboard token on the PDF upload, where the
    // body is raw bytes and cannot hold it.
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Admin-Token');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Supabase: the service-role key stays server-side only (never in the frontend),
// so writes are trusted and validated here. Configured via env_secrets.yaml.
const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } })
    : null;

// Which links this backend serves. Add future subdomains here.
const KNOWN_SITES = new Set(['sonikumari', 'vegan', 'sharan', 'sonam', 'bikramdemo']);

app.get('/api/health', (_req, res) => {
  const stt = process.env.OPENAI_API_KEY ? 'openai:gpt-4o-transcribe' : process.env.OPENROUTER_API_KEY ? 'gemini' : 'none';
  res.json({ ok: true, db: Boolean(supabase), stt, sites: [...KNOWN_SITES] });
});

// Voice journaling: the app records a WAV and posts the raw bytes here; we
// transcribe it and return the text. Prefers OpenAI gpt-4o-transcribe (best
// accuracy); if no OpenAI key, falls back to Google Gemini via OpenRouter.
const OPENAI_KEY = process.env.OPENAI_API_KEY || '';
const OR_KEY = process.env.OPENROUTER_API_KEY || '';
const STT_MODEL = process.env.STT_MODEL || 'google/gemini-2.5-flash';

app.post('/api/transcribe', express.raw({ type: () => true, limit: '25mb' }), async (req, res) => {
  try {
    const audio = req.body;
    if (!audio || !audio.length) return res.status(400).json({ error: 'No audio received.' });
    const ct = String(req.headers['content-type'] || 'audio/wav').split(';')[0].trim();
    const lang = String(req.query.language || '').slice(0, 2);

    // --- Preferred: OpenAI gpt-4o-transcribe (best accuracy) ---
    if (OPENAI_KEY) {
      const ext = ct.includes('mp4') || ct.includes('m4a') || ct.includes('aac') ? 'm4a'
        : ct.includes('mpeg') || ct.includes('mp3') ? 'mp3'
        : ct.includes('ogg') ? 'ogg'
        : ct.includes('flac') ? 'flac'
        : ct.includes('webm') ? 'webm' : 'wav';
      const form = new FormData();
      form.append('file', new Blob([audio], { type: ct }), `audio.${ext}`);
      form.append('model', 'gpt-4o-transcribe');
      // No language param → auto-detect. gpt-4o-transcribe supports ~90+ languages
      // and transcribes whatever the speaker uses, in that language's own script.
      const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${OPENAI_KEY}` },
        body: form,
      });
      if (!r.ok) {
        const errTxt = await r.text().catch(() => '');
        console.error('OpenAI transcription failed:', r.status, errTxt.slice(0, 300));
        return res.status(502).json({ error: 'Transcription service error.' });
      }
      const data = await r.json();
      return res.json({ text: String(data.text || '').trim() });
    }

    // --- Fallback: Google Gemini via OpenRouter ---
    if (OR_KEY) {
      const format = ct.includes('wav') ? 'wav'
        : ct.includes('mp4') || ct.includes('m4a') || ct.includes('aac') ? 'm4a'
        : ct.includes('mpeg') || ct.includes('mp3') ? 'mp3'
        : ct.includes('ogg') ? 'ogg'
        : ct.includes('flac') ? 'flac' : 'wav';
      const scriptRule = 'Transcribe in the SAME language the speaker actually uses, written in that language\'s own standard script (e.g. English in Latin, Hindi in Devanagari, Tamil in Tamil script). Do not translate and do not transliterate into a different script.';
      const b64 = Buffer.from(audio).toString('base64');
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${OR_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: STT_MODEL, temperature: 0,
          messages: [{ role: 'user', content: [
            { type: 'text', text: 'Transcribe this audio exactly, word for word. ' + scriptRule + ' Return ONLY the transcription text.' },
            { type: 'input_audio', input_audio: { data: b64, format } },
          ] }],
        }),
      });
      if (!r.ok) {
        const errTxt = await r.text().catch(() => '');
        console.error('Gemini transcription failed:', r.status, errTxt.slice(0, 300));
        return res.status(502).json({ error: 'Transcription service error.' });
      }
      const data = await r.json();
      const c = data?.choices?.[0]?.message?.content;
      const text = typeof c === 'string' ? c : Array.isArray(c) ? c.map((p) => p?.text || '').join(' ') : '';
      return res.json({ text: text.trim() });
    }

    return res.status(500).json({ error: 'Transcription is not configured yet.' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Transcription failed.' });
  }
});

// First-visit capture: name + phone + which site they came from.
app.post('/api/register', async (req, res) => {
  try {
    if (!supabase) return res.status(500).json({ error: 'Database is not configured yet.' });

    const name = String(req.body?.name || '').trim();
    const phoneRaw = String(req.body?.phone || '').trim();
    const site = String(req.body?.site || '').trim();
    const phone = phoneRaw.replace(/[^\d+ ]/g, '').trim();

    if (name.length < 2) return res.status(400).json({ error: 'Please enter your name.' });
    if (phone.replace(/\D/g, '').length < 7) {
      return res.status(400).json({ error: 'Please enter a valid phone number.' });
    }
    if (!KNOWN_SITES.has(site)) return res.status(400).json({ error: 'Unknown site.' });

    const { data, error } = await supabase
      .from('members')
      .insert({ name, phone, site })
      .select('id')
      .single();
    if (error) {
      console.error('Supabase insert failed:', error);
      return res.status(500).json({ error: 'Could not save your details. Please try again.' });
    }
    res.json({ ok: true, memberId: data?.id || null });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Something went wrong.' });
  }
});

// ---------------------------------------------------------------------------
// Member profile — currently just the diet preference, used by the bikramdemo
// portal to gate recipes/videos/shorts per member. Stored on members.diet.
//
// DEGRADES SAFELY: if the `diet` column has not been added yet (see schema.sql),
// Supabase returns an "unknown column" error. We swallow it and report
// stored:false rather than 500, so the app keeps working on its local copy and
// starts persisting the moment the migration is run.
// ---------------------------------------------------------------------------
const DIETS = new Set(['plant', 'veg', 'nonveg']);

app.post('/api/profile', async (req, res) => {
  try {
    const memberId = String(req.body?.memberId || '').trim();
    const diet = String(req.body?.diet || '').trim().toLowerCase();
    if (!memberId) return res.status(400).json({ error: 'memberId is required.' });
    if (!DIETS.has(diet)) return res.status(400).json({ error: 'Unknown diet.' });
    if (!supabase) return res.json({ ok: true, stored: false });

    const { error } = await supabase.from('members').update({ diet }).eq('id', memberId);
    if (error) {
      console.error('profile save failed (has the diet column been added?):', error.message);
      return res.json({ ok: true, stored: false, diet });
    }
    res.json({ ok: true, stored: true, diet });
  } catch (e) {
    console.error(e);
    res.json({ ok: true, stored: false });
  }
});

app.post('/api/profile/get', async (req, res) => {
  try {
    const memberId = String(req.body?.memberId || '').trim();
    if (!memberId || !supabase) return res.json({ ok: true, diet: null });
    const { data, error } = await supabase.from('members').select('diet').eq('id', memberId).single();
    if (error) return res.json({ ok: true, diet: null });
    res.json({ ok: true, diet: data?.diet || null });
  } catch (e) {
    res.json({ ok: true, diet: null });
  }
});

// ---------------------------------------------------------------------------
// Per-member meal plans.
//
// The nutritionist uploads a PDF from her dashboard; we pull the text out of it,
// ask Claude to turn it into day-wise slots, and store both the structured plan
// and the original text. The member app then shows HER plan instead of the
// generic sheet, and grounds "give me something else" in that same text.
//
// The newest row for a member is their current plan; older rows stay as history.
// ---------------------------------------------------------------------------
const MEAL_PLAN_MODEL = process.env.MEAL_PLAN_MODEL || 'anthropic/claude-opus-4.8';

const PLAN_SHAPE = `{
  "title": "short plan name as printed, e.g. 'Weight Management · Week 3' (empty string if none)",
  "days": [
    {
      "day": "day label exactly as written, e.g. 'Monday' or 'Day 1'",
      "meals": [
        { "slot": "Breakfast", "time": "7:30 AM", "dish": "what to eat, exactly as written", "note": "the guidance line next to it, or empty string" }
      ]
    }
  ]
}`;

async function pdfToText(buf) {
  // pdf-parse's index.js reads a sample file on import under ESM; the lib entry
  // is the plain function.
  const mod = await import('pdf-parse/lib/pdf-parse.js');
  const pdf = mod.default || mod;
  const out = await pdf(buf);
  return String(out?.text || '').trim();
}

// Turn the PDF text into day-wise slots. Never invents food: the prompt is
// explicit that this is a transcription job, not a nutrition one.
async function parsePlanText(text) {
  if (!OR_KEY) throw Object.assign(new Error('Plan parsing is not configured.'), { status: 500 });
  const system = [
    "You convert a nutritionist's meal-plan document into structured JSON.",
    'This is a TRANSCRIPTION task, not a nutrition task. Rules:',
    '- Copy the foods, portions and timings EXACTLY as the document states them. Never invent, substitute, improve or add a meal.',
    '- Keep every day the document contains, in the order it lists them. If it has one day, return one day.',
    '- "time" is the clock time as printed (e.g. "7:30 AM", "12-2 pm"). If a row has no time, use an empty string.',
    '- "slot" is the meal label. Use the document\'s own label when there is one; otherwise infer a sensible one (Breakfast, Snack, Lunch, Dinner, Before Bed) from the time.',
    '- "note" is only for a guidance line that is already in the document (e.g. "no carbs after 8pm"). If there is none, use an empty string. Do not write your own advice.',
    '- If the document is not a meal plan at all, return {"title":"","days":[]}.',
    '',
    'Return ONLY valid JSON (no prose, no markdown fences) in exactly this shape:',
    PLAN_SHAPE,
  ].join('\n');

  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OR_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: MEAL_PLAN_MODEL,
      temperature: 0,
      max_tokens: 8000,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: `Here is the meal-plan document:\n\n${text.slice(0, 60000)}\n\nReturn the JSON.` },
      ],
    }),
  });
  if (!r.ok) {
    console.error('plan parse failed:', r.status, (await r.text()).slice(0, 300));
    throw Object.assign(new Error('Could not read that plan. Please try again.'), { status: 502 });
  }
  const data = await r.json();
  let raw = data?.choices?.[0]?.message?.content;
  if (Array.isArray(raw)) raw = raw.map((p) => p?.text || '').join('');
  raw = String(raw || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const first = Math.min(...['{', '['].map((c) => (raw.indexOf(c) === -1 ? Infinity : raw.indexOf(c))));
  if (Number.isFinite(first)) raw = raw.slice(first, Math.max(raw.lastIndexOf('}'), raw.lastIndexOf(']')) + 1);
  try {
    return JSON.parse(raw);
  } catch (_) {
    throw Object.assign(new Error('Could not read that plan. Please try again.'), { status: 502 });
  }
}

// Trust nothing the model returned: coerce to the exact shape the apps render.
function normalisePlan(parsed) {
  const str = (v) => (typeof v === 'string' ? v.trim() : '');
  const days = Array.isArray(parsed?.days) ? parsed.days : [];
  const clean = days
    .map((d) => ({
      day: str(d?.day) || 'Day',
      meals: (Array.isArray(d?.meals) ? d.meals : [])
        .map((m) => ({ slot: str(m?.slot), time: str(m?.time), dish: str(m?.dish), note: str(m?.note) }))
        .filter((m) => m.dish),
    }))
    .filter((d) => d.meals.length);
  return { title: str(parsed?.title), days: clean };
}

// Shared by both admin reads and the member read.
async function currentPlanFor(memberId) {
  const { data, error } = await supabase
    .from('meal_plans')
    .select('*')
    .eq('member_id', memberId)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) {
    console.error('meal_plans read failed (has the table been created?):', error.message);
    return null;
  }
  return data && data[0] ? data[0] : null;
}

// Admin upload. The body is the raw PDF, so memberId rides in the query string
// and the dashboard token in a header.
app.post('/api/admin/meal-plan/upload', express.raw({ type: () => true, limit: '20mb' }), async (req, res) => {
  try {
    const site = verifyToken(req.headers['x-admin-token'] || req.query.token);
    if (!site) return res.status(401).json({ error: 'Please log in again.' });
    if (!supabase) return res.status(500).json({ error: 'Database not configured.' });

    const memberId = String(req.query.memberId || '').trim();
    if (!memberId) return res.status(400).json({ error: 'No member selected.' });
    const fileName = String(req.query.fileName || 'plan.pdf').slice(0, 200);

    // The token proves "an admin for site X" — check the member is on that site
    // so one tenant cannot write a plan onto another tenant's member.
    const { data: member } = await supabase.from('members').select('id, site, name').eq('id', memberId).single();
    if (!member || member.site !== site) return res.status(404).json({ error: 'Member not found.' });

    const buf = req.body;
    if (!buf || !buf.length) return res.status(400).json({ error: 'No file received.' });

    let text = '';
    try {
      text = await pdfToText(buf);
    } catch (e) {
      console.error('pdf extract failed:', e.message);
      return res.status(422).json({ error: "That file could not be opened as a PDF." });
    }
    // An image-only (scanned/photographed) PDF yields almost no text. Say so
    // plainly rather than handing the model an empty document.
    if (text.replace(/\s/g, '').length < 100) {
      return res.status(422).json({
        error: 'This PDF has no selectable text — it looks like a scan or photo. Please upload a PDF exported from Word/Excel/Google Docs.',
      });
    }

    const plan = normalisePlan(await parsePlanText(text));
    if (!plan.days.length) {
      return res.status(422).json({ error: "No day-wise meals could be found in that PDF. Please check it's the right file." });
    }

    const { data: saved, error } = await supabase
      .from('meal_plans')
      .insert({ site, member_id: memberId, title: plan.title, plan, source_text: text.slice(0, 200000), file_name: fileName })
      .select('id, created_at')
      .single();
    if (error) {
      console.error('meal_plans insert failed (has the table been created?):', error.message);
      return res.status(500).json({ error: 'Could not save the plan. Has the meal_plans table been created?' });
    }

    res.json({ ok: true, id: saved.id, createdAt: saved.created_at, member: member.name, plan });
  } catch (e) {
    console.error(e);
    res.status(e.status || 500).json({ error: e.message || 'Upload failed.' });
  }
});

// Admin read — "View Current Plan".
app.post('/api/admin/meal-plan/get', async (req, res) => {
  try {
    const site = verifyToken(req.body?.token);
    if (!site) return res.status(401).json({ error: 'Please log in again.' });
    if (!supabase) return res.json({ ok: true, plan: null });
    const memberId = String(req.body?.memberId || '').trim();
    if (!memberId) return res.status(400).json({ error: 'No member selected.' });

    const row = await currentPlanFor(memberId);
    if (!row || row.site !== site) return res.json({ ok: true, plan: null });
    res.json({ ok: true, plan: row.plan, title: row.title, fileName: row.file_name, updatedAt: row.created_at });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not load the plan.' });
  }
});

// Member read. There is no member login, so the unguessable memberId plus a
// matching phone stands in for one — the same pair the gate already stores.
app.post('/api/member/meal-plan', async (req, res) => {
  try {
    if (!supabase) return res.json({ ok: true, plan: null });
    const memberId = String(req.body?.memberId || '').trim();
    const site = String(req.body?.site || '').trim();
    const phone = String(req.body?.phone || '').trim();
    if (!memberId || !site) return res.json({ ok: true, plan: null });

    const { data: member } = await supabase.from('members').select('id, site, phone').eq('id', memberId).single();
    if (!member || member.site !== site) return res.json({ ok: true, plan: null });
    if (phone && member.phone && phone !== member.phone) return res.json({ ok: true, plan: null });

    const row = await currentPlanFor(memberId);
    if (!row) return res.json({ ok: true, plan: null });
    // sourceText grounds the "something else" button in the AI backend.
    res.json({ ok: true, plan: row.plan, title: row.title, updatedAt: row.created_at, sourceText: String(row.source_text || '').slice(0, 12000) });
  } catch (e) {
    console.error(e);
    res.json({ ok: true, plan: null });
  }
});

// Analytics: log what a member does across every module. Fire-and-forget — this
// NEVER fails the client (even if the events table doesn't exist yet), so the
// apps keep working whether or not tracking succeeds.
app.post('/api/event', async (req, res) => {
  try {
    if (supabase) {
      const b = req.body || {};
      const type = String(b.type || '').trim();
      if (type) {
        await supabase.from('events').insert({
          member_id: b.memberId || null,
          name: b.name || null,
          phone: b.phone || null,
          site: String(b.site || '').trim() || null,
          type,
          detail: b.detail && typeof b.detail === 'object' ? b.detail : {},
        });
      }
    }
  } catch (e) {
    console.error('event insert failed:', e?.message || e);
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Owner / nutritionist dashboard — one login per link. Each site has its own
// username + password (set in env_secrets.yaml). On login we hand back a signed,
// expiring token; the data endpoint only returns a site's data for a valid token
// for THAT site. The Supabase service key never leaves the server.
// ---------------------------------------------------------------------------
const ADMIN_SECRET = process.env.ADMIN_TOKEN_SECRET || 'change-me-dev-secret';
const ADMINS = {
  sonikumari: { user: process.env.SONIKUMARI_ADMIN_USER || '', pass: process.env.SONIKUMARI_ADMIN_PASS || '' },
  vegan: { user: process.env.VEGAN_ADMIN_USER || '', pass: process.env.VEGAN_ADMIN_PASS || '' },
  sharan: { user: process.env.SHARAN_ADMIN_USER || '', pass: process.env.SHARAN_ADMIN_PASS || '' },
  sonam: { user: process.env.SONAM_ADMIN_USER || '', pass: process.env.SONAM_ADMIN_PASS || '' },
  bikramdemo: { user: process.env.BIKRAMDEMO_ADMIN_USER || '', pass: process.env.BIKRAMDEMO_ADMIN_PASS || '' },
};

function makeToken(site) {
  const exp = Date.now() + 8 * 60 * 60 * 1000; // 8 hours
  const payload = `${site}.${exp}`;
  const sig = crypto.createHmac('sha256', ADMIN_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}
function verifyToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [site, exp, sig] = parts;
  const expect = crypto.createHmac('sha256', ADMIN_SECRET).update(`${site}.${exp}`).digest('hex');
  if (sig.length !== expect.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expect))) return null;
  if (Date.now() > Number(exp)) return null;
  return site;
}
const safeEqual = (a, b) => {
  const ab = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
};

app.post('/api/admin/login', (req, res) => {
  const site = String(req.body?.site || '').trim();
  const user = String(req.body?.username || '').trim();
  const pass = String(req.body?.password || '');
  const a = ADMINS[site];
  if (!a || !a.user) return res.status(400).json({ error: 'Unknown site.' });
  if (!safeEqual(user, a.user) || !safeEqual(pass, a.pass)) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }
  res.json({ ok: true, token: makeToken(site), site });
});

app.post('/api/admin/data', async (req, res) => {
  const site = verifyToken(req.body?.token);
  if (!site) return res.status(401).json({ error: 'Please log in again.' });
  if (!supabase) return res.status(500).json({ error: 'Database not configured.' });
  try {
    const [members, events] = await Promise.all([
      supabase.from('members').select('*').eq('site', site).order('created_at', { ascending: false }),
      supabase.from('events').select('*').eq('site', site).order('created_at', { ascending: false }).limit(2000),
    ]);
    res.json({ site, members: members.data || [], events: events.data || [] });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not load data.' });
  }
});

const port = process.env.PORT || 8080;
app.listen(port, () => {
  console.log(`Portal backend on :${port} — Supabase ${supabase ? 'connected' : 'NOT configured'}`);
});
