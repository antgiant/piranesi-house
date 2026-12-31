import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseLibrary } from '../src/audio/gull/library';
import { planCall, mulberry32 } from '../src/audio/gull/voice';
import { decodeSf, synthSf } from '../src/audio/gull/sf';
import { speciesFor } from '../src/audio/engine';

const lib = parseLibrary(new Uint8Array(gunzipSync(readFileSync('public/buzzard.bin.gz'))), ['mew'], (b) => decodeSf(b));

describe('the common buzzard library', () => {
  it('has the mews of ten English birds, a few notes each, a fraction of a second to two seconds long', () => {
    expect(lib.voices.length).toBe(10);
    expect(lib.notes.length).toBeGreaterThanOrEqual(15);
    for (const n of lib.notes) { expect(n.dur).toBeGreaterThan(0.07); expect(n.dur).toBeLessThan(2.1); }
  });
  it('rebuilds a mew as finite, audible, unclipped sound of the stored length', () => {
    for (const n of lib.notes.slice(0, 8)) {
      const y = synthSf(n.recipe as never, { seed: 2, rounds: 4 });
      expect(y.every(Number.isFinite)).toBe(true);
      let p = 0; for (const v of y) p = Math.max(p, Math.abs(v));
      expect(p).toBeGreaterThan(0.05); expect(p).toBeLessThan(1.5);
      expect(Math.abs(y.length / 44100 - n.dur)).toBeLessThan(0.12);
    }
  });
  it('a call is one mew from one bird, and the calls differ', () => {
    const seen = new Set<unknown>();
    for (let seed = 1; seed <= 30; seed++) { const p = planCall(lib, 'mew', mulberry32(seed), [1, 1])!; expect(p.notes.length).toBe(1); seen.add(p.notes[0]!.note); }
    expect(seen.size).toBeGreaterThanOrEqual(5);
  });
  it('is the voice of a hunted hall, and only of that', () => {
    expect(speciesFor('hunted')).toEqual(['buzzard']);
    expect(speciesFor('nesting')).not.toContain('buzzard');
  });
});
