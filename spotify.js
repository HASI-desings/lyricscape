'use strict';
// Spotify auth (Authorization Code + PKCE, loopback redirect) and Web API calls. Runs in the main process only,
// so tokens never reach the renderer. There is no client secret anywhere in this app.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { makePkce, normalizeNowPlaying } = require('./core');

const PORT = 53682;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = ['user-read-currently-playing', 'user-read-playback-state', 'user-modify-playback-state'];
const ACCOUNTS = 'https://accounts.spotify.com';
const API = 'https://api.spotify.com/v1';
const DEFAULT_CLIENT_ID = '9986dc4ae17044bfb77e58903d154528';

let deps; // { app, shell, safeStorage, onStatus }
let tokens = null; // { access, refresh, expiresAt }
let pending = null; // { server, reject, timer }
let refreshing = null;
let revoked = false; // true after Spotify ended our access, so the UI can say so

const userFile = (n) => path.join(deps.app.getPath('userData'), n);

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function init(d) {
  deps = d;
  try {
    const f = userFile('tokens.bin');
    if (fs.existsSync(f) && deps.safeStorage.isEncryptionAvailable()) {
      tokens = JSON.parse(deps.safeStorage.decryptString(fs.readFileSync(f)));
    }
  } catch { tokens = null; }
}

function saveTokens() {
  try {
    if (!tokens) { fs.rmSync(userFile('tokens.bin'), { force: true }); return; }
    // If the OS keychain is unavailable we keep tokens in memory only, never as plain text.
    if (deps.safeStorage.isEncryptionAvailable()) {
      fs.writeFileSync(userFile('tokens.bin'), deps.safeStorage.encryptString(JSON.stringify(tokens)), { mode: 0o600 });
    }
  } catch { /* non-fatal */ }
}

function clientInfo() {
  const user = (readJson(userFile('config.json')) || {}).clientId;
  const built = (readJson(path.join(__dirname, 'build-config.json')) || {}).clientId;
  const env = process.env.SPOTIFY_CLIENT_ID;
  const id = (user || built || env || DEFAULT_CLIENT_ID).trim();
  return { id, source: user ? 'user' : built ? 'build' : env ? 'env' : 'default' };
}

function setClientId(id) {
  const clean = String(id || '').trim();
  if (clean && !/^[a-f0-9]{32}$/i.test(clean)) throw new Error('A Spotify Client ID is 32 letters and numbers.');
  fs.writeFileSync(userFile('config.json'), JSON.stringify({ clientId: clean }), { mode: 0o600 });
}

function status() {
  const c = clientInfo();
  return {
    state: !c.id ? 'nosetup' : pending ? 'connecting' : tokens ? 'connected' : revoked ? 'revoked' : 'disconnected',
    clientIdSource: c.source,
    redirectUri: REDIRECT_URI,
  };
}
const emit = () => deps.onStatus(status());

