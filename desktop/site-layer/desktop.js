/* DoraPDF Desktop layer — loaded after the site's own scripts */
(function () {
  const D = window.doraDesktop || {};
  const open = (u) => (D.openExternal ? D.openExternal(u) : window.open(u, '_blank'));
  document.documentElement.classList.add('is-desktop');

  // ---------- links: tool pages open inside the app, website pages in the browser
  const CAT_PAGES = { '/pdf-tools/': 'pdf', '/image-tools/': 'image', '/ai-tools/': 'ai', '/design-tools/': 'design',
    '/developer-tools/': 'dev', '/text-tools/': 'text', '/business-tools/': 'business', '/calculators/': 'calc',
    '/fun-tools/': 'fun', '/all-tools/': 'all' };
  const toolIds = () => { try { return new Set([...TV.list].map((t) => t.id)); } catch (e) { return new Set(); } };
  function pickCategory(cat) {
    location.hash = 'tools';
    setTimeout(() => {
      try {
        const i = CATS.findIndex(([k]) => k === cat);
        const chip = document.querySelectorAll('#chips .chip')[i];
        if (chip) chip.click();
      } catch (e) {}
    }, 50);
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (!href || href[0] === '#' || /^(blob|data|javascript):/i.test(href)) return;
    if (a.hasAttribute('download')) return;
    if (/^(https?:|mailto:|tel:)/i.test(href)) { e.preventDefault(); open(href); return; }
    if (href[0] === '/') {
      e.preventDefault();
      const p = href.split(/[?#]/)[0];
      const id = p.replace(/^\/+|\/+$/g, '');
      if (toolIds().has(id)) { location.hash = 't-' + id; return; }
      if (CAT_PAGES[p]) { pickCategory(CAT_PAGES[p]); return; }
      if (p === '/' || p === '') { location.hash = 'top'; return; }
      open('https://dorapdf.com' + href);
    }
  }, true);

  // ---------- web tools run inside the app instead of the DoraPDF server
  if (typeof window.apiFetch === 'function' && D.web) {
    const serverFetch = window.apiFetch;
    window.apiFetch = async function (p, opt) {
      const u = new URL(p, 'https://api.dorapdf.com');
      if (['/pdf', '/shot', '/og'].includes(u.pathname)) {
        if (!navigator.onLine) throw new Error('This tool opens a live web page, so it needs an internet connection.');
        const r = await D.web(u.pathname, Object.fromEntries(u.searchParams));
        if (r.error) throw new Error(r.error);
        return new Response(r.data, { headers: { 'Content-Type': r.type } });
      }
      if (!navigator.onLine) throw new Error('This tool needs an internet connection.');
      return serverFetch(p, opt);
    };
  }

  // ---------- fix: the site's background remover calls compare(), which lives in another
  // code block of tools-image.js (fails on dorapdf.com too). Provide it globally.
  if (typeof window.compare !== 'function') {
    window.compare = function (before,after){/* before/after slider */const wrap=h('div',{style:'position:relative;margin-top:16px;border-radius:16px;overflow:hidden;border:1px solid var(--line);background:repeating-conic-gradient(#1a1520 0 25%,#120e17 0 50%) 0 0/20px 20px;user-select:none;touch-action:none'});
  const a=h('img',{src:after,style:'display:block;width:100%'});const bw=h('div',{style:'position:absolute;inset:0;width:50%;overflow:hidden;border-right:3px solid #fff;box-shadow:0 0 20px #ff2e88'});const b=h('img',{src:before,style:'display:block;height:100%;width:auto;max-width:none;image-rendering:auto'});bw.append(b);
  const lab=(t,s)=>h('span',{style:`position:absolute;top:12px;${s};padding:6px 12px;border-radius:99px;background:#000a;color:#fff;font-size:12px;font-weight:600`},t);
  const knob=h('div',{style:'position:absolute;top:50%;left:50%;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:linear-gradient(135deg,#ff2e88,#9b3cff);display:grid;place-items:center;color:#fff;font-weight:900;box-shadow:0 0 24px #ff2e88;pointer-events:none'},'⇆');
  wrap.append(a,bw,lab('Before','left:12px'),lab('After','right:12px'),knob);
  const set=x=>{const r=wrap.getBoundingClientRect();const p=Math.max(0,Math.min(1,(x-r.left)/r.width));bw.style.width=p*100+'%';knob.style.left=p*100+'%'};
  const fit=()=>{b.style.height=wrap.getBoundingClientRect().height+'px';b.style.width=wrap.getBoundingClientRect().width+'px'};a.onload=fit;addEventListener('resize',fit);
  let dn=false;wrap.onpointerdown=e=>{dn=true;wrap.setPointerCapture(e.pointerId);set(e.clientX)};wrap.onpointermove=e=>dn&&set(e.clientX);wrap.onpointerup=()=>dn=false;return wrap};
  }

  // ---------- no review prompts; clearer messages when something needs internet
  window.revAsk = function () {};
  if (typeof window.friendlyErr === 'function') {
    const base = window.friendlyErr;
    window.friendlyErr = function (e) {
      const m = (e && e.message) || '';
      if (m === 'DORA_LOAD' || /Failed to fetch|NetworkError|Load failed|^load https?:/i.test(m)) {
        return navigator.onLine
          ? 'Couldn’t load part of this tool. Please try again.'
          : 'This part of the tool isn’t on this computer yet. Connect to the internet once and try again — after that it works offline.';
      }
      return base(e);
    };
  }

  // ---------- window title without web-only features
  const fixTitle = () => {
    const t = document.title.replace(/\s*(&|and)\s*Assignment Helper/i, '').replace(/Free (Online )?File Tools/i, 'File Tools');
    if (t !== document.title) document.title = t;
  };
  fixTitle();
  new MutationObserver(fixTitle).observe(document.querySelector('title') || document.head, { childList: true, subtree: true, characterData: true });

  // ---------- wording for the desktop
  const swap = (sel, from, to) => document.querySelectorAll(sel).forEach((el) => {
    if (el.textContent.includes(from)) el.innerHTML = el.innerHTML.replace(from, to);
  });
  swap('p.lead', 'Everything runs inside your browser', 'Everything runs on your computer');
  swap('#footer p', 'Free online file tools and an AI assignment helper for students everywhere.', 'DoraPDF Desktop: 160+ file tools that work offline. Your files never leave your computer.');
  swap('.hero-sub p', 'or tap to pick one', 'or click to pick one');

  // ---------- online / offline pill in the nav
  const nr = document.querySelector('nav .nr');
  if (nr) {
    const pill = document.createElement('span');
    pill.className = 'dd-pill';
    pill.title = 'All file tools work without internet. Web-page tools (URL to PDF, screenshots, link shortener, currency rates, YouTube thumbnails) need internet.';
    const paint = () => {
      pill.classList.toggle('off', !navigator.onLine);
      pill.innerHTML = '<i></i>' + (navigator.onLine ? 'Desktop · Online' : 'Desktop · Offline mode');
    };
    paint(); addEventListener('online', paint); addEventListener('offline', paint);
    nr.prepend(pill);
  }

  // ---------- update check: one click "Update now" (Windows installer), download page elsewhere
  async function checkUpdate(manual) {
    if (!D.info) return;
    if (!navigator.onLine) { if (manual) alertBar('You are offline. Connect to the internet to check for updates.'); return; }
    try {
      const info = await D.info();
      const r = await fetch('https://dorapdf.com/desktop/latest.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      const j = await r.json();
      const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
        for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
      if (!j.version || !newer(j.version, info.version)) { if (manual) alertBar('✓ You have the latest version (' + info.version + ').'); return; }
      if (document.querySelector('.dd-update.upd')) return;
      const one = info.canUpdate && D.update && j.win && j.win.url;
      const bar = document.createElement('div');
      bar.className = 'dd-update upd';
      bar.innerHTML = `<span>✦ DoraPDF ${esc(j.version)} is ready${j.notes ? ': ' + esc(j.notes) : '.'}</span><button>${one ? 'Update now' : 'Download'}</button><button class="x" title="Later">✕</button>`;
      const txt = bar.children[0], btn = bar.children[1];
      btn.onclick = async () => {
        if (!one) { open(j.url || 'https://dorapdf.com/download/'); return; }
        btn.disabled = true; bar.children[2].hidden = true; txt.textContent = 'Downloading the update…';
        D.onUpdateProgress && D.onUpdateProgress((p) => {
          if (p.stage === 'download') txt.textContent = `Downloading the update… ${p.pct}%`;
          if (p.stage === 'install') txt.textContent = 'Installing… DoraPDF restarts in a moment.';
        });
        const res = await D.update();
        if (!res.ok) { txt.textContent = '⚠️ ' + (res.message || 'Update failed.'); btn.disabled = false; btn.textContent = 'Try again'; bar.children[2].hidden = false; }
      };
      bar.children[2].onclick = () => bar.remove();
      document.body.appendChild(bar);
    } catch (e) {}
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function alertBar(t) { const b = document.createElement('div'); b.className = 'dd-update'; b.innerHTML = '<span></span><button class="x">✕</button>'; b.children[0].textContent = t; b.children[1].onclick = () => b.remove(); document.body.appendChild(b); setTimeout(() => b.remove(), 5000); }
  window.__doraCheckUpdate = checkUpdate;
  setTimeout(checkUpdate, 4000);
  setInterval(checkUpdate, 6 * 3600 * 1000);

  // ---------- plan reminder (last 5 days)
  if (D.license) setTimeout(async () => {
    try {
      const s = await D.license.status();
      if (s.state !== 'ok' || s.daysLeft > 5) return;
      const bar = document.createElement('div');
      bar.className = 'dd-update';
      const when = new Date(s.paidUntil).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
      bar.innerHTML = `<span>⏳ Your DoraPDF plan is paid until ${when} (${Math.max(0, s.daysLeft)} day${s.daysLeft === 1 ? '' : 's'} left).</span><button>Renew now</button><button class="x" title="Later">✕</button>`;
      bar.children[1].onclick = () => open(s.renewUrl || s.buyUrl);
      bar.children[2].onclick = () => bar.remove();
      document.body.appendChild(bar);
    } catch (e) {}
  }, 2500);
})();
