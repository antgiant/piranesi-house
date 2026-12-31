// Render a real hall through the real world, director and engine (offline, Chromium via Playwright), in one of two stems, so synthesised gull
// calls can be heard IN the House: through its own reverb, high-cut and bass stage, among its own sea, tide, wind, falls and drips.
//
//   node scripts/audition/with-gulls.mjs <outdir> <name> <ambience|gull|game> <secs> <stairs|leaks> [gullWav|birdMode] [seed]
//
//   ambience   everything the hall makes (sea, tide, wind, falls, leaks, doors, drips) and no birds.
//   stairs     a stair hall with a tide draining down it, rain, leaks and doors: a busy mix. leaks: a big hall with drips and the sea: a quieter one.
//   game       the engine's own gulls (the shipped library, public/gull.bin.gz) calling in the situation named instead of a wav: soaring, shore, nesting, chick or feeding, with the hall's sounds on
//   gull       only the gull clip (a 16-bit PCM stereo WAV, any rate), played into the engine's mix bus, with everything else muted.
//
// The engine is linear (no compressor), so ambience + gain x gull is exactly the mix with both on: the balance is chosen afterwards.
// The listener stands still at one end of the hall (the same place every render). Writes a 32-bit float stereo 48 kHz WAV and prints the hall.
// Reference recordings are never kept in the repository: the gull clips come from the scratch folder.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(ROOT);
const { chromium } = require('playwright');
const [, , outDir, name, stem, secsArg, scenario, gullPath, seed = 'the-house'] = process.argv;

function readWav(path) {                                       // 16-bit PCM stereo -> interleaved float32, plus the rate
  const b = readFileSync(path);
  let p = 12, rate = 44100, ch = 2, data = null;
  while (p < b.length - 8) {
    const id = b.toString('ascii', p, p + 4), len = b.readUInt32LE(p + 4);
    if (id === 'fmt ') { ch = b.readUInt16LE(p + 10); rate = b.readUInt32LE(p + 12); }
    if (id === 'data') { data = b.subarray(p + 8, p + 8 + len); break; }
    p += 8 + len + (len & 1);
  }
  const n = data.length / 2, f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = data.readInt16LE(i * 2) / 32768;
  return { rate, ch, f };
}
const gull = stem === 'gull' ? readWav(gullPath) : null;
const species = (process.env.SPECIES ?? 'gull');
const libB64 = stem === 'game' && species !== 'sparrow' ? gunzipSync(readFileSync(ROOT + `public/${species}.bin.gz`)).toString('base64') : '';
const gullB64 = gull ? Buffer.from(gull.f.buffer).toString('base64') : '';

