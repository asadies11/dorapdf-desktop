// DoraPDF Desktop — license client (main process).
// The app stores a token signed by the DoraPDF server. The token says "this computer
// is paid until <date>", so the app works offline until then. When online it refreshes
// the token in the background (monthly renewals extend it automatically).
const { app, net } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const PUBLIC_KEY = require('./license-public-key.js');

const API = (!app.isPackaged && process.env.DORA_LICENSE_API) || 'https://api.dorapdf.com';
const BUY_URL = 'https://dorapdf.com/download/';
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const pubKey = crypto.createPublicKey({ key: Buffer.concat([SPKI_PREFIX, Buffer.from(PUBLIC_KEY, 'base64')]), format: 'der', type: 'spki' });
const file = () => path.join(app.getPath('userData'), 'license.json');

// ---------------------------------------------------------------- device id
function rawMachineId() {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { encoding: 'utf8', windowsHide: true });
      return (out.match(/MachineGuid\s+REG_SZ\s+(\S+)/) || [])[1];
    }
    if (process.platform === 'darwin') {
      const out = execFileSync('ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], { encoding: 'utf8' });
      return (out.match(/"IOPlatformUUID" = "([^"]+)"/) || [])[1];
    }
    for (const f of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
      if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim();
    }
  } catch {}
  return null;
}
let deviceCache;
function deviceId() {
  if (deviceCache) return deviceCache;
  const raw = rawMachineId() || (os.hostname() + '|' + os.userInfo().username + '|' + os.cpus()[0]?.model);
  deviceCache = crypto.createHash('sha256').update('dorapdf-desktop|' + raw).digest('hex').slice(0, 40);
  return deviceCache;
}

// ---------------------------------------------------------------- local state
function load() { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return {}; } }
function save(s) { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(s)); }

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [b, s] = token.split('.');
  const body = Buffer.from(b, 'base64url');
  if (!crypto.verify(null, body, pubKey, Buffer.from(s, 'base64url'))) return null;
  try { return JSON.parse(body.toString('utf8')); } catch { return null; }
}

// What the app should do right now, using only local data (works offline).
function status() {
  const s = load();
  const now = Math.floor(Date.now() / 1000);
  const base = { device: deviceId(), key: s.key || '', buyUrl: BUY_URL, renewUrl: s.renewUrl || BUY_URL };
  if (!s.key || !s.token) return { ...base, state: 'activate' };
  const p = verifyToken(s.token);
  if (!p || p.dev !== deviceId()) return { ...base, state: 'activate', message: 'Please activate DoraPDF on this computer.' };
  if (s.maxSeen && now < s.maxSeen - 86400) {
    return { ...base, state: 'clock', message: 'Your computer’s date looks wrong. Set the correct date and time, then reopen DoraPDF.' };
  }
  const info = { ...base, email: p.email, paidUntil: p.paid * 1000, expires: p.exp * 1000,
    daysLeft: Math.ceil((p.paid - now) / 86400) };
  if (now > p.exp) return { ...info, state: 'expired', message: 'Your DoraPDF plan has ended. Renew at dorapdf.com to keep using it.' };
  if (!s.maxSeen || now > s.maxSeen) { s.maxSeen = now; save(s); }
  return { ...info, state: 'ok' };
}

// ---------------------------------------------------------------- server calls
async function call(pathname, body) {
  let r;
  try {
    r = await net.fetch(API + pathname, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      bypassCustomProtocolHandlers: true,
    });
  } catch {
    return { error: 'offline', message: 'Could not reach DoraPDF. Check your internet connection and try again.' };
  }
  let j = {};
  try { j = await r.json(); } catch {}
  if (!r.ok) return { error: j.error || 'http_' + r.status, message: j.message || `Server error (${r.status}).`, renewUrl: j.renewUrl };
  return j;
}
const meta = () => ({ device: deviceId(), name: os.hostname(), platform: process.platform + '-' + process.arch, version: app.getVersion() });

async function activate(key) {
  key = String(key || '').trim().toUpperCase();
  const r = await call('/desktop/activate', { key, ...meta() });
  const s = load();
  if (r.renewUrl) s.renewUrl = r.renewUrl;
  if (r.token && verifyToken(r.token)) { Object.assign(s, { key, token: r.token, checked: Date.now() }); save(s); return { ok: true, ...status() }; }
  if (r.error === 'expired') { s.key = key; save(s); }
  return { ok: false, error: r.error, message: r.message || 'Activation failed.', renewUrl: r.renewUrl };
}

// Background refresh: picks up renewals, revocations and plan changes.
async function refresh() {
  const s = load();
  if (!s.key) return status();
  const r = await call('/desktop/refresh', { key: s.key, ...meta() });
  if (r.renewUrl) s.renewUrl = r.renewUrl;
  if (r.token && verifyToken(r.token)) { s.token = r.token; s.checked = Date.now(); }
  else if (['revoked', 'not_found', 'not_activated'].includes(r.error)) { delete s.token; s.lastError = r.message; }
  else if (r.error === 'expired') { s.lastError = r.message; }
  save(s);
  return { ...status(), serverMessage: r.error && r.error !== 'offline' ? r.message : undefined };
}

// ---------------------------------------------------------------- in-app purchase (NayaPay / Payoneer)
async function getJson(pathname) {
  try { const r = await net.fetch(API + pathname, { bypassCustomProtocolHandlers: true, cache: 'no-store' }); return await r.json(); }
  catch { return { error: 'offline', message: 'Could not reach DoraPDF. Check your internet connection and try again.' }; }
}
const payInfo = () => getJson('/app/pay-info?product=desktop');
async function buy(b) {
  const body = { product: 'desktop', email: String(b.email || ''), txn: String(b.txn || ''), method: b.method === 'payoneer' ? 'payoneer' : 'nayapay',
    shot: String(b.shot || ''), key: String(b.key || ''), ref: String(b.ref || ''), device: deviceId(), os: process.platform, model: os.hostname().slice(0, 40) + ' · ' + app.getVersion() };
  return call('/app/claim', body);
}
const claimStatus = (id) => getJson('/app/claim?id=' + encodeURIComponent(String(id || '')) + '&device=' + deviceId());

async function deactivate() {
  const s = load();
  if (s.key) await call('/desktop/deactivate', { key: s.key, device: deviceId() });
  save({ maxSeen: s.maxSeen });
  return status();
}

module.exports = { status, activate, refresh, deactivate, deviceId, BUY_URL, payInfo, buy, claimStatus };
