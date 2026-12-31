import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseLibrary } from '../src/audio/gull/library';
import { planCall, mulberry32 } from '../src/audio/gull/voice';
import { decodeClaps, synthClaps } from '../src/audio/gull/claps';

const lib = parseLibrary(new Uint8Array(gunzipSync(readFileSync('public/albatross.bin.gz'))), ['clap'], (b) => decodeClaps(b));

describe('the albatross bill clapping', () => {
  it('has the northern royal albatross claps, each a few to a couple of hundred milliseconds, rebuilt with a wooden body', () => {
    expect(lib.voices.length).toBe(1);
    expect(lib.notes.length).toBeGreaterThanOrEqual(25);
    for (const n of lib.notes) { expect(n.dur).toBeGreaterThan(0.004); expect(n.dur).toBeLessThan(0.3); }
  });
  it('every clap has a pitch (the planner follows it; a zero made every choice the last note in the list)', () => {
    for (const n of lib.notes) expect(n.f0).toBeGreaterThan(50);
  });
  it('rebuilds a clap as finite, audible, unclipped sound that dies away', () => {
    for (const n of lib.notes.filter((_, i) => i % 5 === 0)) {
      const y = synthClaps(n.recipe as never, { seed: 2 });
      expect(y.every(Number.isFinite)).toBe(true);
      let p = 0; for (const v of y) p = Math.max(p, Math.abs(v));
      expect(p).toBeGreaterThan(0.03); expect(p).toBeLessThan(1.5);
      expect(Math.abs(y.length / 44100 - n.dur)).toBeLessThan(0.08);
    }
  });
  it('a train is 2 to 9 claps from one bird, in time order, with real gaps between them', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const p = planCall(lib, 'clap', mulberry32(seed), [3, 9], ['clap'], undefined, ['clap'], true)!;
      expect(p.notes.length).toBeGreaterThanOrEqual(2); expect(p.notes.length).toBeLessThanOrEqual(9);
      expect(new Set(p.notes.map((n) => n.note.voice)).size).toBe(1);
      for (let i = 1; i < p.notes.length; i++) expect(p.notes[i]!.at).toBeGreaterThan(p.notes[i - 1]!.at);
      expect(p.duration).toBeLessThan(6);
      // never the same clap three times running: a train of identical claps is a machine gun
      for (let i = 2; i < p.notes.length; i++) expect(p.notes[i]!.note === p.notes[i - 1]!.note && p.notes[i]!.note === p.notes[i - 2]!.note).toBe(false);
      for (let i = 1; i < p.notes.length; i++) expect(p.notes[i]!.note).not.toBe(p.notes[i - 1]!.note);
    }
    // and the trains differ from one another
    const seqs = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) seqs.add(planCall(lib, 'clap', mulberry32(seed), [3, 9], ['clap'], undefined, ['clap'], true)!.notes.map((n) => lib.notes.indexOf(n.note)).join(','));
    expect(seqs.size).toBeGreaterThanOrEqual(25);
    {
    }
  });
});