const tmp = mkdtempSync(`${tmpdir()}/withgulls-`);
writeFileSync(`${tmp}/entry.ts`, `
import { AudioEngine } from '${ROOT}src/audio/engine';
import { audioFor } from '${ROOT}src/audio/director';
import { createWorld } from '${ROOT}src/world/world';
import { getHall } from '${ROOT}src/world/hall';
import { sceneAtWorldTime } from '${ROOT}src/sim/scene';
import { MS } from '${ROOT}src/sim/time';
import { wallPoint, headingOfMove } from '${ROOT}src/audio/pose';
import { GullVoice } from '${ROOT}src/audio/gull/voice';
import { parseLibrary } from '${ROOT}src/audio/gull/library';
import { decodeSf, synthSf } from '${ROOT}src/audio/gull/sf';
import { decodeTracks, synthTracks } from '${ROOT}src/audio/gull/tracks';
import { decodeClaps, synthClaps } from '${ROOT}src/audio/gull/claps';
import { vestibuleCell } from '${ROOT}src/world/layout';
import { leaksOf } from '${ROOT}src/world/leaks';
import { hydrologyAt } from '${ROOT}src/sim/hydrology';
Object.assign(window as any, { AudioEngine, audioFor, createWorld, getHall, sceneAtWorldTime, MS, wallPoint, headingOfMove, vestibuleCell, leaksOf, hydrologyAt, GullVoice, parseLibrary, decodeSf, decodeTracks, synthTracks, synthSf, decodeClaps, synthClaps });
`);
execFileSync(`${ROOT}node_modules/.bin/esbuild`, [`${tmp}/entry.ts`, '--bundle', '--format=iife', `--outfile=${tmp}/w.js`, '--log-level=error']);
const code = readFileSync(`${tmp}/w.js`, 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html></html>');
await page.addScriptTag({ content: code });
const r = await page.evaluate(async ([stem, seed, secs, gullB64, gullRate, gullCh, scenario, libB64, birdMode, species, solo, mute, prewarm]) => {
  let rs = 12345; Math.random = () => { rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0; return rs / 4294967296; };
  window.setTimeout = () => 0;                                  // the engine tears a voice down with a timer; here the whole scene is built first and rendered after, so the timers must never fire
  const w = createWorld(seed);
  // the same halls as walk.mjs's "stairs" and "leaks" scenarios; the listener stands still at the far end
  let pick = null, far, mid;
  if (scenario === 'stairs') {
    let best = -1;
    for (let n = 1; n <= 24; n++) {
      const v = vestibuleCell(w, n); if (!v) continue;
      const hh = getHall(w, v.x, v.y, 1); if (!hh.stairs.length) continue;
      for (let t = MS.hour; t < 60 * MS.day; t += 20 * MS.min) {
        const sc = sceneAtWorldTime(w, v.x, v.y, 1, t, { forecast: false });
        if (sc.tide.depthDm > 3 && sc.tide.depthDm < 12 && sc.tide.trend === 'falling') { const score = 20 - Math.abs(sc.tide.depthDm - 7) + 40 * hydrologyAt(w, t).streams; if (score > best) { best = score; pick = { x: v.x, y: v.y, t }; } }
      }
    }
    if (!pick) return { error: 'no draining vestibule' };
    const hh = getHall(w, pick.x, pick.y, 1), st = hh.stairs[0];
    mid = wallPoint(hh, st.wall, st.pos);
    far = { x: Math.max(2, Math.min(hh.xExtent - 2, hh.xExtent - mid.x)), y: Math.max(2, Math.min(hh.yExtent - 2, hh.yExtent - mid.y)) };
  } else {
    let bestD = -1;
    for (let x = -14; x < 14; x++) for (let y = -14; y < 14; y++) {
      const hh = getHall(w, x, y, 1);
      if (hh.falls || hh.regions.drowned || hh.tags.includes('dark-hall') || hh.xExtent < 120 || hh.stairs.length) continue;
      for (let t = 20 * MS.day; t < 200 * MS.day; t += 6 * MS.hour) { const d = hydrologyAt(w, t).dripping; if (d > bestD) { bestD = d; pick = { x, y, t }; } }
      if (pick) break;
    }
    if (!pick) return { error: 'no suitable hall' };
    const hh = getHall(w, pick.x, pick.y, 1);
    const lk = leaksOf(w, hh).slice().sort((p, q) => q.perMin - p.perMin)[0];
    far = { x: Math.max(3, lk.x - 38), y: Math.max(3, Math.min(hh.yExtent - 3, lk.y + 3)) };
    mid = { x: lk.x, y: lk.y };
  }
  const h = getHall(w, pick.x, pick.y, 1);
  const heading = headingOfMove(far, mid, 0);
  const SR = 48000;
  const OAC = window.OfflineAudioContext;
  window.AudioContext = class extends OAC { constructor() { super(2, SR * secs, SR); this.__t = 0; Object.defineProperty(this, 'currentTime', { get: () => this.__t }); Object.defineProperty(this, 'state', { get: () => 'running' }); } resume() { return Promise.resolve(); } createPanner() { const p = super.createPanner(); p.panningModel = 'equalpower'; Object.defineProperty(p, 'panningModel', { get: () => 'equalpower', set: () => {} }); return p; } };   // hundreds of HRTF panners (the render never tears a voice down) are slow; equal-power ones are not
  const e = new window.AudioEngine();
  const sceneAt = (sec) => {
    const a = audioFor(w, sceneAtWorldTime(w, pick.x, pick.y, 1, pick.t + sec * 1000), { pose: { x: far.x, y: far.y, heading }, facing: 'N' });
    if (stem === 'gull' || (stem === 'game' && solo)) {         // everything else muted: only the gulls, through the hall
      a.wind = { gain: 0, whistle: 0 }; a.birds = { ...a.birds, perMinute: 0 }; for (const p of a.portals) p.birds = { ...p.birds, perMinute: 0 };
      a.leaks = []; a.stairs = { ...a.stairs, flow: 0 }; a.falls = { ...a.falls, gain: 0 }; a.beds = []; a.portals = []; a.sea = { ...a.sea, gain: 0 };
      a.rain = { gain: 0, onWater: 0 }; a.tide = { ...a.tide, kind: 'none', gain: 0 }; a.outside = null; a.thunder = 0;
      a.water = { flow: 0, dripping: 0, overflow: 0, runoff: 0, streams: 0 };
    }
    if (stem === 'game' && mute.length) {                       // only some of the hall's sounds off (for finding what hides the birds)
      if (mute.includes('sea')) a.sea = { ...a.sea, gain: 0 };
      if (mute.includes('rain')) a.rain = { gain: 0, onWater: 0 };
      if (mute.includes('wind')) a.wind = { gain: 0, whistle: 0 };
      if (mute.includes('leaks')) { a.leaks = []; a.water = { flow: 0, dripping: 0, overflow: 0, runoff: 0, streams: 0 }; }
      if (mute.includes('beds')) { a.beds = []; a.portals = []; }
      if (mute.includes('tide')) a.tide = { ...a.tide, kind: 'none', gain: 0 };
    }
    if (stem === 'game') {                               // everything, with the gulls of the chosen situation
      a.birds = { ...a.birds, mode: birdMode, perMinute: species === 'blackbird' ? 12 : species === 'owl' ? 120 : species === 'albatross' ? 10 : species === 'buzzard' ? 20 : birdMode === 'nesting' || birdMode === 'noisy' ? 110 : 40, loudness: species === 'blackbird' ? 0.5 : 0.7, season: { ...(a.birds.season ?? {}), owls: true, songbirds: true } }; for (const p of a.portals) p.birds = { ...p.birds, perMinute: 0 };
    } else {                                                    // the hall's own sounds, no birds
      a.birds = { ...a.birds, perMinute: 0 }; for (const p of a.portals) p.birds = { ...p.birds, perMinute: 0 };
    }
    return a;
  };
  const first = sceneAt(0);
  e.setScene(first);
  await e.start();
  const ctx = e.ctx;
  if (stem === 'game' && species !== 'sparrow') {
    const bin = atob(libB64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const bb = species === 'blackbird', rk = species === 'rook', ow = species === 'owl', al = species === 'albatross', bz = species === 'buzzard';
    e.voices2.set(species, bb
      ? new window.GullVoice(window.parseLibrary(u8, ['song', 'alarm'], (b, lv) => (lv === 9 ? window.decodeTracks(b) : window.decodeSf(b))), ctx, (n) => (n.level === 9 ? window.synthTracks(n.recipe) : window.synthSf(n.recipe, { seed: 2 })), 500, { ordered: ['song', 'alarm'], afterEnd: ['song', 'alarm'], bout: { song: [4, 9], alarm: [3, 9] } })
      : al ? new window.GullVoice(window.parseLibrary(u8, ['clap'], (b) => window.decodeClaps(b)), ctx, (n) => window.synthClaps(n.recipe, { seed: 2 }), 50, { bout: { clap: [1, 1] } })
      : bz ? new window.GullVoice(window.parseLibrary(u8, ['mew'], (b) => window.decodeSf(b)), ctx, (n) => window.synthSf(n.recipe, { seed: 2, rounds: 12 }), 500, { bout: { mew: [1, 1] } })
      : ow ? new window.GullVoice(window.parseLibrary(u8, ['screech'], (b) => window.decodeSf(b)), ctx, (n) => window.synthSf(n.recipe, { seed: 2, rounds: 12 }), 300, { bout: { screech: [1, 1] } })
      : new window.GullVoice(window.parseLibrary(u8, ...(rk ? [['caw'], (b) => window.decodeSf(b)] : [])), ctx, rk ? (n) => window.synthSf(n.recipe, { seed: 2 }) : undefined, rk ? 120 : 450));
  }
  if (stem === 'gull') {
    const bin = atob(gullB64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const fl = new Float32Array(u8.buffer), n = fl.length / gullCh;
    const buf = ctx.createBuffer(2, n, gullRate);
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) d[i] = fl[i * gullCh + Math.min(c, gullCh - 1)]; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.connect(e.bus); src.start(1.0);
  }
  if (species === 'sparrow') { const c = e.constructor; }
  const logs = []; const gvv = e.voices2.get(species); if (gvv) { const pl = gvv.play.bind(gvv); gvv.play = (plan, t, loud, out, dop) => { logs.push([+t.toFixed(1), +loud.toFixed(3), plan.notes.length, +plan.notes[0].gain.toFixed(2), +plan.notes[0].pitch.toFixed(3), plan.notes[0].at]); return pl(plan, t, loud, out, dop); }; }
  if (prewarm && gvv) for (const n of gvv.lib.notes) gvv.buffer(n);
  if (species === 'blackbird' || species === 'owl' || species === 'albatross' || species === 'buzzard') { const ob = e.bird.bind(e); e.bird = (sp, ...r) => ob(species, ...r); }     // the sheltering scene picks sparrows and rooks too: here every call is the blackbird's
  const starts = []; const cbs = ctx.createBufferSource.bind(ctx); ctx.createBufferSource = () => { const n = cbs(); const st = n.start.bind(n); n.start = (w) => { starts.push(+(w ?? 0).toFixed(2)); return st(w); }; return n; };
  for (let t = 0; t < secs - 0.01; t += 0.2) {
    ctx.__t = t;
    if (Math.abs(t - Math.round(t)) < 0.01) e.setScene(sceneAt(t));
    e.tickEvents();
  }
  ctx.__t = 0;
  const b = await ctx.startRendering();
  const sc = first;
  const gv0 = e.voices2.get(species); const gv = gv0 && gv0.cache ? gv0 : null; const calls = JSON.stringify(logs.filter((_, i) => i < 4 || i % 40 === 0)) + ' ' + starts.length + ' starts first=' + starts.slice(0, 8).join(',') + ' last=' + starts.slice(-3).join(',') + ' calls=' + e.stats().calls + ' cachedNotes=' + (gv ? gv.cache.size : 'none') + ' peaks=' + (gv ? [...gv.cache.values()].slice(0, 6).map((b) => Math.max(...b.getChannelData(0).slice(0, 20000).map(Math.abs)).toFixed(2)).join(',') : '') + ' lib=' + (gv ? gv.lib.notes.length + '/' + gv.lib.voices.map((v) => v.kind).join(',') : ''); return { calls, hall: { x: pick.x, y: pick.y, size: [Math.round(h.xExtent), Math.round(h.yExtent)], reverb: sc.reverb, sea: sc.sea.gain, tide: sc.tide.kind, rain: sc.rain.gain, stairs: sc.stairs.flow, wind: +sc.wind.gain.toFixed(2), falls: +sc.falls.gain.toFixed(2), portals: sc.portals.length, leaks: sc.leaks.length }, L: Array.from(b.getChannelData(0)), R: Array.from(b.getChannelData(1)), sr: SR };
}, [stem, seed, +secsArg, gullB64, gull ? gull.rate : 0, gull ? gull.ch : 0, scenario, libB64, gullPath, species, !!process.env.SOLO, (process.env.MUTE ?? '').split(',').filter(Boolean), !!process.env.PREWARM]);
if (r.error) { console.error(r.error); process.exit(1); }
const n = r.L.length, buf = Buffer.alloc(44 + n * 8);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 8, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(3, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(r.sr, 24); buf.writeUInt32LE(r.sr * 8, 28); buf.writeUInt16LE(8, 32); buf.writeUInt16LE(32, 34); buf.write('data', 36); buf.writeUInt32LE(n * 8, 40);
for (let i = 0; i < n; i++) { buf.writeFloatLE(r.L[i], 44 + i * 8); buf.writeFloatLE(r.R[i], 48 + i * 8); }
writeFileSync(`${outDir}/${name}.wav`, buf);
console.log(JSON.stringify(r.hall)); console.log('bird calls scheduled:', r.calls);
await browser.close();
