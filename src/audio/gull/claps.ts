// @ts-nocheck -- numeric kernel (the repo's noUncheckedIndexedAccess would need a ! on every array read)
// The albatross's bill clap (scripts/birds/clap_model.py): a few damped tones for the hollow, wooden body below 1.4 kHz (frequency, level,
// decay, phase, measured), and for the click above that the level of each log-spaced band every 2 ms (the room's noise taken out), rebuilt as
// band-passed noise. Only the measurements are stored, nothing of the recording.
import { mulberry32 } from './dsp';

const SR = 44100, NB = 28, HOP = 88, STEP_DB = 3, DB0 = -100, Q = 5, F_LO = 60, F_HI = 16000;
const CENTRES: number[] = Array.from({ length: NB }, (_, k) => Math.sqrt(F_LO * (F_HI / F_LO) ** (k / NB) * F_LO * (F_HI / F_LO) ** ((k + 1) / NB)));

const LOW_MAX = 1400, HI0 = CENTRES.findIndex((c) => c >= LOW_MAX), NH = NB - HI0;

export interface Clap { nf: number; padf: number; q: Uint8Array; modes: { f: number; a: number; tau: number; ph: number }[] }
/** A note is a whole real train of claps, each at its frame offset from the train's start. */
export interface ClapNote { claps: { off: number; clap: Clap }[] }

function vi(b: Uint8Array, o: { i: number }): number {
  let n = 0, sh = 0;
  for (;;) { const c = b[o.i++]; n += (c & 0x7f) * 2 ** sh; sh += 7; if (c < 0x80) return n; }
}

/** Unpack one train: the number of claps, then each clap's start frame and its bytes (clap_ship.pack): the modes, the click's start frame, the frame count, then per click band the first level code and the zigzag deltas. */
export function decodeClaps(b: Uint8Array): ClapNote {
  const o = { i: 0 }, nc = b[o.i++], claps = [];
  for (let c = 0; c < nc; c++) { const off = vi(b, o); claps.push({ off, clap: decodeClap(b, o) }); }
  return { claps };
}

function decodeClap(b: Uint8Array, o: { i: number }): Clap {
  const nm = b[o.i++], modes = [];
  for (let m = 0; m < nm; m++) {
    const f = b[o.i] | (b[o.i + 1] << 8), lv = b[o.i + 2], tau = b[o.i + 3] * 0.0005, ph = (b[o.i + 4] / 256) * 2 * Math.PI; o.i += 5;
    modes.push({ f, a: 10 ** ((lv * 0.5 - 100) / 20), tau, ph });
  }
  const padf = b[o.i++], nf = vi(b, o), q = new Uint8Array(NH * nf);
  for (let k = 0; k < NH; k++) {
    let v = vi(b, o); q[k * nf] = v;
    for (let j = 1; j < nf; j++) { const z = vi(b, o); v += z % 2 ? -(z + 1) / 2 : z / 2; q[k * nf + j] = v; }
  }
  return { nf, padf, q, modes };
}

/** Rebuild a train as samples (each clap with its own noise). */
export function synthClaps(n: ClapNote, opts: { seed?: number } = {}): Float32Array<ArrayBuffer> {
  const parts = n.claps.map((c, i) => ({ off: c.off * HOP, y: synthClap(c.clap, (opts.seed ?? 2) + 7 * i) }));
  const out = new Float32Array(Math.max(...parts.map((p) => p.off + p.y.length)));
  for (const p of parts) for (let i = 0; i < p.y.length; i++) out[p.off + i] += p.y[i];
  return out;
}

function synthClap(n: Clap, seed: number): Float32Array<ArrayBuffer> {
  const { nf, q } = n, len = nf * HOP + HOP, warm = 3000;
  const rnd = mulberry32(seed);
  const w = new Float64Array(len + warm);
  for (let i = 0; i < w.length; i += 2) { const u = Math.max(rnd(), 1e-12), r = Math.sqrt(-2 * Math.log(u)), t = 2 * Math.PI * rnd(); w[i] = r * Math.cos(t); if (i + 1 < w.length) w[i + 1] = r * Math.sin(t); }
  const out = new Float32Array(len), y = new Float64Array(len + warm);
  for (let k = HI0; k < NB; k++) {
    // the band's level, interpolated between the 2 ms frames (silent outside the note)
    const kq = (k - HI0) * nf;
    let any = false; for (let j = 0; j < nf; j++) if (q[kq + j] > 0) { any = true; break; }
    if (!any) continue;
    const w0 = 2 * Math.PI * CENTRES[k] / SR, al = Math.sin(w0) / (2 * Q), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w0) / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, ss = 0;
    for (let i = 0; i < w.length; i++) { const x0 = w[i], v = b0 * x0 - b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x0; y2 = y1; y1 = v; y[i] = v; if (i >= warm) ss += v * v; }
    const norm = 1 / (Math.sqrt(ss / len) + 1e-12);
    for (let i = 0; i < len; i++) {
      const f = (i - HOP / 2) / HOP, j0 = Math.floor(f), fr = f - j0;
      const lv = (j: number) => (j < 0 || j >= nf || q[kq + j] === 0 ? 0 : 10 ** ((DB0 + q[kq + j] * STEP_DB) / 20));
      out[i] += y[i + warm] * norm * (lv(j0) * (1 - fr) + lv(j0 + 1) * fr);
    }
  }
  // the hollow body: damped tones from the click
  const t0 = n.padf * HOP;
  for (const m of n.modes) {
    const w = 2 * Math.PI * m.f / SR;
    for (let i = t0; i < len; i++) { const t = (i - t0) / SR; out[i] += m.a * Math.exp(-t / m.tau) * Math.min(1, t / 0.0004) * Math.cos(w * (i - t0) + m.ph); }
  }
  return out;
}
