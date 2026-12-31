import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseLibrary } from '../src/audio/gull/library';
import { planCall, mulberry32 } from '../src/audio/gull/voice';
import { decodeSf, synthSf } from '../src/audio/gull/sf';

const lib = parseLibrary(new Uint8Array(gunzipSync(readFileSync('public/owl.bin.gz'))), ['screech'], (b) => decodeSf(b));

describe('the barn owl library', () => {
  it('has screeches of about one to two seconds from many birds', () => {
    expect(lib.voices.length).toBeGreaterThanOrEqual(12);
    expect(lib.notes.length).toBeGreaterThanOrEqual(18);
    for (const n of lib.notes) { expect(n.dur).toBeGreaterThan(0.9); expect(n.dur).toBeLessThan(2.1); }
  });
  it('rebuilds a screech as finite, audible, unclipped sound of the stored length', () => {
    for (const n of lib.notes.filter((_, i) => i % 4 === 0)) {
      const y = synthSf(n.recipe as never, { seed: 2, rounds: 4 });
      expect(y.every(Number.isFinite)).toBe(true);
      let p = 0; for (const v of y) p = Math.max(p, Math.abs(v));
      expect(p).toBeGreaterThan(0.05); expect(p).toBeLessThan(1.5);
      expect(Math.abs(y.length / 44100 - n.dur)).toBeLessThan(0.12);
    }
  });
  it('a call is one screech, from one bird', () => {
    for (let seed = 1; seed <= 20; seed++) { const p = planCall(lib, 'screech', mulberry32(seed), [1, 1])!; expect(p.notes.length).toBe(1); }
  });
});
