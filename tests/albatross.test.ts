import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseLibrary } from '../src/audio/gull/library';
import { planCall, mulberry32 } from '../src/audio/gull/voice';
import { decodeSf, synthSf } from '../src/audio/gull/sf';

const lib = parseLibrary(new Uint8Array(gunzipSync(readFileSync('public/albatross.bin.gz'))), ['greet'], (b) => decodeSf(b));

describe('the albatross pair at the nest', () => {
  it('has a greeting in every length, from a short pulse to a whirr, from several recordings', () => {
    expect(lib.voices.length).toBeGreaterThanOrEqual(4);
    expect(lib.notes.length).toBeGreaterThanOrEqual(40);
    const d = lib.notes.map((n) => n.dur);
    expect(Math.min(...d)).toBeLessThan(0.2);
    expect(Math.max(...d)).toBeGreaterThan(1.0);
  });
  it('rebuilds notes as finite, audible, unclipped sound of the stored length', () => {
    for (const n of lib.notes.filter((_, i) => i % 6 === 0)) {
      const y = synthSf(n.recipe as never, { seed: 2, rounds: 4 });
      expect(y.every(Number.isFinite)).toBe(true);
      let p = 0; for (const v of y) p = Math.max(p, Math.abs(v));
      expect(p).toBeGreaterThan(0.03); expect(p).toBeLessThan(1.5);
      expect(Math.abs(y.length / 44100 - n.dur)).toBeLessThan(0.12);
    }
  });
  it('a greeting is two to seven notes from one bird, in order, not overlapping wildly', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const p = planCall(lib, 'greet', mulberry32(seed), [2, 7])!;
      expect(p.notes.length).toBeGreaterThanOrEqual(2); expect(p.notes.length).toBeLessThanOrEqual(7);
      expect(new Set(p.notes.map((n) => n.note.voice)).size).toBe(1);
      for (let i = 1; i < p.notes.length; i++) expect(p.notes[i]!.at).toBeGreaterThanOrEqual(p.notes[i - 1]!.at);
    }
  });
});
