// DoraPDF Desktop — Electron main process
// * Serves the DoraPDF site from app://dorapdf/ (bundled, no server needed)
// * Intercepts every https request: CDN libraries, OCR languages and AI models
//   are answered from the bundled offline mirror (or the user's cache), so the
//   tools keep working without internet.
// * Runs URL→PDF / website screenshot / Open Graph checks locally (no DoraPDF server).
const { app, BrowserWindow, protocol, net, session, shell, ipcMain, Menu,
        desktopCapturer, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { spawn } = require('node:child_process');
const os = require('node:os');
const license = require('./license');

const DEV = !app.isPackaged;
const RES = DEV ? __dirname : process.resourcesPath;
const SITE = path.join(RES, 'site');
const RECORD = process.env.DORA_RECORD === '1';
const BUNDLED = path.join(DEV ? __dirname : RES, 'offline');

if (process.platform === 'linux') app.commandLine.appendSwitch('enable-unsafe-webgpu');

protocol.registerSchemesAsPrivileged([{
  scheme: 'app',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true },
}]);

// ------------------------------------------------------------------ offline mirror
// Hosts whose files never change for a given URL (versioned CDN paths, model files).
const CACHE_FIRST = /(^|\.)(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com|huggingface\.co|hf\.co|xethub\.hf\.co|fonts\.googleapis\.com|fonts\.gstatic\.com|tessdata\.projectnaptha\.com|raw\.githubusercontent\.com)$/;
// Live data: use the network, fall back to the last saved copy when offline.
const NETWORK_FIRST = /(^|\.)(open\.er-api\.com)$/;
// Ads / analytics / sign-in / payments: not used in the desktop app.
const BLOCK = /(^|\.)(googlesyndication\.com|googletagmanager\.com|google-analytics\.com|doubleclick\.net|cloudflareinsights\.com|paddle\.com|accounts\.google\.com|adtrafficquality\.google)$/;

class Mirror {
  constructor(dir, writable) {
    this.dir = dir; this.writable = writable; this.timer = null;
    try { this.idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')); }
    catch { this.idx = {}; }
  }
  get(url) { return this.idx[url]; }
  file(e) { return path.join(this.dir, e.f); }
  put(url, entry, buf) {
    if (!this.writable) return;
    fs.mkdirSync(this.dir, { recursive: true });
    if (buf) {
      entry.f = crypto.createHash('sha1').update(url).digest('hex') + '.bin';
      fs.writeFileSync(path.join(this.dir, entry.f), buf);
    }
    this.idx[url] = entry;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 400);
  }
  flush() {
    if (!this.writable) return;
    fs.writeFileSync(path.join(this.dir, 'index.json'), JSON.stringify(this.idx));
  }
}

let bundled, userCache;
const keyOf = (u) => u.split('#')[0];

