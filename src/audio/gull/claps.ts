// @ts-nocheck -- numeric kernel (the repo's noUncheckedIndexedAccess would need a ! on every array read)
// The albatross's bill clap: a band-envelope noise model (scripts/birds/clap_model.py). A clap is the level of each of 20 log-spaced bands
// (600 Hz to 16 kHz) every 2 ms, with the room's noise taken out; it is rebuilt as band-passed noise at those levels. Only the measured
// levels are stored, nothing of the recording.
import { mulberry32 } from './dsp';

const SR = 44100, NB = 20, HOP = 88, STEP_DB = 3, DB0 = -100, Q = 6, F_LO = 600, F_HI = 16000;
const CENTRES: number[] = Array.from({ length: NB }, (_, k) => Math.sqrt(F_LO * (F_HI / F_LO) ** (k / NB) * F_LO * (F_HI / F_LO) ** ((k + 1) / NB)));

export interface ClapNote { nf: number; q: Uint8Array }

function vi(b: Uint8Array, o: { i: number }): number {
  let n = 0, sh = 0;
  for (;;) { const c = b[o.i++]; n += (c & 0x7f) * 2 ** sh; sh += 7; if (c < 0x80) return n; }
}

/** Unpack one clap's bytes (clap_ship.pack): the frame count, then per band the first level code and the zigzag deltas. */
export function decodeClaps(b: Uint8Array): ClapNote {
  const o = { i: 0 };
  const nf = vi(b, o), q = new Uint8Array(NB * nf);
  for (let k = 0; k < NB; k++) {
    let v = vi(b, o); q[k * nf] = v;
    for (let j = 1; j < nf; j++) { const z = vi(b, o); v += z % 2 ? -(z + 1) / 2 : z / 2; q[k * nf + j] = v; }
  }
  return { nf, q };
}

/** Rebuild a clap as samples. */
export function synthClaps(n: ClapNote, opts: { seed?: number } = {}): Float32Array<ArrayBuffer> {
  const { nf, q } = n, len = nf * HOP + HOP, warm = 3000;
  const rnd = mulberry32(opts.seed ?? 2);
  const w = new Float64Array(len + warm);
  for (let i = 0; i < w.length; i += 2) { const u = Math.max(rnd(), 1e-12), r = Math.sqrt(-2 * Math.log(u)), t = 2 * Math.PI * rnd(); w[i] = r * Math.cos(t); if (i + 1 < w.length) w[i + 1] = r * Math.sin(t); }
  const out = new Float32Array(len), y = new Float64Array(len + warm);
  for (let k = 0; k < NB; k++) {
    // the band's level, interpolated between the 2 ms frames (silent outside the note)
    let any = false; for (let j = 0; j < nf; j++) if (q[k * nf + j] > 0) { any = true; break; }
    if (!any) continue;
    const w0 = 2 * Math.PI * CENTRES[k] / SR, al = Math.sin(w0) / (2 * Q), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w0) / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, ss = 0;
    for (let i = 0; i < w.length; i++) { const x0 = w[i], v = b0 * x0 - b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x0; y2 = y1; y1 = v; y[i] = v; if (i >= warm) ss += v * v; }
    const norm = 1 / (Math.sqrt(ss / len) + 1e-12);
    for (let i = 0; i < len; i++) {
      const f = (i - HOP / 2) / HOP, j0 = Math.floor(f), fr = f - j0;
      const lv = (j: number) => (j < 0 || j >= nf || q[k * nf + j] === 0 ? 0 : 10 ** ((DB0 + q[k * nf + j] * STEP_DB) / 20));
      out[i] += y[i + warm] * norm * (lv(j0) * (1 - fr) + lv(j0 + 1) * fr);
    }
  }
  return out;
}