async function tokenRequest(params) {
  const res = await fetch(`${ACCOUNTS}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

function applyTokens(data, prevRefresh) {
  revoked = false;
  tokens = {
    access: data.access_token,
    refresh: data.refresh_token || prevRefresh,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
  saveTokens();
}

async function refresh() {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const { ok, data } = await tokenRequest({
        grant_type: 'refresh_token', refresh_token: tokens.refresh, client_id: clientInfo().id,
      });
      if (!ok) {
        if (data.error === 'invalid_grant' || data.error === 'invalid_client') { tokens = null; revoked = true; saveTokens(); emit(); return 'revoked'; }
        return 'error';
      }
      applyTokens(data, tokens.refresh);
      return 'ok';
    } catch { return 'network'; } finally { refreshing = null; }
  })();
  return refreshing;
}

function closePending(reason) {
  if (!pending) return;
  clearTimeout(pending.timer);
  try { pending.server.close(); } catch { /* ignore */ }
  const p = pending; pending = null;
  if (reason) p.reject(Object.assign(new Error(reason), { code: reason }));
}

function page(msg) {
  return `<!doctype html><meta charset="utf-8"><title>Lyricscape</title><body style="font:16px system-ui;background:#0b0a14;color:#eee;display:grid;place-items:center;height:100vh;margin:0"><p>${msg}</p>`;
}

function connect() {
  const { id } = clientInfo();
  if (!id) return Promise.reject(Object.assign(new Error('no_client_id'), { code: 'no_client_id' }));
  closePending('cancelled');
  const { verifier, challenge, state } = makePkce();
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
      if (u.pathname !== '/callback') { res.writeHead(404).end(); return; }
      const fail = (code, text) => { res.writeHead(200, { 'Content-Type': 'text/html' }).end(page(text)); closePending(code); };
      if (u.searchParams.get('error')) return fail('access_denied', 'Spotify access was not granted. You can close this tab.');
      if (u.searchParams.get('state') !== state) return fail('state_mismatch', 'Sign-in could not be verified. Close this tab and try again.');
      try {
        const { ok, data } = await tokenRequest({
          grant_type: 'authorization_code', code: u.searchParams.get('code'),
          redirect_uri: REDIRECT_URI, client_id: id, code_verifier: verifier,
        });
        if (!ok) return fail('token_exchange', 'Spotify rejected the sign-in. Check the Client ID and redirect URI, then try again.');
        applyTokens(data);
        res.writeHead(200, { 'Content-Type': 'text/html' }).end(page('Connected. You can close this tab and return to Lyricscape.'));
        const p = pending; pending = null; clearTimeout(p.timer); server.close();
        emit(); resolve(status());
      } catch { fail('network', 'Network error while signing in. Close this tab and try again.'); }
    });
    server.on('error', (e) => {
      pending = null;
      reject(Object.assign(new Error(e.code), { code: e.code === 'EADDRINUSE' ? 'port_in_use' : 'server_error' }));
    });
    server.listen(PORT, '127.0.0.1', () => {
      pending = { server, reject, timer: setTimeout(() => closePending('timeout'), 180000) };
      emit();
      const q = new URLSearchParams({
        client_id: id, response_type: 'code', redirect_uri: REDIRECT_URI,
        scope: SCOPES.join(' '), state, code_challenge_method: 'S256', code_challenge: challenge,
      });
      deps.shell.openExternal(`${ACCOUNTS}/authorize?${q}`);
    });
  }).finally(() => emit());
}

function cancel() { closePending('cancelled'); emit(); }
function disconnect() { closePending(); revoked = false; tokens = null; saveTokens(); emit(); }

/** Authenticated fetch with one refresh-and-retry on 401. Never throws. */
async function api(method, endpoint) {
  if (!tokens) return { ok: false, code: 'auth' };
  try {
    if (Date.now() > tokens.expiresAt - 60000) {
      const r = await refresh();
      if (r === 'revoked') return { ok: false, code: 'revoked' };
      if (r === 'network') return { ok: false, code: 'network' };
      if (r !== 'ok') return { ok: false, code: 'server' };
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(API + endpoint, {
        method, headers: { Authorization: `Bearer ${tokens.access}` }, signal: AbortSignal.timeout(10000),
      });
      if (res.status === 401 && attempt === 0) {
        const r = await refresh();
        if (r === 'revoked') return { ok: false, code: 'revoked' };
        if (r !== 'ok') return { ok: false, code: r === 'network' ? 'network' : 'server' };
        continue;
      }
      if (res.status === 429) return { ok: false, code: 'rate_limited', retryAfter: Number(res.headers.get('retry-after')) || 5 };
      if (res.status === 204) return { ok: true, status: 204 };
      if (res.status === 401) return { ok: false, code: 'auth' };
      if (res.status === 403) return { ok: false, code: 'forbidden' };
      if (res.status === 404) return { ok: false, code: 'no_device' };
      if (!res.ok) return { ok: false, code: 'server', status: res.status };
      const text = await res.text();
      return { ok: true, status: res.status, data: text ? JSON.parse(text) : null };
    }
  } catch { return { ok: false, code: 'network' }; }
  return { ok: false, code: 'server' };
}

async function now() {
  const r = await api('GET', '/me/player/currently-playing?additional_types=episode');
  if (!r.ok) return { state: 'error', code: r.code, retryAfter: r.retryAfter };
  if (r.status === 204 || !r.data) return { state: 'idle' };
  if (r.data.currently_playing_type === 'ad') return { state: 'ad' };
  const np = normalizeNowPlaying(r.data);
  return np ? { state: 'ok', ...np } : { state: 'idle' };
}

async function control(cmd) {
  const map = {
    next: ['POST', '/me/player/next'], previous: ['POST', '/me/player/previous'],
    play: ['PUT', '/me/player/play'], pause: ['PUT', '/me/player/pause'],
  };
  if (!map[cmd]) return { ok: false, code: 'bad_command' };
  const r = await api(...map[cmd]);
  // 403 on these endpoints means the account is not Premium (or the action is restricted).
  return r.ok ? { ok: true } : { ok: false, code: r.code === 'forbidden' ? 'premium_required' : r.code };
}

module.exports = { init, status, connect, cancel, disconnect, now, control, setClientId, REDIRECT_URI };
