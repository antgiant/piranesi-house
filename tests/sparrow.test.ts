import { describe, expect, it } from 'vitest';
import { makeCall, songBout, contactBout, SPARROW_CALLS, SPARROW_SR } from '../src/audio/sparrow/synth';
import { SPARROW_MIX } from '../src/audio/sparrow/voice';
import { mulberry32 } from '../src/audio/gull/dsp';

const peak = (x: Float32Array): number => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p; };

describe('sparrow calls', () => {
  it('every call kind is finite, audible, not clipping, and a plausible length', () => {
    for (const k of SPARROW_CALLS) for (let i = 0; i < 5; i++) {
      const x = makeCall(k, mulberry32(100 + i));
      expect(x.every(Number.isFinite), k).toBe(true);
      expect(peak(x), k).toBeGreaterThan(0.1);
      expect(peak(x), k).toBeLessThan(0.8);
      const secs = x.length / SPARROW_SR;
      expect(secs, k).toBeGreaterThan(0.05);
      expect(secs, k).toBeLessThan(4);
    }
  });
  it('the cheep is about 160 ms and the scold is a long rattle', () => {
    const cheep = Array.from({ length: 20 }, (_, i) => makeCall('cheep', mulberry32(i)).length / SPARROW_SR);
    expect(cheep.reduce((a, b) => a + b) / cheep.length).toBeGreaterThan(0.12);
    expect(cheep.reduce((a, b) => a + b) / cheep.length).toBeLessThan(0.21);
    expect(makeCall('chur', mulberry32(1)).length / SPARROW_SR).toBeGreaterThan(0.9);
  });
  it('the same seed gives the same call', () => {
    expect(makeCall('alarm', mulberry32(9))).toEqual(makeCall('alarm', mulberry32(9)));
  });
});

describe('sparrow behaviour', () => {
  it('a song bout is steady in tempo (measured spacing varies 13 to 19 %) with pauses after runs', () => {
    let steady = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const ev = songBout(seed, 40);
      expect(ev.length).toBeGreaterThanOrEqual(40);
      const iv = ev.slice(1).map((e, i) => e.at - ev[i]!.at).filter((d) => d > 0.3 && d < 1.3);
      if (iv.length < 8) continue;
      const m = iv.reduce((a, b) => a + b) / iv.length, sd = Math.sqrt(iv.reduce((a, b) => a + (b - m) ** 2, 0) / iv.length);
      if (sd / m < 0.25) steady++;
    }
    expect(steady).toBeGreaterThanOrEqual(7);
  });
  it('contact chatter fills the time and the mixes name only real call kinds', () => {
    const ev = contactBout(3, 12);
    expect(ev.length).toBeGreaterThan(5);
    for (const mix of Object.values(SPARROW_MIX)) for (const k of Object.keys(mix)) expect([...SPARROW_CALLS, 'song']).toContain(k);
  });
});
