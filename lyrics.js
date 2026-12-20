'use strict';
// Lyrics come from LRCLIB (https://lrclib.net), a community lyrics API with documented, keyless endpoints.
// Spotify's Web API does NOT provide lyric text. Always show the attribution returned in `source`.
const { parseLrc, spreadPlain } = require('./core');

const BASE = 'https://lrclib.net/api';
const UA = 'Lyricscape/1.0.0 (https://github.com/HASI-desings/lyricscape)';
const cache = new Map();

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('lrclib_' + res.status);
  return res.json();
}

function shape(hit, durationMs) {
  if (!hit || hit.instrumental) return { status: 'none', source: 'LRCLIB' };
  if (hit.syncedLyrics) {
    const lines = parseLrc(hit.syncedLyrics, durationMs);
    if (lines.length) return { status: 'synced', lines, source: 'LRCLIB' };
  }
  if (hit.plainLyrics) {
    const lines = spreadPlain(hit.plainLyrics, durationMs);
    if (lines.length) return { status: 'plain', lines, source: 'LRCLIB' };
  }
  return { status: 'none', source: 'LRCLIB' };
}

async function fetchLyrics(track) {
  const key = track.id;
  if (cache.has(key)) return cache.get(key);
  let out;
  try {
    const q = new URLSearchParams({
      track_name: track.name,
      artist_name: track.artists[0] || '',
      album_name: track.album || '',
      duration: String(Math.round(track.durationMs / 1000)),
    });
    let hit = await getJson(`${BASE}/get?${q}`);
    if (!hit) {
      const sq = new URLSearchParams({ track_name: track.name, artist_name: track.artists[0] || '' });
      const list = (await getJson(`${BASE}/search?${sq}`)) || [];
      const want = track.durationMs / 1000;
      hit = list
        .filter((r) => Math.abs((r.duration || 0) - want) <= 4)
        .sort((a, b) => Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics))[0];
    }
    out = shape(hit, track.durationMs);
  } catch (e) {
    return { status: 'error', source: 'LRCLIB' }; // not cached, so a retry is possible
  }
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  cache.set(key, out);
  return out;
}

module.exports = { fetchLyrics };
