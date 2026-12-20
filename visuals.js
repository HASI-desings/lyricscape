'use strict';
// Eight visualization styles. Each factory returns { line(line, idx), word(k, line), resize(), destroy() }.
// ctx: { reduced(): bool, colors(): {c1,c2,c3,ink,dim}, font(): string, scale(): number, track(): object }
(function () {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // Shared canvas scaffold: DPR-aware, resize-aware, one rAF loop.
  function canvasBase(stage, draw) {
    const cv = el('canvas', 'cv'); cv.setAttribute('aria-hidden', 'true'); stage.appendChild(cv);
    const g = cv.getContext('2d'); let w = 0, h = 0, raf = 0, last = performance.now(), dead = false;
    const size = () => {
      const r = stage.getBoundingClientRect(), d = window.devicePixelRatio || 1;
      w = r.width; h = r.height; cv.width = Math.max(1, w * d); cv.height = Math.max(1, h * d); g.setTransform(d, 0, 0, d, 0, 0);
    };
    size();
    const loop = (t) => { if (dead) return; const dt = Math.min(0.05, (t - last) / 1000); last = t; g.clearRect(0, 0, w, h); draw(g, w, h, dt, t / 1000); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return { resize: size, destroy() { dead = true; cancelAnimationFrame(raf); cv.remove(); }, size: () => ({ w, h }) };
  }
  const glow = (g, x, y, r, col, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, col); gr.addColorStop(1, 'transparent'); g.globalAlpha = a; g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1; };
  const ease = (a, b, k) => a + (b - a) * k;

  // 1. Drift Wall: words land one by one on a slowly rotating 3D wall.
  function wall(stage, ctx) {
    const root = el('div', 'v w-wall'); const plane = el('div', 'w-plane'); root.appendChild(plane); stage.appendChild(root);
    let cells = [], words = [], lineNo = 0, cursor = 0;
    const layout = () => {
      const w = stage.clientWidth, h = stage.clientHeight, cols = w > 700 ? 4 : 2, rows = 5;
      cells = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push({ x: (c - (cols - 1) / 2) * (w / cols) * 0.92, y: (r - (rows - 1) / 2) * (h / rows) * 0.9 });
      shuffle(cells);
    };
    layout();
    return {
      line() { lineNo++; words.forEach((n) => { if (+n.dataset.l < lineNo - 1) { n.classList.add('old'); n.classList.remove('now'); setTimeout(() => n.remove(), 900); } }); words = words.filter((n) => +n.dataset.l >= lineNo - 1); },
      word(k, line) {
        if (cursor % cells.length === 0) shuffle(cells);
        const c = cells[cursor++ % cells.length], n = el('span', 'w-word', line.words[k].w);
        n.dataset.l = lineNo; n.style.setProperty('--x', c.x + rnd(-24, 24) + 'px'); n.style.setProperty('--y', c.y + rnd(-18, 18) + 'px'); n.style.setProperty('--z', rnd(-260, 60) + 'px');
        plane.querySelectorAll('.now').forEach((p) => p.classList.remove('now'));
        plane.appendChild(n); words.push(n); requestAnimationFrame(() => n.classList.add('on', 'now'));
      },
      resize: layout, destroy() { root.remove(); },
    };
  }

  // 2. Fisheye: a vertical stack where size and opacity fall off from the active word.
  function fisheye(stage, ctx) {
    const root = el('div', 'v fx'); stage.appendChild(root); let items = [], cur = 0;
    const place = () => {
      const base = Math.max(30, Math.min(92, Math.min(stage.clientWidth, stage.clientHeight) * 0.072)) * ctx.scale() * 0.8; let y = 0; const ys = [];
      const sc = (d) => Math.max(0.26, 1.2 - 0.3 * Math.abs(d));
      for (let i = cur; i < items.length; i++) { ys[i] = y; y += base * 0.5 * (sc(i - cur) + sc(i - cur + 1)) * 1.0; }
      y = 0; for (let i = cur - 1; i >= 0; i--) { y -= base * 0.5 * (sc(i - cur) + sc(i - cur + 1)) * 1.0; ys[i] = y; }
      items.forEach((n, i) => { const d = i - cur, s = sc(d); n.style.fontSize = base + 'px'; n.style.opacity = Math.max(0, 1 - 0.27 * Math.abs(d)); n.style.filter = Math.abs(d) > 2 ? `blur(${Math.min(4, Math.abs(d) - 2)}px)` : 'none'; n.style.transform = `translate(calc(-50% - ${Math.min(60, d * d * 4)}px), calc(-50% + ${ys[i]}px)) scale(${s})`; n.classList.toggle('now', d === 0); });
    };
    return {
      line(line) { root.textContent = ''; items = line.words.map((x) => root.appendChild(el('span', 'fx-w', x.w))); cur = 0; place(); },
      word(k) { cur = k; place(); }, resize: place, destroy() { root.remove(); },
    };
  }

  const ICONS = { love: '❤️', heart: '💗', fire: '🔥', burn: '🔥', night: '🌙', moon: '🌙', sun: '☀️', star: '⭐', stars: '✨', rain: '🌧️', dance: '💃', dancing: '💃', dream: '💭', cry: '😢', tears: '💧', gold: '🪙', money: '💸', car: '🚗', drive: '🚗', road: '🛣️', home: '🏠', fly: '🕊️', sky: '🌌', sea: '🌊', ocean: '🌊', wind: '💨', eyes: '👀', eye: '👁️', kiss: '💋', time: '⏳', light: '💡', dark: '🌑', world: '🌍', music: '🎵', song: '🎶', baby: '👶', run: '🏃', fall: '🍂', snow: '❄️', cold: '🥶', heaven: '☁️', hell: '😈', devil: '😈', angel: '👼', ghost: '👻', phone: '📱', call: '📞', rose: '🌹', flower: '🌸', flowers: '🌸', coffee: '☕', wine: '🍷', drink: '🍸', king: '👑', queen: '👑', crown: '👑', gun: '💥', blood: '🩸', bones: '🦴', smile: '😊', laugh: '😂', hands: '🙌', hand: '🤚', mind: '🧠', head: '🧠', soul: '🕯️', ring: '💍', diamond: '💎', diamonds: '💎', glass: '🥂', kill: '☠️', dead: '💀', die: '💀', sleep: '😴', tired: '🥱', beautiful: '🌺', wild: '🐆', bird: '🐦', birds: '🐦', river: '🏞️', mountain: '🏔️', city: '🏙️', lights: '💡', tonight: '🌃', summer: '🏖️', winter: '❄️', thunder: '⚡', lightning: '⚡', storm: '⛈️', fear: '😨', hope: '🌱', pray: '🙏', god: '🙏', free: '🕊️', wings: '🪽' };
  const iconFor = (w) => { const k = w.toLowerCase().replace(/[^a-z']/g, ''); return ICONS[k] || ICONS[k.replace(/(ing|ed|s)$/, '')] || ''; };

  // 3. Iconic: one big centered word, with an emoji when we have a match.
  function iconic(stage) {
    const root = el('div', 'v ic'); const icon = el('div', 'ic-icon'); const word = el('div', 'ic-word'); const trail = el('div', 'ic-trail');
    icon.setAttribute('aria-hidden', 'true'); trail.setAttribute('aria-hidden', 'true'); root.append(icon, word, trail); stage.appendChild(root);
    let seen = [];
    const pop = (n) => { n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); };
    return {
      line() { seen = []; trail.textContent = ''; word.textContent = ''; icon.textContent = ''; },
      word(k, line) {
        const w = line.words[k].w; word.textContent = w; pop(word);
        const ic = iconFor(w); if (ic) { icon.textContent = ic; pop(icon); }
        trail.textContent = seen.slice(-6).join('  '); seen.push(w);
      }, resize() {}, destroy() { root.remove(); },
    };
  }

  // 4. Source: lyrics typed into a code editor with a blinking cursor.
  function source(stage) {
    const root = el('div', 'v code'); const win = el('div', 'code-win'); const head = el('div', 'code-head'); head.setAttribute('aria-hidden', 'true'); head.append(el('i'), el('i'), el('i'));
    const body = el('div', 'code-body'); win.append(head, body); root.appendChild(win); stage.appendChild(root);
    let n = 0, row = null, txt = null, cursor = null, curLine = null;
    return {
      line(line) {
        n++; if (row) row.classList.remove('cur');
        row = el('div', 'code-row cur'); const num = el('span', 'code-n', String(n)); const code = el('span');
        const kw = el('span', 'k', 'say'), open = el('span', null, '('), q1 = el('span', 's', '"'); txt = el('span', 's'); const q2 = el('span', 's', '"'); const end = el('span', null, ');');
        cursor = el('span', 'cursor'); code.append(kw, open, q1, txt, cursor, q2, end); row.append(num, code); body.appendChild(row);
        while (body.children.length > 14) body.firstChild.remove(); curLine = line;
      },
      word(k, line) { txt.textContent = line.words.slice(0, k + 1).map((x) => x.w).join(' '); },
      resize() {}, destroy() { root.remove(); },
    };
  }

  // 5. Branch: a growing line where each word lights a node; twigs fork off.
  function branch(stage, ctx) {
    let cur = null, prev = null, lit = -1, prog = 0;
    const build = (line, w, h) => {
      const n = line.words.length, pad = 60, pts = []; let y = h / 2;
      for (let i = 0; i < n; i++) { y = Math.max(h * 0.28, Math.min(h * 0.72, y + rnd(-h * 0.12, h * 0.12))); pts.push({ x: pad + ((w - pad * 2) * (i + 0.5)) / n, y, up: i % 2 === 0, tw: Math.random() < 0.6 ? { a: rnd(0.5, 1.1) * (Math.random() < 0.5 ? -1 : 1), l: rnd(40, 90) } : null }); }
      return { pts, words: line.words.map((x) => x.w), a: 1 };
    };
    const base = canvasBase(stage, (g, w, h, dt) => {
      const C = ctx.colors(); g.font = `600 ${Math.round(Math.min(w, h) * 0.045 * ctx.scale())}px ${ctx.font()}`; g.textAlign = 'center';
      prog = ctx.reduced() ? lit : ease(prog, lit, 1 - Math.pow(0.0008, dt));
      if (prev) { prev.a -= dt * 0.8; if (prev.a <= 0) prev = null; else draw(g, prev, 99, prev.a * 0.5, C, dt); }
      if (cur) draw(g, cur, prog, 1, C, dt);
    });
    function draw(g, t, p, alpha, C) {
      const pts = t.pts; g.globalAlpha = alpha; g.lineCap = 'round';
      g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 2; g.setLineDash([4, 8]); g.beginPath(); g.moveTo(0, pts[0].y); pts.forEach((q) => g.lineTo(q.x, q.y)); g.lineTo(base.size().w, pts[pts.length - 1].y); g.stroke(); g.setLineDash([]);
      const lim = Math.min(pts.length - 1, p); if (lim >= 0) {
        const gr = g.createLinearGradient(0, 0, pts[pts.length - 1].x, 0); gr.addColorStop(0, C.c1); gr.addColorStop(0.5, C.c2); gr.addColorStop(1, C.c3);
        g.strokeStyle = gr; g.lineWidth = 3.5; g.beginPath(); g.moveTo(0, pts[0].y); for (let i = 0; i <= Math.floor(lim); i++) g.lineTo(pts[i].x, pts[i].y);
        const f = lim - Math.floor(lim), a = pts[Math.floor(lim)], b = pts[Math.floor(lim) + 1]; if (b && f > 0) g.lineTo(ease(a.x, b.x, f), ease(a.y, b.y, f)); g.stroke();
      }
      pts.forEach((q, i) => {
        const on = i <= Math.floor(p + 0.001) && p >= 0; const x = q.x, y = q.y;
        if (q.tw && on) { const ex = x + Math.cos(q.tw.a) * q.tw.l, ey = y + Math.sin(q.tw.a) * q.tw.l; g.strokeStyle = C.c3; g.globalAlpha = alpha * 0.6; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + q.tw.l * 0.3, y + Math.sin(q.tw.a) * q.tw.l * 0.2, ex, ey); g.stroke(); g.fillStyle = C.c3; g.beginPath(); g.arc(ex, ey, 3.5, 0, 7); g.fill(); g.globalAlpha = alpha; }
        if (on) glow(g, x, y, i === Math.floor(p) ? 46 : 24, C.c1, alpha * (i === Math.floor(p) ? 0.9 : 0.4));
        g.fillStyle = on ? C.ink : 'rgba(255,255,255,.25)'; g.beginPath(); g.arc(x, y, on ? 8 : 5, 0, 7); g.fill();
        if (on) { g.fillStyle = i === Math.floor(p) ? C.ink : C.dim; g.fillText(t.words[i], x, q.up ? y - 26 : y + 38); }
      });
      g.globalAlpha = 1;
    }
    return { line(line) { prev = cur; cur = build(line, base.size().w, base.size().h); lit = -1; prog = -1; }, word(k) { lit = k; }, resize() { base.resize(); }, destroy: base.destroy };
  }

  // 6. Constellation: words become stars; each line is traced as it is sung.
  function constellation(stage, ctx) {
    let cur = null, prev = null, lit = -1; const dust = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: rnd(0.4, 1.6), p: Math.random() * 6 }));
    const build = (line, w, h) => {
      const n = line.words.length, pts = [], minD = Math.min(w, h) * 0.2;
      for (let i = 0; i < n; i++) { let best = null; for (let t = 0; t < 40; t++) { const c = { x: rnd(w * 0.1, w * 0.9), y: rnd(h * 0.16, h * 0.84) }; const d = pts.length ? Math.min(...pts.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) : 1e9; if (!best || d > best.d) best = { c, d }; if (d > minD) break; } pts.push({ ...best.c, s: rnd(0.8, 1.4), t: 0 }); }
      return { pts, words: line.words.map((x) => x.w), a: 1 };
    };
    const base = canvasBase(stage, (g, w, h, dt, t) => {
      const C = ctx.colors(); g.font = `600 ${Math.round(Math.min(w, h) * 0.042 * ctx.scale())}px ${ctx.font()}`; g.textAlign = 'center';
      dust.forEach((d) => { g.globalAlpha = 0.25 + 0.35 * Math.sin(t * 1.3 + d.p); g.fillStyle = C.ink; g.beginPath(); g.arc(d.x * w, d.y * h, d.r, 0, 7); g.fill(); }); g.globalAlpha = 1;
      const dx = ctx.reduced() ? 0 : Math.sin(t * 0.15) * 14, dy = ctx.reduced() ? 0 : Math.cos(t * 0.12) * 10; g.save(); g.translate(dx, dy);
      if (prev) { prev.a -= dt * 0.6; if (prev.a <= 0) prev = null; else paint(g, prev, 99, prev.a * 0.35, C, dt); }
      if (cur) paint(g, cur, lit, 1, C, dt); g.restore();
    });
    function paint(g, c, upTo, alpha, C, dt) {
      c.pts.forEach((p, i) => { if (i <= upTo) p.t = Math.min(1, p.t + dt * (ctx.reduced() ? 20 : 3)); });
      g.lineWidth = 1.6;
      for (let i = 1; i < c.pts.length; i++) { const a = c.pts[i - 1], b = c.pts[i]; if (b.t <= 0) continue; g.globalAlpha = alpha * 0.7; g.strokeStyle = C.c3; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(ease(a.x, b.x, b.t), ease(a.y, b.y, b.t)); g.stroke(); }
      c.pts.forEach((p, i) => { if (p.t <= 0) return; const hot = i === upTo; glow(g, p.x, p.y, (hot ? 52 : 26) * p.s * p.t, hot ? C.c1 : C.c2, alpha * (hot ? 0.9 : 0.5)); g.globalAlpha = alpha; g.fillStyle = C.ink; g.beginPath(); g.arc(p.x, p.y, 4.5 * p.s, 0, 7); g.fill(); g.fillStyle = hot ? C.ink : C.dim; g.fillText(c.words[i], p.x, p.y - 20 * p.s); });
      g.globalAlpha = 1;
    }
    return { line(line) { prev = cur; cur = build(line, base.size().w, base.size().h); lit = -1; }, word(k) { lit = k; }, resize() { base.resize(); }, destroy: base.destroy };
  }

  // 7. Messages: each lyric line arrives as a chat bubble, typed word by word.
  function messages(stage, ctx) {
    const root = el('div', 'v ph'); const phone = el('div', 'phone'); const head = el('div', 'ph-head'); const body = el('div', 'ph-body'); phone.append(head, body); root.appendChild(phone); stage.appendChild(root);
    let n = 0, bub = null; const t = ctx.track(); head.append(document.createTextNode(t ? t.artists[0] : 'Lyrics')); head.appendChild(el('small', null, t ? t.name : ''));
    return {
      line() { n++; if (bub) bub.classList.remove('live'); bub = el('div', 'bub ' + (n % 2 ? 'them' : 'me')); body.appendChild(bub); while (body.children.length > 7) body.firstChild.remove(); },
      word(k, line) { if (bub) bub.textContent = line.words.slice(0, k + 1).map((x) => x.w).join(' '); }, resize() {}, destroy() { root.remove(); },
    };
  }

  // 8. Notifications: each line slides in as a lock-screen style notification.
  function notifications(stage, ctx) {
    const root = el('div', 'v nt'); const stack = el('div', 'nt-stack'); root.appendChild(stack); stage.appendChild(root); let cards = [], body = null;
    const place = () => cards.forEach((c, i) => { const d = cards.length - 1 - i; c.style.transform = `translateY(${d * 118}%) scale(${Math.max(0.8, 1 - d * 0.05)})`; c.style.opacity = Math.max(0, 1 - d * 0.28); });
    return {
      line() { const t = ctx.track(); const c = el('div', 'nt-card'); const app = el('div', 'nt-app', '♪'); app.setAttribute('aria-hidden', 'true'); const tx = el('div', 'nt-txt'); body = el('p'); tx.append(el('b', null, (t ? t.name : 'Lyrics') + ' · now'), body); c.append(app, tx); c.style.opacity = 0; c.style.transform = 'translateY(-60%)'; stack.appendChild(c); cards.push(c); requestAnimationFrame(place); while (cards.length > 5) cards.shift().remove(); },
      word(k, line) { if (body) body.textContent = line.words.slice(0, k + 1).map((x) => x.w).join(' '); }, resize() {}, destroy() { root.remove(); },
    };
  }

  // Four additional lightweight styles. They reuse the same line/word API and cleanly detach.
  function textMotion(stage, ctx, mode) {
    const root = el('div', 'v text-motion ' + mode); const halo = el('div', 'tm-halo'); const text = el('div', 'tm-text'); const trail = el('div', 'tm-trail'); root.append(halo, text, trail); stage.appendChild(root); let words = [];
    return {
      line(line) { words = line.words.map((x) => x.w); text.textContent = ''; trail.textContent = ''; root.style.setProperty('--line-seed', String(line.t || 0)); },
      word(k, line) { const done = line.words.slice(0, k + 1).map((x) => x.w); text.textContent = mode === 'typewriter' ? done.join(' ') : line.text; trail.textContent = mode === 'echo' ? done.slice(-4).join('   ') : ''; text.dataset.word = String(k); },
      resize() {}, destroy() { root.remove(); },
    };
  }
  const typewriter = (stage, ctx) => textMotion(stage, ctx, 'typewriter');
  const ribbon = (stage, ctx) => textMotion(stage, ctx, 'ribbon');
  const orbit = (stage, ctx) => textMotion(stage, ctx, 'orbit');
  const echo = (stage, ctx) => textMotion(stage, ctx, 'echo');

  window.Visuals = [
    { id: 'wall', name: 'Drift wall', glyph: '▦', make: wall },
    { id: 'fisheye', name: 'Fisheye', glyph: '◉', make: fisheye },
    { id: 'iconic', name: 'Iconic', glyph: '✦', make: iconic },
    { id: 'source', name: 'Source', glyph: '</>', make: source },
    { id: 'branch', name: 'Branch', glyph: '⑂', make: branch },
    { id: 'stars', name: 'Constellation', glyph: '✧', make: constellation },
    { id: 'messages', name: 'Messages', glyph: '💬', make: messages },
    { id: 'notify', name: 'Notifications', glyph: '🔔', make: notifications },
    { id: 'typewriter', name: 'Typewriter', glyph: '⌨', make: typewriter },
    { id: 'ribbon', name: 'Ribbon', glyph: '〰', make: ribbon },
    { id: 'orbit', name: 'Orbit', glyph: '◌', make: orbit },
    { id: 'echo', name: 'Echo', glyph: '◎', make: echo },
  ];
})();
