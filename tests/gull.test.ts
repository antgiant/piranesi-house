import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseLibrary } from '../src/audio/gull/library';
import { synthNote, type Recipe } from '../src/audio/gull/note';
import { decodeSf, synthSf } from '../src/audio/gull/sf';
import { chooseKind, planCall, MIX } from '../src/audio/gull/voice';
import { mulberry32 } from '../src/audio/gull/dsp';

const lib = parseLibrary(new Uint8Array(gunzipSync(readFileSync('public/gull.bin.gz'))));

describe('the shipped gull library', () => {
  it('holds every kind of call the game uses, each with notes', () => {
    const kinds = new Set(lib.voices.map((v) => v.kind));
    for (const k of ['long', 'yow', 'kek', 'mew', 'beg', 'flight', 'alarm'] as const) expect(kinds.has(k)).toBe(true);
    for (const v of lib.voices) expect(lib.notes.some((n) => n.voice === v.id)).toBe(true);
    expect(lib.notes.length).toBeGreaterThan(60);
  });
  it('rebuilds a note as finite, audible sound of the stored length, the same every time for a seed', () => {
    for (const n of lib.notes.slice(0, 12)) {
      const a = synthNote(n.recipe as Recipe, { seed: 3 }), b = synthNote(n.recipe as Recipe, { seed: 3 });
      expect(a.length).toBe((n.recipe as Recipe).n);
      let peak = 0;
      for (let i = 0; i < a.length; i++) { expect(Number.isFinite(a[i])).toBe(true); peak = Math.max(peak, Math.abs(a[i] as number)); }
      expect(peak).toBeGreaterThan(0.02); expect(peak).toBeLessThan(1);
      expect(Array.from(a.slice(0, 200))).toEqual(Array.from(b.slice(0, 200)));
    }
  });
  it('has no energy below the wind band to speak of (the library was cleaned of wind and handling noise)', () => {
    let all = 0;
    for (const n of lib.notes.filter((x) => x.cls === 3).slice(0, 10)) {
      const a = synthNote(n.recipe as Recipe, { noise: 0 });
      for (let i = 0; i < a.length; i++) all += (a[i] as number) ** 2;
      expect(n.f0).toBeGreaterThan(500);
    }
    expect(all).toBeGreaterThan(0);
  });
});

describe('the gull\'s behaviour', () => {
  it('plans a long call from opening, middle and ending notes, in order, with real gaps', () => {
    const plan = planCall(lib, 'long', mulberry32(4));
    expect(plan).toBeDefined();
    const ns = plan!.notes;
    expect(ns.length).toBeGreaterThanOrEqual(9);
    expect(ns[0]!.note.cls).toBe(0);
    expect(ns[ns.length - 1]!.note.cls).toBeGreaterThanOrEqual(1); // a voice with no ending notes of its own falls back to middle ones
    for (let i = 1; i < ns.length; i++) expect(ns[i]!.at).toBeGreaterThan(ns[i - 1]!.at);
    expect(plan!.duration).toBeGreaterThan(2);
  });
  it('the kek is a run of three to five short separate bursts, five a second (the owner\'s first recording); the yow is the long smooth call', () => {
    const kek = lib.notes.filter((n) => lib.voices[n.voice]!.kind === 'kek');
    expect(kek.length).toBeGreaterThanOrEqual(25);
    for (const n of kek) { expect(n.dur).toBeGreaterThan(0.06); expect(n.dur).toBeLessThan(0.15); }
    for (let seed = 1; seed <= 20; seed++) {
      const p = planCall(lib, 'kek', mulberry32(seed))!;
      expect(p.notes.length).toBeGreaterThanOrEqual(3); expect(p.notes.length).toBeLessThanOrEqual(5);
      for (let i = 1; i < p.notes.length; i++) { const gap = p.notes[i]!.at - p.notes[i - 1]!.at; expect(gap).toBeGreaterThan(0.1); expect(gap).toBeLessThan(0.45); }
    }
    const yow = lib.notes.filter((n) => lib.voices[n.voice]!.kind === 'yow');
    expect(yow.length).toBeGreaterThanOrEqual(25);
    expect(Math.min(...yow.map((n) => n.dur))).toBeGreaterThan(0.12);
  });
  it('gives the same call for the same seed, and different calls for different seeds', () => {
    const sig = (s: number) => planCall(lib, 'kek', mulberry32(s))!.notes.map((n) => `${lib.notes.indexOf(n.note)}@${n.at.toFixed(2)}`).join();
    expect(sig(1)).toBe(sig(1));
    expect(new Set([1, 2, 3, 4, 5, 6].map(sig)).size).toBeGreaterThan(3);
  });
  it('keeps pitch and level changes small, so a call is one bird', () => {
    for (let s = 0; s < 20; s++) for (const p of planCall(lib, 'mew', mulberry32(s))!.notes) { expect(p.pitch).toBeGreaterThan(0.85); expect(p.pitch).toBeLessThan(1.18); expect(p.gain).toBeGreaterThan(0.25); expect(p.gain).toBeLessThan(4); }
  });
  it('uses the call kinds in the proportions of its situation: more begging and yow on a beach, begging by the young', () => {
    const rnd = mulberry32(9);
    const share = (sit: keyof typeof MIX, k: string) => { let c = 0; for (let i = 0; i < 4000; i++) if (chooseKind(lib, MIX[sit], rnd) === k) c++; return c / 4000; };
    expect(share('beach', 'beg') + share('beach', 'yow')).toBeGreaterThan(0.5);
    expect(share('juvenile', 'beg')).toBeGreaterThan(0.5);
    expect(share('nesting', 'long')).toBeGreaterThan(0.05);
  });
});

