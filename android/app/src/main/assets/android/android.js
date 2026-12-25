/* DoraPDF Android — profile (Free / Max), offline pack, wording and update check.
   Loaded after the site's scripts and desktop/desktop.js. */
(function () {
  var D = window.doraAndroid;
  if (!D) return;
  var PRICE = { usd: 4.99, days: 90 };
  var per = function (d) { return d % 30 === 0 ? d / 30 + ' months' : d + ' days'; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var fmt = function (ms) { return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); };

  // ---------- wording for the phone
  var swap = function (sel, from, to) { document.querySelectorAll(sel).forEach(function (el) { if (el.innerHTML.indexOf(from) >= 0) el.innerHTML = el.innerHTML.replace(from, to); }); };
  swap('p.lead', 'Everything runs on your computer', 'Everything runs on your phone');
  swap('#footer p', 'DoraPDF Desktop: 160+ file tools that work offline. Your files never leave your computer.', 'DoraPDF for Android: 160+ file tools. Your files never leave your phone.');
  swap('.hero-sub p', 'or click to pick one', 'or tap to pick one');

  // ---------- plan badge in the nav (replaces the desktop online/offline pill)
  var st = D.status();
  var isMax = function () { return st.plan === 'max'; };
  var badge = document.createElement('button');
  badge.className = 'da-badge'; badge.type = 'button';
  var paintBadge = function () {
    var on = navigator.onLine;
    document.documentElement.classList.toggle('da-max', isMax());
    badge.classList.toggle('max', isMax());
    badge.innerHTML = isMax() ? '<i></i>Max' : '<i></i>Get Max'; badge.title = isMax() ? (on ? 'Max is on' : 'Max · offline') : 'Free version · tap to get Max';
  };
  var nr = document.querySelector('nav .nr');
  var pill = document.querySelector('.dd-pill'); if (pill) pill.remove();
  if (nr) nr.prepend(badge); else { badge.classList.add('float'); document.body.appendChild(badge); }
  paintBadge();
  addEventListener('online', paintBadge); addEventListener('offline', paintBadge);
  badge.onclick = function () { openSheet(); };

  var PAY = { nayapay: '03134768757 · Asad Masroor', pkr: 1399, payoneer: '', pyn: { pay: 'https://link.payoneer.com/Token?t=5963285F61D741868332039CA323DAC2&src=pl', usd: 20, days: 365, label: '12 months' } };
  fetch('https://api.dorapdf.com/app/pay-info', { cache: 'no-store' }).then(function (r) { return r.json(); })
    .then(function (j) { if (j && j.usd > 0) { PRICE = { usd: j.usd, days: j.days }; if (!j.pyn) j.pyn = PAY.pyn; PAY = j; if (sheet) render(); } }).catch(function () {});

  // ---------- profile sheet
  var sheet = null, packMsg = '';
  function openSheet() {
    st = D.status();
    sheet = document.createElement('div');
    sheet.className = 'da-sheet';
    sheet.innerHTML = '<div class="da-card" role="dialog" aria-label="Your DoraPDF plan"></div>';
    sheet.onclick = function (e) { if (e.target === sheet) closeSheet(); };
    document.body.appendChild(sheet);
    render();
    requestAnimationFrame(function () { sheet.classList.add('on'); });
  }
  function closeSheet() { if (!sheet) return; var s = sheet; sheet = null; s.classList.remove('on'); setTimeout(function () { s.remove(); }, 250); }
  window.__doraBack = function () { if (sheet) { closeSheet(); return true; } return false; };

  function render() {
    if (!sheet) return;
    var c = sheet.querySelector('.da-card'), p = '$' + PRICE.usd + ' / ' + per(PRICE.days);
    var head = '<div class="da-top"><b class="da-plan ' + (isMax() ? 'max' : '') + '">' + (isMax() ? 'Max' : 'Free') + '</b><button class="da-x" aria-label="Close">✕</button></div>';
    var body = '';
    if (isMax()) {
      var pk = D.packInfo();
      body += '<h3>Max is active ✓</h3><p>Offline tools, no ads.</p>' +
        '<div class="da-rows"><div><span>Paid until</span><b>' + fmt(st.paidUntil) + ' (' + Math.max(0, st.daysLeft) + ' days left)</b></div>' +
        '<div><span>Account</span><b>' + esc(st.email || '—') + '</b></div><div><span>Key</span><b class="mono">' + esc(st.key) + '</b></div></div>' +
        '<div class="da-pack"><b>Offline pack</b><p>' + (pk.complete ? '✓ Downloaded. Every tool works without internet.' : 'OCR languages, AI models and tool libraries (about 190 MB). Download once on Wi-Fi so every tool works offline. Tools you already used work offline too.') + '</p>' +
        (pk.complete ? '' : '<div class="da-bar"><i style="width:' + Math.round(100 * (pk.total - pk.missing) / Math.max(1, pk.total)) + '%"></i></div><div class="da-note">' + esc(packMsg || ((pk.total - pk.missing) + ' of ' + pk.total + ' files saved')) + '</div><button class="da-btn" id="daPack"' + (pk.running ? ' disabled' : '') + '>' + (pk.running ? 'Downloading…' : 'Download offline pack') + '</button>') + '</div>' +
        '<button class="da-btn g" id="daRenew">Renew · ' + p + '</button><button class="da-link" id="daOff">Turn off Max on this phone</button>';
    } else {
      var expired = st.state === 'expired';
      body += '<h3>' + (expired ? 'Your Max plan has ended' : 'Get Max') + '</h3>' +
        '<p>' + (expired ? 'Renew to use DoraPDF offline again, with no ads.' : 'Free works online with ads. <b>Max</b> works offline and has no ads.') + '</p>' +
        '<ul class="da-list"><li>All 160+ tools without internet</li><li>No ads</li><li>One key works on 2 Android devices</li></ul>' +
        '<button class="da-btn" id="daBuy">' + (expired ? 'Renew Max · ' : 'Get Max (No ads) · ') + p + '</button>' +
        '<div class="da-sep">Have a key?</div>' +
        '<input id="daKey" placeholder="DORA-XXXX-XXXX-XXXX-XXXX" maxlength="29" autocomplete="off" spellcheck="false" value="' + esc(st.key || '') + '">' +
        '<div class="da-msg" id="daMsg">' + esc(st.message && st.key ? st.message : '') + '</div>' +
        '<button class="da-btn g" id="daAct">Activate</button>';
    }
    if (pending()) body += '<div class="da-note da-pend" id="daPend"></div>';
    body += '<div class="da-foot">Device ID ' + esc((st.device || '').slice(0, 8).toUpperCase()) + ' · v' + esc(D.info().version) + ' · <a id="daHelp">help</a></div>';
    c.innerHTML = head + body;
    c.querySelector('.da-x').onclick = closeSheet;
    c.querySelector('#daHelp').onclick = function () { D.open('mailto:info@dorapdf.com?subject=DoraPDF%20Android&body=Device%20ID:%20' + (st.device || '')); };
    var q = function (id) { return c.querySelector('#' + id); };
    if (q('daBuy')) q('daBuy').onclick = function () { renderPay(st.state === 'expired' && st.key ? st.key : ''); };
    if (q('daRenew')) q('daRenew').onclick = function () { renderPay(st.key || ''); };
    var pend = pending();
    if (pend && q('daPend')) q('daPend').textContent = '⏳ Your payment approval is pending. After confirmation your license key is emailed to you and Max turns on here by itself.';
    if (q('daKey')) q('daKey').oninput = function (e) {
      var v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^DORA/, '').slice(0, 16);
      e.target.value = v ? 'DORA-' + v.match(/.{1,4}/g).join('-') : '';
    };
    if (q('daAct')) q('daAct').onclick = async function () {
      var k = q('daKey').value.trim(), m = q('daMsg'), b = q('daAct');
      if (k.replace(/[^A-Z0-9]/gi, '').length < 20) { m.textContent = 'Please enter the full key, like DORA-ABCD-EFGH-JKLM-NPQR.'; return; }
      if (!navigator.onLine) { m.textContent = 'Connect to the internet once to activate. After that Max works offline.'; return; }
      b.disabled = true; b.textContent = 'Activating…'; m.textContent = '';
      var r = await D.activate(k);
      if (r.ok) { m.className = 'da-msg ok'; m.textContent = 'Max is on ✓ Reloading…'; }
      else { b.disabled = false; b.textContent = 'Activate'; m.className = 'da-msg'; m.textContent = r.message || 'Activation failed.'; }
    };
    if (q('daOff')) q('daOff').onclick = async function () {
      if (!confirm('Turn off Max on this phone? This frees the key so you can use it on another device. Ads come back in the free mode.')) return;
      await D.deactivate();
    };
    if (q('daPack')) q('daPack').onclick = async function () {
      q('daPack').disabled = true; q('daPack').textContent = 'Downloading…';
      var r = await D.downloadPack();
      packMsg = r.ok ? '' : (r.message || 'Something went wrong. Tap to try again.');
      st = D.status(); render();
    };
  }
  window.__doraPack = function (done, total, note) {
    packMsg = 'Downloading ' + done + ' of ' + total + ' · ' + note;
    if (!sheet) return;
    var bar = sheet.querySelector('.da-bar i'), nt = sheet.querySelector('.da-note');
    if (bar) bar.style.width = Math.round(100 * done / Math.max(1, total)) + '%';
    if (nt) nt.textContent = packMsg;
  };

  // ---------- first launch in Max: suggest the offline pack once
  try {
    if (isMax() && !localStorage.getItem('daPackAsked') && !D.packInfo().complete) {
      localStorage.setItem('daPackAsked', '1');
      setTimeout(function () { window.__doraToast && window.__doraToast('Max is on. Download the offline pack so every tool works without internet.', [['Open', openSheet]]); }, 1500);
    }
  } catch (e) {}

  // ---------- in-app payment (NayaPay / Payoneer) → key emailed, Max turns on here by itself
  function pending() { try { return JSON.parse(localStorage.getItem('daClaim') || 'null'); } catch (e) { return null; } }
  function shrink(file) {
    return new Promise(function (ok) {
      var r = new FileReader();
      r.onload = function () { var i = new Image(); i.onload = function () { var k = Math.min(1, 1400 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', .8)); }; i.onerror = function () { ok(''); }; i.src = r.result; };
      r.readAsDataURL(file);
    });
  }
  function renderPay(renewKey) {
    if (!sheet) return;
    var c = sheet.querySelector('.da-card'), method = 'nayapay', shot = '';
    var email = ''; try { email = localStorage.getItem('daEmail') || ''; } catch (e) {}
    c.innerHTML = '<div class="da-top"><b class="da-plan max">Max</b><button class="da-x" aria-label="Close">✕</button></div>' +
      '<h3>' + (renewKey ? 'Renew Max' : 'Get Max') + ' · $' + esc(PRICE.usd) + '</h3><p>' + per(PRICE.days) + ' · offline tools, no ads, 2 Android devices. No new download: Max turns on in this app.</p>' +
      (PAY.pyn && PAY.pyn.pay ? '<div class="da-seg"><button class="on" data-m="nayapay">NayaPay (Pakistan)</button><button data-m="payoneer">Card / Payoneer</button></div>' : '') +
      '<ol class="da-steps" id="daStN"><li>Send <b>Rs ' + esc(PAY.pkr) + '</b> by NayaPay to <b class="mono">' + esc(PAY.nayapay) + '</b></li><li>Enter the transaction ID and attach the payment screenshot.</li><li>We confirm within a few hours. Max turns on here by itself and your key is emailed.</li></ol>' +
      '<ol class="da-steps" id="daStP" hidden><li>Card / Payoneer plan: <b>USD ' + esc(PAY.pyn.usd) + ' for ' + esc(PAY.pyn.label) + '</b> (Payoneer payments start at $20). Pay on the <a id="daPyn">secure payment page</a>.</li><li>Enter the payment reference and attach a screenshot.</li><li>We confirm within a few hours. Max turns on here by itself.</li></ol>' +
      '<input class="da-in" id="daEmail" type="email" placeholder="Your email (we send your key here)" value="' + esc(email) + '" autocomplete="email">' +
      '<input class="da-in" id="daTid" placeholder="NayaPay transaction ID (10 to 12 characters)" autocomplete="off">' +
      '<input type="file" id="daShotIn" accept="image/*" hidden><button class="da-btn g" id="daShot" type="button">📷 Attach payment screenshot</button>' +
      '<label class="da-chk"><input type="checkbox" id="daAgree"><span>I agree to the <a id="daTerms">Terms</a>. Max is for my own use on up to 2 Android devices. Payments are not refundable once the key is issued.</span></label>' +
      '<div class="da-msg" id="daPMsg"></div><button class="da-btn" id="daSend">Submit payment</button><button class="da-link" id="daBack">Back</button>';
    var q = function (id) { return c.querySelector('#' + id); };
    c.querySelector('.da-x').onclick = closeSheet;
    q('daBack').onclick = render;
    q('daTerms').onclick = function () { D.open('https://dorapdf.com/terms/'); };
    if (q('daPyn')) q('daPyn').onclick = function () { if (PAY.pyn && PAY.pyn.pay) D.open(PAY.pyn.pay); };
    c.querySelectorAll('.da-seg button').forEach(function (b) { b.onclick = function () {
      method = b.dataset.m; c.querySelectorAll('.da-seg button').forEach(function (x) { x.classList.toggle('on', x === b); });
      q('daStN').hidden = method !== 'nayapay'; q('daStP').hidden = method === 'nayapay';
      q('daTid').placeholder = method === 'nayapay' ? 'NayaPay transaction ID (10 to 12 characters)' : 'Payoneer payment ID / reference';
    }; });
    q('daShot').onclick = function () { q('daShotIn').click(); };
    q('daShotIn').onchange = async function (e) { var f = e.target.files[0]; if (!f) return; shot = await shrink(f); q('daShot').textContent = shot ? '✓ Screenshot attached' : '⚠️ Could not read that picture'; };
    q('daSend').onclick = async function () {
      var m = q('daPMsg'), b = q('daSend'), em = q('daEmail').value.trim(), tid = q('daTid').value.trim();
      m.className = 'da-msg';
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(em)) { m.textContent = 'Enter your email. Your key is sent there.'; return; }
      if (!tid) { m.textContent = 'Enter the transaction ID.'; return; }
      if (!shot) { m.textContent = 'Attach the payment screenshot.'; return; }
      if (!q('daAgree').checked) { m.textContent = 'Please tick the box to accept the terms.'; return; }
      if (!navigator.onLine) { m.textContent = 'Connect to the internet to send the payment details.'; return; }
      b.disabled = true; b.textContent = 'Sending…';
      try {
        var r = await fetch('https://api.dorapdf.com/app/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: em, txn: tid, method: method, shot: shot, device: D.status().device, key: renewKey || '', model: navigator.userAgent.slice(0, 60) }) });
        var j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.error || 'Could not send. Please try again.');
        try { localStorage.setItem('daEmail', em); localStorage.setItem('daClaim', JSON.stringify({ id: j.id, at: Date.now() })); } catch (e) {}
        c.innerHTML = '<div class="da-top"><b class="da-plan max">Max</b><button class="da-x" aria-label="Close">✕</button></div><h3>Payment approval pending</h3><p>' + esc(j.message || 'Payment received. Your payment approval is pending. After confirmation you will get your license key by email.') + '</p><button class="da-btn" id="daOk">OK</button>';
        c.querySelector('.da-x').onclick = closeSheet; c.querySelector('#daOk').onclick = closeSheet;
        startPoll();
      } catch (e) { b.disabled = false; b.textContent = 'Submit payment'; m.textContent = e.message; }
    };
  }

  var pollT = null;
  async function checkClaim() {
    var p = pending(); if (!p || !navigator.onLine) return;
    try {
      var r = await fetch('https://api.dorapdf.com/app/claim?id=' + encodeURIComponent(p.id) + '&device=' + encodeURIComponent(D.status().device), { cache: 'no-store' });
      if (r.status === 404) { localStorage.removeItem('daClaim'); return; }
      var j = await r.json();
      if (j.status === 'rejected') {
        localStorage.removeItem('daClaim');
        window.__doraToast && window.__doraToast('⚠️ We could not confirm your payment. Please email info@dorapdf.com with your transaction ID.');
      } else if (j.status === 'approved' && (j.key || j.renew)) {
        localStorage.removeItem('daClaim'); clearInterval(pollT);
        if (j.renew) { await D.refresh(); window.__doraToast && window.__doraToast('✓ Max renewed. Thank you!'); }
        else { var a = await D.activate(j.key); if (!a.ok) window.__doraToast && window.__doraToast('Your key is ' + j.key + '. ' + (a.message || '')); }
      }
    } catch (e) {}
  }
  function startPoll() { clearInterval(pollT); pollT = setInterval(checkClaim, 60000); }
  if (pending()) { setTimeout(checkClaim, 2500); startPoll(); }
  addEventListener('online', checkClaim);

  // ---------- favourites + recently used tools (where "No sign-up, no limits" is)
  var LS = function (k) { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (e) { return []; } };
  var SV = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var toolsById = function () { var m = {}; try { TV.list.forEach(function (t) { m[t.id] = t; }); } catch (e) {} return m; };
  function myTools() {
    var host = document.querySelector('.hero-cards .hcard'); if (!host) return;
    var T = toolsById(), fav = LS('daFav').filter(function (id) { return T[id]; }), rec = LS('daRecent').filter(function (id) { return T[id] && fav.indexOf(id) < 0; }).slice(0, 6);
    var box = document.getElementById('daMine');
    if (!fav.length && !rec.length) { if (box) box.remove(); host.style.display = ''; return; }
    if (!box) { box = document.createElement('div'); box.id = 'daMine'; box.className = 'hcard da-mine'; host.parentNode.insertBefore(box, host); }
    host.style.display = 'none';
    var chip = function (id, star) { return '<button class="da-chip" data-t="' + esc(id) + '">' + (star ? '★ ' : '') + esc(T[id].name) + '</button>'; };
    box.innerHTML = (fav.length ? '<div class="da-mh">★ Your favourite tools</div><div class="da-chips">' + fav.map(function (id) { return chip(id, true); }).join('') + '</div>' : '') +
      (rec.length ? '<div class="da-mh">🕘 Recently used</div><div class="da-chips">' + rec.map(function (id) { return chip(id); }).join('') + '</div>' : '') +
      (!fav.length ? '<div class="da-mhint">Tap ☆ on any tool to pin it here.</div>' : '') +
      '<a href="#tools" class="da-all">All 160+ tools ↗</a>';
    box.querySelectorAll('.da-chip').forEach(function (b) { b.onclick = function () { location.hash = 't-' + b.dataset.t; }; });
  }
  function starBtn() {
    var m = location.hash.match(/^#t-([a-z0-9-]+)$/); var old = document.getElementById('daStar');
    if (!m) { if (old) old.remove(); return; }
    var id = m[1], rec = LS('daRecent').filter(function (x) { return x !== id; }); rec.unshift(id); SV('daRecent', rec.slice(0, 12));
    var h = document.getElementById('tpTitle'); if (!h) return;
    if (!old) { old = document.createElement('button'); old.id = 'daStar'; old.type = 'button'; h.parentNode.insertBefore(old, h.nextSibling); }
    var paint = function () { var on = LS('daFav').indexOf(id) >= 0; old.className = 'da-star' + (on ? ' on' : ''); old.textContent = on ? '★ In your favourites' : '☆ Add to favourites'; };
    old.onclick = function () { var f = LS('daFav'), i = f.indexOf(id); if (i >= 0) f.splice(i, 1); else f.unshift(id); SV('daFav', f.slice(0, 12)); paint(); myTools(); };
    paint();
  }
  addEventListener('hashchange', function () { setTimeout(function () { starBtn(); myTools(); }, 50); });
  setTimeout(function () { starBtn(); myTools(); }, 300);

  // ---------- daily "app opened" ping for the owner's stats (device hash, plan, version; no files, no personal data)
  try {
    var pd = new Date().toISOString().slice(0, 10);
    if (navigator.onLine && localStorage.getItem('daPing') !== pd) {
      fetch('https://api.dorapdf.com/app/ping', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product: 'android', device: st.device, plan: isMax() ? 'max' : 'free', version: D.info().version }) })
        .then(function (r) { if (r.ok) localStorage.setItem('daPing', pd); }).catch(function () {});
    }
  } catch (e) {}

  // ---------- update check: tap Update → downloads inside the app → Android asks to install
  function checkUpdate(manual) {
    if (!navigator.onLine) return;
    fetch('https://dorapdf.com/android/latest.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.version) return;
      var a = j.version.split('.').map(Number), b = D.info().version.split('.').map(Number), newer = false;
      for (var i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) { newer = (a[i] || 0) > (b[i] || 0); break; } }
      if (!newer) { if (manual && window.__doraToast) window.__doraToast('✓ You have the latest version.'); return; }
      showUpdate(j);
    }).catch(function () {});
  }
  function showUpdate(j) {
    var old = document.getElementById('daUpd'); if (old) return;
    var bar = document.createElement('div'); bar.id = 'daUpd'; bar.className = 'da-upd';
    bar.innerHTML = '<span>✦ DoraPDF ' + esc(j.version) + ' is ready' + (j.notes ? ': ' + esc(j.notes) : '.') + '</span><button class="go">Update</button><button class="x" aria-label="Later">✕</button>';
    var txt = bar.children[0], go = bar.children[1];
    bar.children[2].onclick = function () { bar.remove(); };
    go.onclick = async function () {
      if (!D.canSelfUpdate() || !j.apk) { D.open(j.url || 'https://dorapdf.com/download/#android'); return; }
      go.disabled = true; txt.textContent = 'Downloading the update… 0%';
      var r = await D.installUpdate(j.apk, j.sha256);
      go.disabled = false;
      if (r.ok) { txt.textContent = 'Tap Install on the next screen. Your Max plan and favourites stay.'; go.textContent = 'Install'; }
      else { txt.textContent = '⚠️ ' + (r.message || 'Update failed.'); go.textContent = r.allow ? 'Update' : 'Try again'; }
    };
    document.body.appendChild(bar);
  }
  window.__doraUpd = function (pct) { var b = document.getElementById('daUpd'); if (b) b.children[0].textContent = 'Downloading the update… ' + pct + '%'; };
  setTimeout(checkUpdate, 5000);
  setInterval(checkUpdate, 6 * 3600 * 1000);
})();