function fromEntry(m, e) {
  const headers = { 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' };
  if (e.l) return new Response(null, { status: e.s || 302, headers: { ...headers, location: e.l } });
  if (e.t) headers['content-type'] = e.t;
  const body = Readable.toWeb(fs.createReadStream(m.file(e)));
  return new Response(body, { status: 200, headers });
}
function lookup(url) {
  for (const m of RECORD ? [bundled] : [bundled, userCache]) { const e = m && m.get(url); if (e) return [m, e]; }
  return null;
}
const offlineError = () => new Response('offline', { status: 503, headers: { 'access-control-allow-origin': '*' } });

// Dev only: DORA_OFFLINE=1 simulates a computer with no internet.
const SIM_OFFLINE = DEV && process.env.DORA_OFFLINE === '1';
if (SIM_OFFLINE) {
  const real = net.fetch.bind(net);
  net.fetch = (input, init) => {
    const u = typeof input === 'string' ? input : input.url;
    if (/^https?:/i.test(u)) { console.log('[blocked-offline]', u.slice(0, 140)); return Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED')); }
    return real(input, init);
  };
  app.setPath('userData', path.join(app.getPath('temp'), 'dorapdf-offline-test'));
}

async function fetchAndStore(req, url, store) {
  const res = await net.fetch(req, { bypassCustomProtocolHandlers: true });
  if (!res.ok || req.method !== 'GET') return withCors(res);
  const buf = Buffer.from(await res.arrayBuffer());
  const type = res.headers.get('content-type') || '';
  const finalUrl = keyOf(res.url || url);
  store.put(finalUrl, { s: 200, t: type }, buf);
  if (finalUrl !== url) {
    store.put(url, { s: 302, l: finalUrl });
    return new Response(null, { status: 302, headers: { location: finalUrl, 'access-control-allow-origin': '*' } });
  }
  return new Response(buf, { status: 200, headers: { 'content-type': type, 'access-control-allow-origin': '*', 'cross-origin-resource-policy': 'cross-origin' } });
}

async function handleHttps(req) {
  const url = keyOf(req.url);
  let host = '';
  try { host = new URL(url).hostname; } catch { return offlineError(); }
  if (BLOCK.test(host) || (host === 'api.dorapdf.com' && /\/(hit|reviews|config|me)\b/.test(url))) {
    return new Response('', { status: 204, headers: { 'access-control-allow-origin': '*' } });
  }
  const store = RECORD ? bundled : userCache;

  if (NETWORK_FIRST.test(host)) {
    try { return await fetchAndStore(req, url, userCache); }
    catch { const hit = lookup(url); return hit ? fromEntry(...hit) : offlineError(); }
  }
  if (RECORD && !CACHE_FIRST.test(host)) console.log('[net-live]', req.method, url.slice(0, 160));
  if (req.method === 'GET' && CACHE_FIRST.test(host)) {
    const hit = lookup(url);
    if (hit) return fromEntry(...hit);
    try { return await fetchAndStore(req, url, store); }
    catch { return offlineError(); }
  }
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS', 'access-control-allow-headers': '*', 'access-control-max-age': '600' } });
  }
  try { return withCors(await net.fetch(req, { bypassCustomProtocolHandlers: true })); }
  catch { return offlineError(); }
}

// The page lives on app://dorapdf, so live responses get permissive CORS headers.
function withCors(res) {
  const h = new Headers(res.headers);
  h.set('access-control-allow-origin', '*');
  h.delete('content-encoding'); h.delete('content-length');
  const body = [101, 204, 205, 304].includes(res.status) ? null : res.body;
  return new Response(body, { status: res.status, statusText: res.statusText, headers: h });
}

// ------------------------------------------------------------------ app:// site
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain' };

const LICENSE_PAGE = path.join(__dirname, 'ui', 'license.html');
function handleApp(req) {
  const u = new URL(req.url);
  let rel = decodeURIComponent(u.pathname);
  if (rel.startsWith('/_license')) {
    return new Response(Readable.toWeb(fs.createReadStream(LICENSE_PAGE)), { headers: { 'content-type': MIME['.html'] } });
  }
  // Until the license is valid, only the activation page and icons are served.
  if (!licensed && !/^\/favicon/.test(rel)) return new Response('DoraPDF is not activated', { status: 403 });
  let file = path.normalize(path.join(SITE, rel));
  if (!file.startsWith(SITE)) return new Response('forbidden', { status: 403 });
  if (!path.extname(file) || !fs.existsSync(file)) {
    if (path.extname(file) && !rel.endsWith('/')) return new Response('not found', { status: 404 });
    file = path.join(SITE, 'index.html');
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)), {
    headers: { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' },
  });
}

// ------------------------------------------------------------------ local web tools
function cleanUrl(v) {
  v = String(v || '').trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  try { const u = new URL(v); return /^https?:$/.test(u.protocol) ? u.toString() : null; } catch { return null; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withPage(url, width, height, fn) {
  const win = new BrowserWindow({
    show: false, width, height, useContentSize: true,
    webPreferences: { offscreen: true, sandbox: true, partition: 'webtools', backgroundThrottling: false },
  });
  win.webContents.setAudioMuted(true);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  try {
    await Promise.race([
      win.loadURL(url),
      sleep(30000).then(() => { throw new Error('The page took too long to open.'); }),
    ]);
    await sleep(1500);
    return await fn(win);
  } finally { win.destroy(); }
}

async function og(url) {
  const r = await net.fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; DoraPDF-OG-Checker/1.0; +https://dorapdf.com)' }, redirect: 'follow' });
  const html = (await r.text()).slice(0, 600000);
  const final = r.url || url;
  const meta = {};
  const re = /<meta\s+[^>]*?(?:property|name)\s*=\s*["']([^"']+)["'][^>]*?content\s*=\s*["']([^"']*)["'][^>]*>|<meta\s+[^>]*?content\s*=\s*["']([^"']*)["'][^>]*?(?:property|name)\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let m;
  while ((m = re.exec(html))) { const k = (m[1] || m[4]).toLowerCase(); const v = m[2] ?? m[3]; if (!(k in meta)) meta[k] = v; }
  const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
  const icon = (html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]*href=["']([^"']+)["']/i) || [])[1] || '/favicon.ico';
  const abs = (x) => { try { return x ? new URL(x, final).toString() : ''; } catch { return ''; } };
  const dec = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
  return {
    url: final, status: r.status,
    title: dec(meta['og:title'] || meta['twitter:title'] || title),
    description: dec(meta['og:description'] || meta['twitter:description'] || meta['description']),
    image: abs(meta['og:image'] || meta['og:image:url'] || meta['twitter:image']),
    site: dec(meta['og:site_name'] || new URL(final).hostname),
    icon: abs(icon), card: meta['twitter:card'] || '',
    raw: Object.fromEntries(Object.entries(meta).filter(([k]) => /^(og:|twitter:|description$)/.test(k)).slice(0, 40)),
  };
}

