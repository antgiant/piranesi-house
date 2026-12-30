// @ts-nocheck -- numeric kernel (the repo's noUncheckedIndexedAccess would need a ! on every array read)
// The blackbird's song voice: a sinusoidal-tracks model (scripts/birds/bird_tracks.py). A note is a set of partial tracks, each a frequency curve and a level curve; it is rebuilt as a sum of
// sinusoids with the phase integrated from each track's frequency. Only the curves are stored, nothing of the original waveform.
import { mulberry32 } from './dsp';

const SR = 44100, HOP = 32, NF = 256, D = 2, F_LO = 700, FSTEP = 0.003, ASTEP = 1.5, ADB0 = -110;

export interface TrackNote { len: number; tracks: { t0: number; f: Float32Array; a: Float32Array }[] }

function vi(b: Uint8Array, o: { i: number }): number {
  let n = 0, sh = 0;
  for (;;) { const c = b[o.i++]; n += (c & 0x7f) * 2 ** sh; sh += 7; if (c < 0x80) return n; }
}
const unzz = (z: number): number => (z % 2 ? -(z + 1) / 2 : z / 2);

/** Unpack one note's bytes (bird_tracks.pack). Each track's points are D frames apart, starting at frame t0 * D. */
export function decodeTracks(b: Uint8Array): TrackNote {
  const o = { i: 0 };
  const len = vi(b, o), nt = vi(b, o);
  const tracks = [];
  let prev = 0;
  for (let k = 0; k < nt; k++) {
    prev += vi(b, o);
    const m = vi(b, o), f = new Float32Array(m), a = new Float32Array(m);
    let fq = unzz(vi(b, o)), aq = b[o.i++];
    f[0] = fq; a[0] = aq;
    for (let j = 1; j < m; j++) { fq += unzz(vi(b, o)); f[j] = fq; }
    for (let j = 1; j < m; j++) { aq += unzz(vi(b, o)); a[j] = aq; }
    for (let j = 0; j < m; j++) { f[j] = F_LO * Math.exp(f[j] * FSTEP); a[j] = 10 ** ((a[j] * ASTEP + ADB0) / 20); }
    tracks.push({ t0: prev, f, a });
  }
  return { len, tracks };
}

/** Rebuild a note as samples. */
export function synthTracks(n: TrackNote, opts: { seed?: number } = {}): Float32Array<ArrayBuffer> {
  const y = new Float32Array(n.len + NF);
  const rnd = mulberry32(opts.seed ?? 2);
  for (const tr of n.tracks) {
    const m = tr.f.length;
    // sample positions of the points (frame * HOP + NF/2), with a point of zero level one frame before and after
    const pos = new Float64Array(m + 2), f = new Float64Array(m + 2), a = new Float64Array(m + 2);
    for (let j = 0; j < m; j++) { pos[j + 1] = (tr.t0 + j) * D * HOP + NF / 2; f[j + 1] = tr.f[j]; a[j + 1] = tr.a[j]; }
    pos[0] = pos[1] - HOP; f[0] = f[1]; a[0] = 0;
    pos[m + 1] = pos[m] + HOP; f[m + 1] = f[m]; a[m + 1] = 0;
    let ph = rnd() * 6.283185307179586;
    for (let j = 0; j < m + 1; j++) {
      const s0 = Math.max(0, Math.ceil(pos[j])), s1 = Math.min(y.length, Math.ceil(pos[j + 1])), span = pos[j + 1] - pos[j];
      if (j === 0) ph -= 0;       // (phase starts at the track's first audible point; the fade point carries it)
      for (let s = s0; s < s1; s++) {
        const u = (s - pos[j]) / span, fr = f[j] + (f[j + 1] - f[j]) * u;
        ph += 6.283185307179586 * fr / SR;
        y[s] += (a[j] + (a[j + 1] - a[j]) * u) * Math.sin(ph);
      }
    }
  }
  return y.subarray(0, n.len) as Float32Array<ArrayBuffer>;
}
