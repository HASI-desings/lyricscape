'use strict';
// Pure helpers shared by the main process and the tests. No Electron imports here.
const crypto = require('crypto');

const b64url = (buf) =>
  Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** PKCE verifier + S256 challenge + CSRF state (RFC 7636). */
function makePkce() {
  const verifier = b64url(crypto.randomBytes(64)); // 86 chars, within the 43-128 limit
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge, state: b64url(crypto.randomBytes(16)) };
}

/** Spread a lyric line's words across `span` ms, weighted by word length. */
function buildWords(text, startMs, spanMs) {
  const tokens = String(text).split(/\s+/).filter(Boolean);
  const weights = tokens.map((t) => t.length + 1);
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return tokens.map((w, i) => {
    const s = startMs + Math.round((spanMs * acc) / total);
    acc += weights[i];
    return { w, s, e: startMs + Math.round((spanMs * acc) / total) };
  });
}

function toLine(text, t, nextT) {
  const gap = Math.max(600, nextT - t);
  const span = Math.min(gap, 8000) * 0.85; // words finish a little before the next line
  return { t, end: t + gap, text, words: buildWords(text, t, span) };
}

/** Parse LRC ("[mm:ss.xx] text") into timed lines. Blank lines act as end markers only. */
function parseLrc(lrc, durationMs = 0) {
  const entries = [];
  for (const raw of String(lrc || '').split(/\r?\n/)) {
    const m = raw.match(/^\s*((?:\[\d+:\d+(?:[.:]\d+)?\])+)\s*(.*)$/);
    if (!m) continue;
    const text = m[2].trim();
    for (const tm of m[1].matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)) {
      const frac = tm[3] ? Number((tm[3] + '00').slice(0, 3)) : 0;
      entries.push({ t: Number(tm[1]) * 60000 + Number(tm[2]) * 1000 + frac, text });
    }
  }
  entries.sort((a, b) => a.t - b.t);
  const lines = [];
  entries.forEach((e, i) => {
    if (!e.text) return;
    const next = entries[i + 1] ? entries[i + 1].t : Math.max(e.t + 5000, durationMs || 0);
    lines.push(toLine(e.text, e.t, next));
  });
  return lines;
}

/** Plain (unsynced) lyrics: spread lines evenly over the track. Timing is approximate. */
function spreadPlain(text, durationMs) {
  const rows = String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!rows.length || !durationMs) return [];
  const usable = durationMs * 0.9;
  const step = usable / rows.length;
  const lead = durationMs * 0.05;
  return rows.map((r, i) => toLine(r, Math.round(lead + i * step), Math.round(lead + (i + 1) * step)));
}

/** Fallback visual content built only from track metadata. */
function metadataLines(track) {
  const phrases = [track.name, track.artists.join(', '), track.album, track.name].filter(Boolean);
  const dur = Math.max(track.durationMs || 0, 30000);
  const lines = [];
  for (let t = 0, i = 0; t < dur; t += 4500, i++) {
    lines.push(toLine(phrases[i % phrases.length], t, t + 4500));
  }
  return lines;
}

/** Normalize Spotify's "currently playing" payload to what the UI needs. */
function normalizeNowPlaying(d) {
  const it = d && d.item;
  if (!it) return null;
  const images = (it.album && it.album.images) || (it.images) || [];
  const art = (images[1] || images[0] || {}).url || null;
  return {
    isPlaying: !!d.is_playing,
    progressMs: d.progress_ms || 0,
    track: {
      id: it.id,
      type: it.type || 'track',
      name: it.name,
      artists: it.artists ? it.artists.map((a) => a.name) : [it.show ? it.show.name : ''],
      album: it.album ? it.album.name : (it.show ? it.show.name : ''),
      durationMs: it.duration_ms || 0,
      art,
      url: it.external_urls ? it.external_urls.spotify : null,
    },
  };
}

module.exports = { b64url, makePkce, buildWords, parseLrc, spreadPlain, metadataLines, normalizeNowPlaying };
