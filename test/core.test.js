'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { makePkce, parseLrc, buildWords, spreadPlain, metadataLines, normalizeNowPlaying, b64url } = require('../core');

test('PKCE challenge is base64url(SHA256(verifier)) and verifier length is valid', () => {
  const p = makePkce();
  assert.ok(p.verifier.length >= 43 && p.verifier.length <= 128);
  assert.match(p.verifier, /^[A-Za-z0-9_-]+$/);
  assert.strictEqual(p.challenge, b64url(crypto.createHash('sha256').update(p.verifier).digest()));
  assert.notStrictEqual(makePkce().state, p.state);
});

test('parseLrc handles timestamps, multiple tags, fractions and blank end markers', () => {
  const lines = parseLrc('[00:10.50] Hello world\n[00:14.00]\n[00:20.5][01:00.25] Again now\n[ar: x]\n', 90000);
  assert.deepStrictEqual(lines.map((l) => [l.t, l.text]), [[10500, 'Hello world'], [20500, 'Again now'], [60250, 'Again now']]);
  assert.strictEqual(lines[0].end, 14000);
});

test('buildWords spans the window in order with no overlaps', () => {
  const w = buildWords('one three fifteen', 1000, 3000);
  assert.strictEqual(w.length, 3);
  assert.ok(w[0].s === 1000 && w[2].e <= 4000);
  for (let i = 1; i < w.length; i++) assert.ok(w[i].s >= w[i - 1].s);
});

test('spreadPlain and metadataLines produce monotonic timelines', () => {
  const p = spreadPlain('a b\nc d\ne f', 60000);
  assert.strictEqual(p.length, 3); assert.ok(p[1].t > p[0].t);
  const m = metadataLines({ name: 'T', artists: ['A'], album: 'Al', durationMs: 20000 });
  assert.ok(m.length >= 6 && m[1].t > m[0].t);
  assert.deepStrictEqual(spreadPlain('', 1000), []);
});

test('normalizeNowPlaying maps tracks, episodes and empty payloads', () => {
  const n = normalizeNowPlaying({ is_playing: true, progress_ms: 5, item: { id: 'x', type: 'track', name: 'N', duration_ms: 9, artists: [{ name: 'A' }, { name: 'B' }], album: { name: 'Al', images: [{ url: 'big' }, { url: 'mid' }] } } });
  assert.deepStrictEqual([n.isPlaying, n.progressMs, n.track.artists, n.track.art], [true, 5, ['A', 'B'], 'mid']);
  assert.strictEqual(normalizeNowPlaying({ item: null }), null);
  const e = normalizeNowPlaying({ item: { id: 'e', type: 'episode', name: 'Ep', show: { name: 'Show' }, images: [{ url: 'i' }] } });
  assert.strictEqual(e.track.type, 'episode');
});