async function webTool(kind, p) {
  const url = cleanUrl(p.url);
  if (!url) return { error: 'Enter a valid public web address' };
  try {
    if (kind === '/og') return { type: 'application/json', data: Buffer.from(JSON.stringify(await og(url))) };
    if (kind === '/shot') {
      const w = Math.min(1920, Math.max(320, +p.w || 1366));
      const h = Math.round(w * (w < 800 ? 2.1 : 0.62));
      const png = await withPage(url, w, h, async (win) => {
        if (p.full === '1') {
          const full = await win.webContents.executeJavaScript('Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0)');
          win.setContentSize(w, Math.min(16000, Math.max(h, full | 0)));
          await sleep(800);
        }
        return (await win.webContents.capturePage()).toPNG();
      });
      return { type: 'image/png', data: png };
    }
    if (kind === '/pdf') {
      const sizes = { a4: 'A4', a3: 'A3', a5: 'A5', letter: 'Letter', legal: 'Legal', tabloid: 'Tabloid' };
      const pdf = await withPage(url, 1280, 900, (win) => win.webContents.printToPDF({
        pageSize: sizes[String(p.size || 'a4').toLowerCase()] || 'A4', landscape: p.land === '1', printBackground: true,
      }));
      return { type: 'application/pdf', data: pdf };
    }
  } catch (e) {
    return { error: /ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|net::/.test(String(e.message))
      ? 'Could not open that page. Check the address and your internet connection.' : String(e.message || e) };
  }
  return { error: 'Unknown tool' };
}

// ------------------------------------------------------------------ window
let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1380, height: 880, minWidth: 900, minHeight: 600,
    backgroundColor: '#0b0710', title: 'DoraPDF', autoHideMenuBar: true, show: false,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  const me = win;
  win.once('ready-to-show', () => { if (!RECORD && !me.isDestroyed()) me.show(); });
  win.on('closed', () => { if (win === me) win = null; });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); }
  });
  win.loadURL(licensed ? 'app://dorapdf/' : 'app://dorapdf/_license/');
  return win;
}

// ------------------------------------------------------------------ license gate
let licensed = false;
const SKIP_LICENSE = RECORD || (DEV && (process.env.DORA_SKIP_LICENSE === '1' || (!!process.env.DORA_EXEC && process.env.DORA_TEST_LICENSE !== '1')));
function lock() {
  licensed = false;
  if (win && !win.isDestroyed() && !win.webContents.getURL().includes('/_license')) win.loadURL('app://dorapdf/_license/');
}
function unlock() {
  licensed = true;
  if (win && !win.isDestroyed() && win.webContents.getURL().includes('/_license')) win.loadURL('app://dorapdf/');
}
async function backgroundCheck() {
  if (SKIP_LICENSE) return;
  const s = await license.refresh();
  if (s.state !== 'ok') lock();
}
async function showLicenseDialog() {
  const s = license.status();
  const when = s.paidUntil ? new Date(s.paidUntil).toLocaleDateString() : '—';
  const detail = s.state === 'ok'
    ? `Key: ${s.key}\nPaid until: ${when} (${s.daysLeft} days left)\nAccount: ${s.email || '—'}\nComputer ID: ${s.device.slice(0, 8).toUpperCase()}\n\nWorks offline until the paid-until date. Renewals are picked up automatically when you are online.`
    : `Not active on this computer.\nComputer ID: ${s.device.slice(0, 8).toUpperCase()}`;
  const { response } = await dialog.showMessageBox(win, {
    type: 'info', title: 'DoraPDF license', message: s.state === 'ok' ? 'DoraPDF is active ✓' : 'DoraPDF is not active',
    detail, buttons: ['OK', 'Renew / manage', 'Deactivate this computer'], cancelId: 0, defaultId: 0,
  });
  if (response === 1 && win && !win.isDestroyed()) win.loadURL('app://dorapdf/_license/?renew=1');
  if (response === 2) {
    const c = await dialog.showMessageBox(win, { type: 'warning', buttons: ['Cancel', 'Deactivate'], cancelId: 0, defaultId: 0,
      title: 'Deactivate', message: 'Deactivate DoraPDF on this computer?',
      detail: 'This frees the key so you can use it on another computer. You can activate here again later with the same key.' });
    if (c.response === 1) { await license.deactivate(); lock(); }
  }
}

