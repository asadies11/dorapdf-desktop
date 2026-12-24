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
    badge.classList.toggle('max', isMax());
    badge.innerHTML = isMax() ? '<i></i>Max' + (on ? '' : ' · Offline') : '<i></i>Free · Get Max';
  };
  var nr = document.querySelector('nav .nr');
  var pill = document.querySelector('.dd-pill'); if (pill) pill.remove();
  if (nr) nr.prepend(badge); else { badge.classList.add('float'); document.body.appendChild(badge); }
  paintBadge();
  addEventListener('online', paintBadge); addEventListener('offline', paintBadge);
  badge.onclick = function () { openSheet(); };

  fetch('https://api.dorapdf.com/desktop/pricing', { cache: 'no-store' }).then(function (r) { return r.json(); })
    .then(function (j) { if (j.android && j.android.usd > 0) { PRICE = j.android; if (sheet) render(); } }).catch(function () {});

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
        '<button class="da-btn" id="daBuy">' + (expired ? 'Renew Max · ' : 'Get Max · ') + p + '</button>' +
        '<div class="da-sep">Have a key?</div>' +
        '<input id="daKey" placeholder="DORA-XXXX-XXXX-XXXX-XXXX" maxlength="29" autocomplete="off" spellcheck="false" value="' + esc(st.key || '') + '">' +
        '<div class="da-msg" id="daMsg">' + esc(st.message && st.key ? st.message : '') + '</div>' +
        '<button class="da-btn g" id="daAct">Activate</button>';
    }
    body += '<div class="da-foot">Device ID ' + esc((st.device || '').slice(0, 8).toUpperCase()) + ' · v' + esc(D.info().version) + ' · <a id="daHelp">help</a></div>';
    c.innerHTML = head + body;
    c.querySelector('.da-x').onclick = closeSheet;
    c.querySelector('#daHelp').onclick = function () { D.open('mailto:info@dorapdf.com?subject=DoraPDF%20Android&body=Device%20ID:%20' + (st.device || '')); };
    var q = function (id) { return c.querySelector('#' + id); };
    if (q('daBuy')) q('daBuy').onclick = function () { D.open(st.state === 'expired' && st.renewUrl ? st.renewUrl : 'https://dorapdf.com/download/#android'); };
    if (q('daRenew')) q('daRenew').onclick = function () { D.open(st.renewUrl || 'https://dorapdf.com/download/#android'); };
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

  // ---------- update check
  setTimeout(function () {
    if (!navigator.onLine) return;
    fetch('https://dorapdf.com/android/latest.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.version) return;
      var a = j.version.split('.').map(Number), b = D.info().version.split('.').map(Number), newer = false;
      for (var i = 0; i < 3; i++) { if ((a[i] || 0) !== (b[i] || 0)) { newer = (a[i] || 0) > (b[i] || 0); break; } }
      if (newer && window.__doraToast) window.__doraToast('A new DoraPDF version (' + j.version + ') is ready.', [['Update', function () { D.open(j.url || 'https://dorapdf.com/download/#android'); }]]);
    }).catch(function () {});
  }, 5000);
})();
