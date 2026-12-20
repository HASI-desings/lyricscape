'use strict';
(() => {
  const api = window.lyricscape;
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const store = {
    get: (k, d) => { try { const v = localStorage.getItem('lsc.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set: (k, v) => { try { localStorage.setItem('lsc.' + k, JSON.stringify(v)); } catch { /* ignore */ } },
  };

  const FONTS = [
    ['Modern', '"Avenir Next","SF Pro Display","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif'],
    ['Editorial', '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif'],
    ['Rounded', 'ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold","Nirmala UI",system-ui,sans-serif'],
    ['Condensed', '"Avenir Next Condensed","Arial Narrow","Bahnschrift","Roboto Condensed",sans-serif'],
    ['Mono', 'ui-monospace,"SF Mono","Cascadia Code",Consolas,monospace'],
  ];
  const PALETTES = {
    aurora: { name: 'Aurora', c1: '#ff7a59', c2: '#b04bff', c3: '#3bc9ff', bg1: '#0b0a14', bg2: '#15102b' },
    ember: { name: 'Ember', c1: '#ffb347', c2: '#ff4d4d', c3: '#ff2e93', bg1: '#120706', bg2: '#2a0f0c' },
    tide: { name: 'Tide', c1: '#37e2d5', c2: '#2d7bff', c3: '#8ee3ff', bg1: '#040c14', bg2: '#08233a' },
    orchid: { name: 'Orchid', c1: '#ff8bd0', c2: '#8b5cf6', c3: '#ffd1f3', bg1: '#100818', bg2: '#25103a' },
    moss: { name: 'Moss', c1: '#d6f26b', c2: '#2fa66a', c3: '#8de3c2', bg1: '#060d09', bg2: '#0f2a1e' },
    paper: { name: 'Mono', c1: '#ffffff', c2: '#9aa0b4', c3: '#d7dbe8', bg1: '#08090c', bg2: '#16181f' },
    album: { name: 'Match album art', dynamic: true },
  };

  const S = {
    size: store.get('size', 100), font: store.get('font', 0), palette: store.get('palette', 'aurora'),
    style: store.get('style', 0), lyricsOn: store.get('lyricsOn', true), offset: store.get('offset', 0),
  };
  const DEFAULT_CLIENT_ID = '9986dc4ae17044bfb77e58903d154528';
  const st = { conn: 'nosetup', np: null, npAt: 0, lines: [], lyricInfo: null, trackId: null, lineIdx: -2, wordIdx: -1, vis: null,
    locked: false, pinned: false, mini: false, pollTimer: 0, banner: null, albumColors: null, setupInfo: {} };
  const rmq = matchMedia('(prefers-reduced-motion: reduce)');
  const reduced = () => rmq.matches;
  const syncRm = () => document.body.classList.toggle('rm', reduced());
  rmq.addEventListener('change', syncRm); syncRm();

  // ---------- settings / theme ----------
  const colors = () => { const c = getComputedStyle(document.documentElement); return { c1: c.getPropertyValue('--c1').trim(), c2: c.getPropertyValue('--c2').trim(), c3: c.getPropertyValue('--c3').trim(), ink: '#f6f2ff', dim: 'rgba(246,242,255,.55)' }; };
  const ctx = { reduced, colors, font: () => FONTS[S.font][1], scale: () => S.size / 100, track: () => (st.np ? st.np.track : null) };

  function applyTheme() {
    const r = document.documentElement.style; r.setProperty('--scale', S.size / 100); r.setProperty('--font', FONTS[S.font][1]);
    let p = PALETTES[S.palette] || PALETTES.aurora;
    if (p.dynamic) p = st.albumColors || PALETTES.aurora;
    for (const k of ['c1', 'c2', 'c3', 'bg1', 'bg2']) r.setProperty('--' + k, p[k]);
    if (st.vis && st.vis.resize) st.vis.resize();
  }
  $('size').value = S.size;
  FONTS.forEach((f, i) => $('font').add(new Option(f[0], i))); $('font').value = S.font;
  Object.entries(PALETTES).forEach(([k, p]) => $('palette').add(new Option(p.name, k))); $('palette').value = S.palette;
  $('lyricsOn').checked = S.lyricsOn;
  $('size').oninput = (e) => { S.size = +e.target.value; store.set('size', S.size); applyTheme(); };
  $('font').onchange = (e) => { S.font = +e.target.value; store.set('font', S.font); applyTheme(); };
  $('palette').onchange = (e) => { S.palette = e.target.value; store.set('palette', S.palette); applyTheme(); };
  $('lyricsOn').onchange = (e) => { S.lyricsOn = e.target.checked; store.set('lyricsOn', S.lyricsOn); st.trackId = null; loadTrack(); };

  // Sample 3 vivid colors from the album art (falls back silently if the image can't be read).
  function extractColors(img) {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 24, 24);
      const d = g.getImageData(0, 0, 24, 24).data, bins = new Map();
      for (let i = 0; i < d.length; i += 4) {
        const [r, gg, b] = [d[i], d[i + 1], d[i + 2]], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), sat = mx ? (mx - mn) / mx : 0;
        if (mx < 60 || sat < 0.25) continue; const key = [r >> 5, gg >> 5, b >> 5].join(); const e = bins.get(key) || { r: 0, g: 0, b: 0, n: 0, s: 0 };
        e.r += r; e.g += gg; e.b += b; e.n++; e.s += sat; bins.set(key, e);
      }
      const top = [...bins.values()].sort((a, b) => b.n * b.s - a.n * a.s).slice(0, 3).map((e) => [e.r / e.n, e.g / e.n, e.b / e.n]);
      if (!top.length) return null; while (top.length < 3) top.push(top[0]);
      const hex = (v, k) => '#' + v.map((x) => Math.min(255, Math.round(x * k)).toString(16).padStart(2, '0')).join('');
      const lift = (v) => { const m = Math.max(...v); return v.map((x) => x * (210 / Math.max(m, 1))); };
      return { c1: hex(lift(top[0]), 1), c2: hex(lift(top[1]), 1), c3: hex(lift(top[2]), 1), bg1: hex(top[0], 0.07), bg2: hex(top[1], 0.2) };
    } catch { return null; }
  }
  function loadArt(url) {
    st.albumColors = null;
    for (const id of ['art', 'miniArt']) $(id).src = url || '';
    if (!url) { applyTheme(); return; }
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => { st.albumColors = extractColors(im); applyTheme(); };
    im.src = url;
  }

  // ---------- visual style ----------
  const gallery = $('gallery');
  Visuals.forEach((v, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.i = i;
    b.innerHTML = `<span class="g" aria-hidden="true">${v.glyph}</span><span>${v.name}</span>`;
    b.onclick = () => setStyle(i); gallery.appendChild(b);
  });
  function setStyle(i) {
    S.style = (i + Visuals.length) % Visuals.length; store.set('style', S.style);
    [...gallery.children].forEach((b, k) => { b.setAttribute('aria-checked', k === S.style); b.tabIndex = k === S.style ? 0 : -1; });
    gallery.children[S.style].scrollIntoView({ block: 'nearest', inline: 'center' });
    if (st.vis) st.vis.destroy(); stage.textContent = '';
    st.vis = Visuals[S.style].make(stage, ctx); st.lineIdx = -2; st.wordIdx = -1;
    announce(`${Visuals[S.style].name} style`, true);
  }
  $('prevStyle').onclick = () => setStyle(S.style - 1);
  $('nextStyle').onclick = () => setStyle(S.style + 1);
  gallery.onkeydown = (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); setStyle(S.style + (e.key === 'ArrowRight' ? 1 : -1)); gallery.children[S.style].focus(); } };
  new ResizeObserver(() => st.vis && st.vis.resize && st.vis.resize()).observe(stage);

  // ---------- UI state ----------
  const sr = $('sr'); let lastSr = 0;
  function announce(text, force) { const t = performance.now(); if (!force && t - lastSr < 1500) return; lastSr = t; sr.textContent = text; }
  function banner(msg, kind, action) {
    const b = $('banner'); b.textContent = ''; b.className = kind || ''; if (!msg) { b.hidden = true; return; }
    b.append(document.createTextNode(msg));
    if (action) { const x = document.createElement('button'); x.type = 'button'; x.textContent = action[0]; x.onclick = action[1]; b.append(x); }
    b.hidden = false;
  }
  function overlay(title, body, btn) {
    const o = $('overlay'); o.textContent = '';
    if (!title) { o.hidden = true; return; }
    const h = document.createElement('h2'); h.textContent = title; o.append(h);
    if (body) { const p = document.createElement('p'); p.textContent = body; o.append(p); }
    if (btn) { const b = document.createElement('button'); b.type = 'button'; b.className = 'primary'; b.textContent = btn[0]; b.onclick = btn[1]; o.append(b); }
    o.hidden = false;
  }
  const CONN_TEXT = { nosetup: 'Setup needed', disconnected: 'Not connected', connecting: 'Waiting for Spotify…', connected: 'Connected', revoked: 'Access ended' };
  function setConn(state) {
    st.conn = state; const chip = $('conn'); chip.dataset.s = state; $('connText').textContent = CONN_TEXT[state] || state;
    $('connBtn').textContent = { nosetup: 'Set up Spotify', disconnected: 'Connect Spotify', connecting: 'Cancel', connected: 'Disconnect', revoked: 'Reconnect' }[state];
    refreshOverlay();
  }
  function refreshOverlay() {
    if (st.conn === 'nosetup') return overlay('Connect your Spotify', 'Add a free Spotify developer Client ID once, then sign in. Your password never touches this app.', ['Set up Spotify', openSetup]);
    if (st.conn === 'disconnected') return overlay('Connect to see lyrics move', 'Sign in with Spotify and play any song. Lyricscape reads what is playing and animates it.', ['Connect Spotify', connect]);
    if (st.conn === 'revoked') return overlay('Spotify access ended', 'Your sign-in expired or was removed in your Spotify account. Reconnect to continue.', ['Reconnect', connect]);
    if (st.conn === 'connecting') return overlay('Finish in your browser', 'Approve access in the Spotify tab that just opened. This waits up to 3 minutes.', ['Cancel', () => api.cancel()]);
    if (!st.np) return overlay(st.idleMsg || 'Checking Spotify…', st.idleMsg ? 'Play a song on any device signed in to your account and it will appear here.' : '');
    overlay(null);
  }
  const ERR = {
    network: ['Can’t reach Spotify. Check your connection; retrying.', 'info'],
    server: ['Spotify had a hiccup. Retrying shortly.', 'info'],
    auth: ['Spotify asked us to sign in again.', ''],
    forbidden: ['Spotify blocked this request. Reconnect so Lyricscape gets the right permissions, and make sure your account is on the app’s user list.', ''],
  };
  async function connect() {
    banner(null);
    const r = await api.connect();
    if (r.ok) return;
    const msg = { port_in_use: 'Port 53682 is busy. Close other copies of Lyricscape and try again.', access_denied: 'Spotify access was not granted.', timeout: 'Sign-in timed out. Try again.', token_exchange: 'Spotify rejected the sign-in. Check your Client ID and redirect URI in setup.', state_mismatch: 'Sign-in could not be verified. Try again.', network: 'Network error while signing in. Try again.' }[r.code];
    if (r.code === 'no_client_id') return openSetup();
    if (r.code !== 'cancelled') banner(msg || 'Sign-in failed. Try again.', '', ['Open setup', openSetup]);
  }
  $('connBtn').onclick = () => {
    if (st.conn === 'nosetup') return openSetup();
    if (st.conn === 'connecting') return api.cancel();
    if (st.conn === 'connected') { api.disconnect(); return; }
    connect();
  };

  // ---------- setup dialog ----------
  const dlg = $('setup');
  function openSetup() { $('redirect').textContent = st.setupInfo.redirectUri || 'http://127.0.0.1:53682/callback'; $('setupMsg').textContent = ''; dlg.showModal(); $('clientId').value = st.setupInfo.clientId || store.get('clientId', '') || DEFAULT_CLIENT_ID; $('clientId').focus(); }
  $('setupBtn').onclick = openSetup;
  $('copyRedirect').onclick = () => navigator.clipboard.writeText($('redirect').textContent).then(() => { $('setupMsg').textContent = 'Redirect URI copied.'; }, () => {});
  dlg.querySelectorAll('[data-ext]').forEach((a) => a.onclick = (e) => { e.preventDefault(); api.openExternal(a.dataset.ext); });
  $('clientId').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('saveClient').click(); } };
  $('saveClient').onclick = async () => {
    const id = $('clientId').value.trim();
    if (!id) { $('setupMsg').textContent = 'Paste your Client ID first.'; return; }
    const r = await api.setClientId(id);
    if (r.ok) store.set('clientId', id);
    if (!r.ok) { $('setupMsg').textContent = r.message; return; }
    st.setupInfo = r.status; setConn(r.status.state); dlg.close(); connect();
  };

  // ---------- window modes ----------
  function setLock(on) {
    st.locked = on; document.body.classList.toggle('locked', on); $('lock').setAttribute('aria-pressed', on); $('unlock').hidden = !on;
    $('lock').firstChild.textContent = on ? '\u{1F512}' : '\u{1F513}'; api.keepAwake(on); announce(on ? 'Locked. Controls hidden, display kept awake. Press L to unlock.' : 'Unlocked', true);
    if (on) $('unlock').focus();
  }
  async function setPin(on) { st.pinned = on; $('pin').setAttribute('aria-pressed', on); await api.pin(on); }
  async function setMini(on) {
    st.mini = on; document.body.classList.toggle('mini', on); $('mini').setAttribute('aria-pressed', on); $('mini-ui').setAttribute('aria-hidden', !on);
    await api.mini(on); if (on) { st.pinned = true; $('pin').setAttribute('aria-pressed', true); } else { st.pinned = false; $('pin').setAttribute('aria-pressed', false); }
    if (st.vis) st.vis.resize && st.vis.resize();
  }
  $('lock').onclick = () => setLock(!st.locked); $('unlock').onclick = () => setLock(false);
  $('pin').onclick = () => setPin(!st.pinned); $('mini').onclick = () => setMini(!st.mini);

  // Idle auto-hide for immersion; any input brings the controls back.
  let idleT = 0;
  const wake = () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => { if (!document.activeElement.closest('#topbar,#dock,dialog,#banner')) document.body.classList.add('idle'); }, 4500); };
  ['mousemove', 'mousedown', 'keydown', 'touchstart'].forEach((e) => addEventListener(e, wake, { passive: true })); wake();

  // ---------- playback controls ----------
  async function control(cmd) {
    const r = await api.control(cmd);
    if (r.ok) { setTimeout(poll, 350); return; }
    banner({ premium_required: 'Play, pause and skip need Spotify Premium. Lyrics and visuals still work without it.', no_device: 'No active Spotify device. Start playback in Spotify first.', rate_limited: 'Spotify is rate-limiting requests. Wait a few seconds.' }[r.code] || 'That control didn’t work. Try again.', 'info');
    setTimeout(() => banner(null), 6000);
  }
  $('prevTrack').onclick = () => control('previous'); $('nextTrack').onclick = () => control('next');
  $('playPause').onclick = () => control(st.np && st.np.isPlaying ? 'pause' : 'play');

  // ---------- polling ----------
  const position = () => { if (!st.np) return 0; return st.np.progressMs + (st.np.isPlaying ? performance.now() - st.npAt : 0) + S.offset; };
  async function poll() {
    clearTimeout(st.pollTimer);
    if (st.conn !== 'connected') return;
    let delay = 2500;
    if (st.pollInFlight) { st.pollTimer = setTimeout(poll, 500); return; }
    st.pollInFlight = true;
    let r;
    try { r = await api.now(); } catch (_) { r = { state: 'error', code: 'network' }; }
    finally { st.pollInFlight = false; }
    if (st.conn !== 'connected') return;
    if (r.state === 'ok') {
      st.np = r; st.npAt = performance.now(); st.idleMsg = null; banner(null);
      if (r.track.id !== st.trackId) { st.trackId = r.track.id; loadTrack(); }
      showTrack(); if (!r.isPlaying) delay = 4000;
    } else if (r.state === 'idle' || r.state === 'ad') {
      st.np = null; st.trackId = null; st.idleMsg = r.state === 'ad' ? 'Ad playing' : 'Nothing playing'; showTrack(); delay = 4000; banner(null);
    } else {
      if (r.code === 'revoked' || r.code === 'auth') return; // status event updates the UI
      if (r.code === 'rate_limited') { delay = Math.max(5, r.retryAfter || 5) * 1000; banner(`Spotify asked us to slow down. Resuming in ${Math.round(delay / 1000)}s.`, 'info'); }
      else { const e = ERR[r.code] || ERR.server; banner(e[0], e[1], r.code === 'auth' || r.code === 'forbidden' ? ['Reconnect', () => { api.disconnect(); connect(); }] : null); delay = 6000; }
    }
    refreshOverlay(); st.pollTimer = setTimeout(poll, delay);
  }
  function showTrack() {
    const t = st.np && st.np.track;
    $('title').textContent = t ? t.name : 'Nothing playing'; $('artist').textContent = t ? t.artists.join(', ') : 'Start a song in Spotify';
    $('miniTitle').textContent = t ? `${t.name} · ${t.artists[0]}` : 'Lyricscape';
    $('playPause').textContent = st.np && st.np.isPlaying ? '\u23F8' : '\u25B6'; document.title = t ? `${t.name} · Lyricscape` : 'Lyricscape';
    if (t && $('art').dataset.id !== t.id) { $('art').dataset.id = t.id; loadArt(t.art); }
    if (!t) { loadArt(null); $('credit').textContent = ''; st.lines = []; }
  }

  // ---------- lyrics ----------
  async function loadTrack() {
    const t = st.np && st.np.track; st.lines = []; st.lineIdx = -2; st.wordIdx = -1; st.lyricInfo = null;
    if (st.vis) setStyle(S.style);
    if (!t) return; const id = t.id;
    const fallback = () => { st.lines = metaLines(t); setCredit('Showing track details'); };
    if (!S.lyricsOn || t.type !== 'track') { fallback(); return; }
    setCredit('Finding lyrics…');
    const r = await api.lyrics({ id: t.id, name: t.name, artists: t.artists, album: t.album, durationMs: t.durationMs });
    if (st.trackId !== id) return;
    if ((r.status === 'synced' || r.status === 'plain') && r.lines.length) {
      st.lines = r.lines; st.lyricInfo = r; st.lineIdx = -2; st.wordIdx = -1; if (st.vis) setStyle(S.style);
      setCredit(r.status === 'synced' ? 'Lyrics via LRCLIB' : 'Lyrics via LRCLIB · timing is approximate');
    } else { fallback(); setCredit(r.status === 'error' ? 'Lyrics unavailable right now · showing track details' : 'No lyrics found · showing track details'); }
    if (st.vis) { st.lineIdx = -2; }
  }
  const setCredit = (s) => { $('credit').textContent = s; };
  // Metadata fallback (mirrors core.js metadataLines; the renderer can't require Node modules).
  function metaLines(t) {
    const phrases = [t.name, t.artists.join(', '), t.album, t.name].filter(Boolean), dur = Math.max(t.durationMs || 0, 30000), out = [];
    for (let s = 0, i = 0; s < dur; s += 4500, i++) {
      const text = phrases[i % phrases.length], toks = text.split(/\s+/).filter(Boolean), tot = toks.reduce((a, w) => a + w.length + 1, 0); let acc = 0;
      out.push({ t: s, end: s + 4500, text, words: toks.map((w) => { const a = s + Math.round(3800 * acc / tot); acc += w.length + 1; return { w, s: a, e: s + Math.round(3800 * acc / tot) }; }) });
    }
    return out;
  }

  // ---------- render loop ----------
  function findLine(pos) { let lo = 0, hi = st.lines.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (st.lines[m].t <= pos) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
  function frame() {
    if (st.np && st.lines.length && st.vis) {
      const pos = position(), i = findLine(pos);
      if (i !== st.lineIdx) {
        st.lineIdx = i; st.wordIdx = -1;
        if (i >= 0) { const L = st.lines[i]; st.vis.line(L, i); $('miniLine').textContent = L.text; announce(L.text); }
      }
      if (i >= 0) {
        const L = st.lines[i]; let k = -1; for (let j = 0; j < L.words.length; j++) if (L.words[j].s <= pos) k = j; else break;
        if (k !== st.wordIdx && k >= 0) { st.wordIdx = k; st.vis.word(k, L); }
      }
      if (st.np.track.durationMs) $('progress').style.width = Math.min(100, (pos / st.np.track.durationMs) * 100) + '%';
    }
    requestAnimationFrame(frame);
  }

  // ---------- keyboard ----------
  addEventListener('keydown', (e) => {
    if (e.target.closest('input,select,textarea,dialog')) return;
    if (st.locked && e.key.toLowerCase() !== 'l') return;
    const k = e.key.toLowerCase();
    if (k === 'l') setLock(!st.locked);
    else if (k === 'p') setPin(!st.pinned);
    else if (k === 'm') setMini(!st.mini);
    else if (k === 'arrowright') setStyle(S.style + 1);
    else if (k === 'arrowleft') setStyle(S.style - 1);
    else if (k === ' ' && e.target === document.body) { e.preventDefault(); $('playPause').click(); }
    else if (k === '[' || k === ']') { S.offset += k === ']' ? 250 : -250; store.set('offset', S.offset); banner(`Lyric timing ${S.offset >= 0 ? '+' : ''}${S.offset} ms (use [ and ] to adjust)`, 'info'); setTimeout(() => banner(null), 2500); }
    else if (k === 'escape' && st.mini) setMini(false);
  });

  // ---------- boot ----------
  api.onStatus((s) => { st.setupInfo = s; const was = st.conn; setConn(s.state); if (s.state === 'connected' && was !== 'connected') { st.np = null; poll(); } if (s.state !== 'connected') { clearTimeout(st.pollTimer); if (s.state !== 'connecting') { st.np = null; showTrack(); } } });
  (async () => {
    applyTheme(); setStyle(S.style);
    const s = await api.status(); st.setupInfo = s; setConn(s.state); if (s.state === 'connected') poll();
    requestAnimationFrame(frame);
  })();
})();