// ------------------------------------------------------------------ one-click update (Windows installer)
// Reads https://dorapdf.com/desktop/latest.json → { version, win: { url, sha256 } }, downloads the new
// installer, checks its SHA-256, runs it silently and restarts DoraPDF. Other systems open the download page.
let updating = false;
const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function runUpdate(sender) {
  const say = (o) => { try { if (!sender.isDestroyed()) sender.send('dora:update-progress', o); } catch (e) {} };
  if (updating) return { ok: false, message: 'The update is already downloading.' };
  updating = true;
  try {
    const j = await (await net.fetch('https://dorapdf.com/desktop/latest.json?t=' + Date.now(), { bypassCustomProtocolHandlers: true, cache: 'no-store' })).json();
    if (!j || !newer(j.version, app.getVersion())) { updating = false; return { ok: false, message: 'You already have the latest version.' }; }
    if (process.platform !== 'win32' || process.env.PORTABLE_EXECUTABLE_FILE || !j.win || !j.win.url || !j.win.sha256) {
      shell.openExternal(j.url || 'https://dorapdf.com/download/'); updating = false; return { ok: true, opened: true };
    }
    const r = await net.fetch(j.win.url, { bypassCustomProtocolHandlers: true, redirect: 'follow' });
    if (!r.ok || !r.body) throw new Error('Download failed (' + r.status + ')');
    const total = +r.headers.get('content-length') || 0;
    const dir = path.join(app.getPath('temp'), 'dorapdf-update'); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'DoraPDF-Setup-' + j.version + '.exe');
    const out = fs.createWriteStream(file), hash = crypto.createHash('sha256');
    let got = 0, last = 0;
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value); hash.update(buf); got += buf.length;
      if (!out.write(buf)) await new Promise((ok) => out.once('drain', ok));
      const pct = total ? Math.floor(got * 100 / total) : 0;
      if (pct !== last) { last = pct; say({ stage: 'download', pct }); }
    }
    await new Promise((ok, bad) => out.end((e) => (e ? bad(e) : ok())));
    if (hash.digest('hex') !== String(j.win.sha256).toLowerCase()) { try { fs.unlinkSync(file); } catch (e) {} throw new Error('The download was damaged. Please try again.'); }
    say({ stage: 'install' });
    // silent install over the current version, then start DoraPDF again
    const child = spawn(file, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
    setTimeout(() => app.quit(), 800);
    return { ok: true };
  } catch (e) {
    updating = false;
    return { ok: false, message: String(e.message || e) };
  }
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const tpl = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' }, { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { type: 'separator' },
      { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, ...(DEV ? [{ role: 'toggleDevTools' }] : [])] },
    { role: 'windowMenu' },
    { label: 'Help', submenu: [
      { label: 'DoraPDF website', click: () => shell.openExternal('https://dorapdf.com') },
      { label: 'License…', click: () => showLicenseDialog() },
      { label: 'Check for updates', click: () => { if (win && !win.isDestroyed()) win.webContents.executeJavaScript('window.__doraCheckUpdate && window.__doraCheckUpdate(true)').catch(() => {}); } },
      { label: 'About DoraPDF', click: () => dialog.showMessageBox(win, { type: 'info', title: 'DoraPDF',
        message: `DoraPDF Desktop ${app.getVersion()}`, detail: '160+ PDF, image and file tools.\nYour files never leave your computer.' }) },
    ] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

if (!RECORD && !app.requestSingleInstanceLock()) app.quit();
// Opening DoraPDF again while it runs: show the existing window, or make a new one if it was closed.
app.on('second-instance', () => {
  if (!app.isReady()) return;
  if (!win || win.isDestroyed()) { createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
});

app.whenReady().then(async () => {
  bundled = new Mirror(BUNDLED, RECORD);
  userCache = new Mirror(path.join(app.getPath('userData'), 'offline-cache'), true);

  protocol.handle('app', handleApp);
  const ses = session.defaultSession;
  ses.protocol.handle('https', handleHttps);

  ses.setPermissionRequestHandler((_wc, perm, cb) =>
    cb(['media', 'clipboard-read', 'clipboard-sanitized-write', 'display-capture', 'fullscreen', 'notifications'].includes(perm)));
  ses.setDisplayMediaRequestHandler((_req, cb) => {
    desktopCapturer.getSources({ types: ['screen'] })
      .then((s) => cb({ video: s[0], audio: process.platform === 'win32' ? 'loopback' : undefined }))
      .catch(() => cb({}));
  }, { useSystemPicker: true });
  ses.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ title: 'Save file', defaultPath: path.join(app.getPath('downloads'), item.getFilename()) });
  });

  ipcMain.handle('dora:web', (_e, kind, params) => webTool(kind, params || {}));
  ipcMain.handle('dora:open', (_e, url) => { if (/^(https?:\/\/|mailto:)/i.test(url)) shell.openExternal(url); });
  ipcMain.handle('dora:info', () => ({ version: app.getVersion(), platform: process.platform, canUpdate: process.platform === 'win32' && !process.env.PORTABLE_EXECUTABLE_FILE }));
  ipcMain.handle('dora:update', (e) => runUpdate(e.sender));
  ipcMain.handle('dora:lic:status', () => license.status());
  ipcMain.handle('dora:lic:activate', (_e, key) => license.activate(key));
  ipcMain.handle('dora:lic:refresh', () => license.refresh());
  ipcMain.handle('dora:lic:enter', () => { if (license.status().state === 'ok') unlock(); });
  ipcMain.handle('dora:lic:dialog', () => showLicenseDialog());
  ipcMain.handle('dora:lic:payinfo', () => license.payInfo());
  ipcMain.handle('dora:lic:buy', (_e, b) => license.buy(b || {}));
  ipcMain.handle('dora:lic:claim', (_e, id) => license.claimStatus(id));

  licensed = SKIP_LICENSE || license.status().state === 'ok';
  buildMenu();
  const w = createWindow();
  if (!SKIP_LICENSE) {
    setTimeout(backgroundCheck, 3000);                        // pick up renewals / revocations
    setInterval(backgroundCheck, 6 * 3600 * 1000);
    setInterval(() => { if (license.status().state !== 'ok') lock(); }, 30 * 60 * 1000);
  }

  // Dev test hook: DORA_EXEC=<js file> [DORA_SNAP=<png>] runs a script in the page, prints the result, quits.
  if (DEV && process.env.DORA_EXEC) {
    const code = fs.readFileSync(process.env.DORA_EXEC, 'utf8');
    w.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') console.log(`[page ${e.level}]`, e.message); });
    w.webContents.once('did-finish-load', async () => {
      await sleep(1500);
      try { console.log('EXEC RESULT ' + JSON.stringify(await w.webContents.executeJavaScript(code, true), null, 1)); }
      catch (e) { console.log('EXEC ERROR ' + e.message); }
      if (process.env.DORA_SNAP) fs.writeFileSync(process.env.DORA_SNAP, (await w.webContents.capturePage()).toPNG());
      userCache.flush(); app.quit();
    });
  }

  if (RECORD) {
    const warm = fs.readFileSync(path.join(__dirname, 'scripts', 'warmup-renderer.js'), 'utf8');
    w.webContents.on('console-message', (e) => console.log('[page]', e.message));
    w.webContents.once('did-finish-load', async () => {
      try {
        const report = await w.webContents.executeJavaScript(warm, true);
        console.log('WARMUP REPORT\n' + JSON.stringify(report, null, 2));
      } catch (e) { console.error('warmup failed', e); }
      bundled.flush();
      app.quit();
    });
  }
});

app.on('window-all-closed', () => {
  try { userCache && userCache.flush(); } catch (e) {}
  app.quit();
  // never leave a hidden DoraPDF running in the background (it would block the next start)
  setTimeout(() => app.exit(0), 2000).unref();
});
process.on('uncaughtException', (e) => { console.error('[main]', e); });
