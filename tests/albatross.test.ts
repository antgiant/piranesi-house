import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseLibrary } from '../src/audio/gull/library';
import { planCall, mulberry32 } from '../src/audio/gull/voice';
import { decodeClaps, synthClaps } from '../src/audio/gull/claps';

const lib = parseLibrary(new Uint8Array(gunzipSync(readFileSync('public/albatross.bin.gz'))), ['clap'], (b) => decodeClaps(b));

describe('the albatross bill clapping', () => {
  it('is whole real trains of the northern royal albatross: a few claps each, a fraction of a second to two seconds', () => {
    expect(lib.voices.length).toBe(1);
    expect(lib.notes.length).toBeGreaterThanOrEqual(8);
    for (const n of lib.notes) { expect(n.dur).toBeGreaterThan(0.15); expect(n.dur).toBeLessThan(2.5); expect((n.recipe as { claps: unknown[] }).claps.length).toBeGreaterThanOrEqual(3); }
  });
  it('rebuilds a train as finite, audible, unclipped sound of its stored length, with each clap having a body', () => {
    for (const n of lib.notes) {
      const y = synthClaps(n.recipe as never, { seed: 2 });
      expect(y.every(Number.isFinite)).toBe(true);
      let p = 0; for (const v of y) p = Math.max(p, Math.abs(v));
      expect(p).toBeGreaterThan(0.05); expect(p).toBeLessThan(1.5);
      expect(Math.abs(y.length / 44100 - n.dur)).toBeLessThan(0.08);
      for (const c of (n.recipe as { claps: { clap: { modes: unknown[] } }[] }).claps) expect(c.clap.modes.length).toBeGreaterThan(0);
    }
  });
  it('a call is one whole train, and the calls differ', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      const p = planCall(lib, 'clap', mulberry32(seed), [1, 1])!;
      expect(p.notes.length).toBe(1);
      seen.add(lib.notes.indexOf(p.notes[0]!.note));
    }
    expect(seen.size).toBeGreaterThanOrEqual(6);
  });
});
