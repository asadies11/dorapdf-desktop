/* DoraPDF Android — runs before the site's scripts.
   Gives the site's desktop layer (desktop/desktop.js) the same window.doraDesktop API it uses
   in the desktop app, and makes file downloads save to Downloads/DoraPDF. */
(function () {
  var A = window.DoraAndroid;
  if (!A) return;
  document.documentElement.classList.add('is-android');

  var cbs = {}, n = 0;
  window.__doraCb = function (id, json) {
    var f = cbs[id]; delete cbs[id];
    if (f) { try { f(JSON.parse(json)); } catch (e) { f({}); } }
  };
  function call(method /*, args... */) {
    var args = [].slice.call(arguments, 1);
    return new Promise(function (ok) { var id = 'c' + (++n); cbs[id] = ok; A[method].apply(A, args.concat([id])); });
  }
  var parse = function (s) { try { return JSON.parse(s); } catch (e) { return {}; } };

  window.doraAndroid = {
    status: function () { return parse(A.status()); },
    activate: function (k) { return call('activate', k); },
    refresh: function () { return call('refresh'); },
    deactivate: function () { return call('deactivate'); },
    packInfo: function () { return parse(A.packInfo()); },
    downloadPack: function () { return call('downloadPack'); },
    online: function () { return A.online(); },
    info: function () { return parse(A.info()); },
    open: function (u) { A.openExternal(u); },
    canSelfUpdate: function () { return !!(A.canSelfUpdate && A.canSelfUpdate()); },
    installUpdate: function (url, sha) { return call('installUpdate', url, sha || ''); },
  };

  // Same shape as the desktop app's API, minus info() (Android does its own update check).
  window.doraDesktop = {
    isDesktop: true,
    openExternal: function (u) { A.openExternal(u); return Promise.resolve(); },
    license: {
      status: function () { return Promise.resolve(window.doraAndroid.status()); },
      refresh: function () { return window.doraAndroid.refresh(); },
      open: function (u) { A.openExternal(u); return Promise.resolve(); },
    },
  };

  // ---------- downloads: blob:/data: links are saved through the app
  function toast(html, actions) {
    var old = document.getElementById('da-toast'); if (old) old.remove();
    var t = document.createElement('div'); t.id = 'da-toast'; t.innerHTML = '<span>' + html + '</span>';
    (actions || []).forEach(function (a) { var b = document.createElement('button'); b.textContent = a[0]; b.onclick = function () { a[1](); t.remove(); }; t.appendChild(b); });
    (document.body || document.documentElement).appendChild(t);
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 400); }, 6000);
  }
  window.__doraToast = toast;

  async function save(href, name) {
    try {
      toast('Saving ' + (name || 'file') + '…');
      var blob = await (await fetch(href)).blob();
      if (!/\.[a-z0-9]{2,5}$/i.test(name || '')) { var ext = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'application/zip': 'zip', 'text/plain': 'txt', 'text/csv': 'csv', 'application/json': 'json', 'audio/webm': 'webm', 'video/webm': 'webm', 'audio/mpeg': 'mp3', 'video/mp4': 'mp4', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx' }[(blob.type || '').split(';')[0]]; if (ext) name = (name || 'dorapdf-file') + '.' + ext; }
      var id = A.saveBegin(name || 'dorapdf-file', blob.type || '');
      var CH = 1536 * 1024;
      for (var i = 0; i < blob.size || i === 0; i += CH) {
        var part = blob.slice(i, i + CH);
        var b64 = await new Promise(function (ok, bad) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.onerror = bad; r.readAsDataURL(part); });
        if (!A.saveChunk(id, b64)) throw new Error('write failed');
        if (blob.size === 0) break;
      }
      var res = parse(A.saveEnd(id));
      if (!res.ok) throw new Error(res.message || 'save failed');
      toast('✓ Saved to <b>' + res.where + '</b>', [['Open', function () { A.openSaved(res.id); }], ['Share', function () { A.shareSaved(res.id); }]]);
    } catch (e) {
      toast('⚠️ Could not save the file. Please try again.');
    }
  }
  var nameOf = function (a) {
    var n = a.getAttribute('download');
    if (n) return n;
    try { return decodeURIComponent(new URL(a.href).pathname.split('/').pop()) || 'dorapdf-file'; } catch (e) { return 'dorapdf-file'; }
  };
  var isLocal = function (h) { return /^(blob|data):/i.test(h || ''); };
  var origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute('download') && isLocal(this.href)) { save(this.href, nameOf(this)); return; }
    return origClick.call(this);
  };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (a && a.hasAttribute('download') && isLocal(a.href)) { e.preventDefault(); e.stopImmediatePropagation(); save(a.href, nameOf(a)); }
  }, true);
  // window.open(blob) is used by a few tools to "open" a result: save it instead
  var origOpen = window.open;
  window.open = function (u) {
    if (isLocal(u)) { save(u, 'dorapdf-file'); return null; }
    if (/^https?:/i.test(u || '')) { A.openExternal(u); return null; }
    return origOpen.apply(window, arguments);
  };
})();
