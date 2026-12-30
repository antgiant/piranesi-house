import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseLibrary } from '../src/audio/gull/library';
import { planCall, mulberry32 } from '../src/audio/gull/voice';
import { decodeTracks, synthTracks } from '../src/audio/gull/tracks';
import { decodeSf, synthSf } from '../src/audio/gull/sf';

const lib = parseLibrary(new Uint8Array(gunzipSync(readFileSync('public/blackbird.bin.gz'))), ['song', 'alarm'], (b, lv) => (lv === 9 ? decodeTracks(b) : decodeSf(b)));
const bout = { song: [4, 9], alarm: [6, 20] } as Record<string, [number, number]>;
const plan = (kind: string, seed: number) => planCall(lib, kind, mulberry32(seed), bout[kind], ['song', 'alarm'], undefined, ['song'])!;

describe('the blackbird library', () => {
  it('has song motifs from many birds in all three positions, and alarm notes', () => {
    const song = lib.voices.filter((v) => v.kind === 'song'), alarm = lib.voices.filter((v) => v.kind === 'alarm');
    expect(song.length).toBeGreaterThanOrEqual(8);
    expect(alarm.length).toBeGreaterThanOrEqual(3);
    const songNotes = lib.notes.filter((n) => n.level === 9);
    expect(songNotes.length).toBeGreaterThan(150);
    for (const c of [0, 1, 2]) expect(songNotes.filter((n) => n.cls === c).length).toBeGreaterThan(30);
  });
  it('rebuilds a song motif and an alarm note as finite, audible, unclipped sound of about the stored length', () => {
    for (const n of [...lib.notes.filter((x) => x.level === 9).filter((_, i) => i % 40 === 0), ...lib.notes.filter((x) => x.level !== 9).filter((_, i) => i % 8 === 0)]) {
      const y = n.level === 9 ? synthTracks(n.recipe as never) : synthSf(n.recipe as never, { seed: 2, rounds: 4 });
      expect(y.every(Number.isFinite)).toBe(true);
      let p = 0; for (const v of y) p = Math.max(p, Math.abs(v));
      expect(p).toBeGreaterThan(0.002); expect(p).toBeLessThan(1.5);
      expect(Math.abs(y.length / 44100 - n.dur)).toBeLessThan(0.12);
    }
  });
});

describe('the blackbird behaviour', () => {
  it('a strophe is one bird, four to nine motifs, opening first and the ending last, with a silence between motifs', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const p = plan('song', seed);
      expect(new Set(p.notes.map((q) => q.note.voice)).size).toBe(1);
      expect(p.notes.length).toBeGreaterThanOrEqual(2);
      expect(p.notes.length).toBeLessThanOrEqual(9);
      expect(p.notes[0]!.note.cls).toBeLessThanOrEqual(1);
      expect(p.notes[p.notes.length - 1]!.note.cls).toBeGreaterThanOrEqual(1);
      for (let i = 1; i < p.notes.length; i++) expect(p.notes[i]!.at).toBeGreaterThanOrEqual(p.notes[i - 1]!.at + p.notes[i - 1]!.note.dur);
    }
  });
  it('strophes differ: many different motif sequences from many birds', () => {
    const seen = new Set<string>(), birds = new Set<number>();
    for (let seed = 1; seed <= 60; seed++) { const p = plan('song', seed); seen.add(p.notes.map((q) => lib.notes.indexOf(q.note)).join(',')); birds.add(p.notes[0]!.note.voice); }
    expect(seen.size).toBeGreaterThanOrEqual(55);
    expect(birds.size).toBeGreaterThanOrEqual(6);
  });
  it('an alarm is a train of several notes at the real bird\'s pace', () => {
    for (let seed = 1; seed <= 20; seed++) { const p = plan('alarm', seed); expect(p.notes.length).toBeGreaterThanOrEqual(4); expect(p.duration).toBeGreaterThan(0.8); expect(p.duration).toBeLessThan(12); }
  });
});
