/* First-visit gate + analytics tracker.
   - The visitor MUST enter name + phone before using the app (saved once per
     device, sent to the shared portal backend → Supabase `members`).
   - window.portalTrack(type, detail) logs every action to Supabase `events`,
     tied to that member — powers the future analytics dashboard.
   Set window.PORTAL_SITE before loading this file. */
(function () {
  const SITE = window.PORTAL_SITE || 'sonikumari';
  const PORTAL_API = 'https://portal-dot-stilwater01.appspot.com';
  const KEY = 'portal_registered_v1';

  // Persist the registration in BOTH localStorage and a 1-year cookie, so a user
  // who already filled name+phone is not asked again — it survives new deploys
  // and most cache-clears (cookies aren't wiped by "empty cache / hard reload").
  function getCookie(name) {
    try {
      const c = document.cookie.split('; ').find((x) => x.indexOf(name + '=') === 0);
      return c ? decodeURIComponent(c.slice(name.length + 1)) : '';
    } catch (_) { return ''; }
  }
  function saveIdentity(obj) {
    const json = JSON.stringify(obj);
    try { localStorage.setItem(KEY, json); } catch (_) {}
    try { document.cookie = KEY + '=' + encodeURIComponent(json) + '; max-age=' + 60 * 60 * 24 * 365 + '; path=/; SameSite=Lax'; } catch (_) {}
  }
  function identity() {
    try { const ls = localStorage.getItem(KEY); if (ls) return JSON.parse(ls); } catch (_) {}
    try { const ck = getCookie(KEY); if (ck) return JSON.parse(ck); } catch (_) {}
    return {};
  }

  // Global tracker — fire-and-forget, never throws, never blocks the UI.
  window.portalTrack = function (type, detail) {
    try {
      const id = identity();
      const body = JSON.stringify({
        memberId: id.memberId || null,
        name: id.name || null,
        phone: id.phone || null,
        site: SITE,
        type: String(type || ''),
        detail: detail || {},
      });
      fetch(PORTAL_API + '/api/event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
    } catch (_) {}
  };

  // Log which module/box the user taps (nav tabs + home cards carry data-tab / data-goto).
  document.addEventListener('click', function (e) {
    const el = e.target && e.target.closest && e.target.closest('[data-tab],[data-goto]');
    if (!el) return;
    const mod = el.getAttribute('data-tab') || el.getAttribute('data-goto');
    if (mod) window.portalTrack('open_module', { module: mod });
  }, true);

  // ---- The forced gate — only shown until the visitor registers ----
  const known = identity();
  if (known && (known.memberId || known.name)) {
    saveIdentity(known); // re-sync both stores in case one was cleared
    return;
  }

  const style = document.createElement('style');
  style.textContent = `
    #portalGate{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;
      justify-content:center;padding:20px;background:rgba(22,53,44,.72);
      backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);font-family:inherit;}
    #portalGate .pg-card{width:100%;max-width:400px;background:#fcfaf4;color:#16352c;
      border-radius:22px;padding:28px 24px;box-shadow:0 24px 60px rgba(0,0,0,.35);animation:pgIn .25s ease;}
    @keyframes pgIn{from{transform:translateY(12px);opacity:0}to{transform:none;opacity:1}}
    #portalGate h2{margin:0 0 6px;font-size:1.5rem;line-height:1.2;color:#16352c;}
    #portalGate p.pg-sub{margin:0 0 20px;font-size:.95rem;color:#6e8560;line-height:1.4;}
    #portalGate label{display:block;font-size:.8rem;font-weight:600;letter-spacing:.02em;
      text-transform:uppercase;color:#6e8560;margin:0 0 6px;}
    #portalGate .pg-field{margin-bottom:16px;}
    #portalGate input{width:100%;box-sizing:border-box;padding:13px 14px;font-size:1rem;
      border:1.5px solid #e4ddcc;border-radius:12px;background:#fff;color:#16352c;outline:none;transition:border-color .15s;}
    #portalGate input:focus{border-color:#16352c;}
    #portalGate button{width:100%;padding:14px;font-size:1rem;font-weight:600;color:#fff;
      background:#16352c;border:none;border-radius:12px;cursor:pointer;margin-top:4px;transition:opacity .15s;}
    #portalGate button:disabled{opacity:.6;cursor:default;}
    #portalGate .pg-err{color:#b23b3b;font-size:.85rem;min-height:1.1em;margin:2px 0 8px;}
    #portalGate .pg-fine{margin:14px 0 0;font-size:.72rem;color:#6e8560;text-align:center;}
  `;
  document.head.appendChild(style);

  const gate = document.createElement('div');
  gate.id = 'portalGate';
  gate.innerHTML = `
    <form class="pg-card" novalidate>
      <h2>Welcome 👋</h2>
      <p class="pg-sub">Please tell us who you are to continue to your health portal.</p>
      <div class="pg-field">
        <label for="pgName">Your name</label>
        <input id="pgName" type="text" autocomplete="name" placeholder="e.g. Priya Sharma" />
      </div>
      <div class="pg-field">
        <label for="pgPhone">Phone number</label>
        <input id="pgPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="e.g. +91 98765 43210" />
      </div>
      <div class="pg-err" id="pgErr"></div>
      <button type="submit" id="pgSubmit">Continue</button>
      <p class="pg-fine">We use this only to personalise your plan. It stays private.</p>
    </form>`;
  document.body.appendChild(gate);
  document.body.style.overflow = 'hidden';

  const q = (id) => gate.querySelector(id);
  const form = q('form');
  const nameEl = q('#pgName');
  const phoneEl = q('#pgPhone');
  const errEl = q('#pgErr');
  const btn = q('#pgSubmit');

  setTimeout(() => nameEl.focus(), 150);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = nameEl.value.trim();
    const phone = phoneEl.value.trim();
    errEl.textContent = '';

    if (name.length < 2) { errEl.textContent = 'Please enter your name.'; nameEl.focus(); return; }
    if (phone.replace(/\D/g, '').length < 7) { errEl.textContent = 'Please enter a valid phone number.'; phoneEl.focus(); return; }

    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      const res = await fetch(PORTAL_API + '/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, phone, site: SITE }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save. Please try again.');
      saveIdentity({ memberId: data.memberId || null, name, phone, at: Date.now() });
      window.portalTrack('register', {});
      gate.remove();
      document.body.style.overflow = '';
    } catch (err) {
      errEl.textContent = err.message || 'Could not save. Please try again.';
      btn.disabled = false;
      btn.textContent = 'Continue';
    }
  });
})();