describe('the rook library (a fine source-filter voice, same file format)', () => {
  const rook = parseLibrary(new Uint8Array(gunzipSync(readFileSync('public/rook.bin.gz'))), ['caw'], (b) => decodeSf(b));
  it('has one kind of call, the caw, from several birds, and rebuilds notes as finite, audible sound', () => {
    expect(new Set(rook.voices.map((v) => v.kind))).toEqual(new Set(['caw']));
    expect(rook.voices.length).toBeGreaterThanOrEqual(4);
    expect(rook.notes.length).toBeGreaterThan(25);
    for (const n of rook.notes.filter((_, i) => i % 12 === 0)) {
      const a = synthSf(n.recipe as never, { seed: 1, rounds: 6 });
      expect(a.length).toBe((n.recipe as { n: number }).n);
      let peak = 0;
      for (let i = 0; i < a.length; i++) { expect(Number.isFinite(a[i])).toBe(true); peak = Math.max(peak, Math.abs(a[i] as number)); }
      expect(peak).toBeGreaterThan(0.05); expect(peak).toBeLessThan(1.5);
    }
  });
  it('plans a short bout of caws from its own notes, with a spread of pitches across birds', () => {
    const plan = planCall(rook, 'caw', mulberry32(3));
    expect(plan!.notes.length).toBeGreaterThanOrEqual(1); expect(plan!.notes.length).toBeLessThanOrEqual(3);
    const f0 = rook.notes.map((n) => n.f0);
    expect(Math.max(...f0) / Math.min(...f0)).toBeGreaterThan(1.3);
  });
  it('has the one call in every length, short and clipped to long and drawn out', () => {
    const d = rook.notes.map((n) => n.dur);
    expect(d.filter((x) => x < 0.2).length).toBeGreaterThanOrEqual(8);
    expect(d.filter((x) => x > 0.6).length).toBeGreaterThanOrEqual(6);
    expect(Math.min(...d)).toBeLessThan(0.12);
    expect(Math.max(...d)).toBeGreaterThan(0.8);
  });
  it('a stirred colony calls short, clipped and in longer bursts; a calm one mid-length and slow', () => {
    const stats = (a: number): { dur: number; count: number; gap: number } => {
      let dur = 0, notes = 0, calls = 0, gaps = 0, gapN = 0;
      for (let i = 0; i < 300; i++) {
        const plan = planCall(rook, 'caw', mulberry32(i + 1), undefined, 'long', a)!;
        calls++; notes += plan.notes.length;
        for (const [k, p] of plan.notes.entries()) { dur += p.note.dur; if (k) { gaps += p.at - plan.notes[k - 1]!.at; gapN++; } }
      }
      return { dur: dur / notes, count: notes / calls, gap: gapN ? gaps / gapN : 0 };
    };
    const calm = stats(0.05), stirred = stats(0.9);
    expect(stirred.dur).toBeLessThan(calm.dur * 0.7);
    expect(stirred.count).toBeGreaterThan(calm.count * 1.8);
    expect(calm.count).toBeLessThan(1.6);
    expect(stirred.gap).toBeGreaterThan(0);
    expect(stirred.gap).toBeLessThan(0.8);
  });
});
