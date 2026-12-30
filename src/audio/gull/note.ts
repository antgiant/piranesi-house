// @ts-nocheck -- numeric kernels over typed arrays whose indices are in range by construction; the repo-wide noUncheckedIndexedAccess would need a non-null assertion on nearly every access.
// One gull note, stored as a small recipe and rebuilt as sound. This is a port of scripts/birds/gull_pack.py (decode) and gull_resynth.py (synth_recipe):
// a pitch track, 12 harmonic amplitudes, a second voice (lines at half-integer multiples of the pitch), a loudness curve and a noise envelope in 24 bands.
// The numbers come from measurements of real recordings; no audio is stored.
import { fft, gauss, half, mulberry32 } from './dsp';

export const SR = 44100;
const K = 12, NS = 10, HR = 100, ER = 110, NF2 = 256, HOP2 = 32;
/** The compression levels (see gull_pack.py): time decimation, step in dB, noise time decimation, noise step, bands kept. */
const LV: Record<number, { dt: number; sh: number; de: number; se: number; nb: number }> = {
  1: { dt: 2, sh: 0.5, de: 4, se: 0.5, nb: 24 }, 2: { dt: 3, sh: 1, de: 8, se: 1, nb: 24 }, 3: { dt: 6, sh: 1.5, de: 16, se: 1.5, nb: 12 },
  4: { dt: 8, sh: 2, de: 24, se: 2, nb: 8 }, 5: { dt: 10, sh: 2.5, de: 32, se: 2.5, nb: 6 },
};
const CENT = (() => {
  const e: number[] = [];
  for (let i = 0; i <= 24; i++) e.push(250 * (12000 / 250) ** (i / 24));
  return Float64Array.from({ length: 24 }, (_, i) => Math.sqrt(e[i] * e[i + 1]));
})();

export interface Recipe {
  n: number; cs: number; ce: number; lvl: number; T: number; F: number;
  f0: Float64Array; H: Float64Array; RH: Float64Array; E: Float64Array;
  gainT: Float64Array; gainDb: Float64Array; gainOn: number; gainOff: number;
}

const dq = (c: number, step: number, range: number): number => (c === 0 ? 0 : 10 ** (((c - 1) * step - range) / 20));

/** Rows of coded values (a row has m of them, every dec-th frame) back to n frames, linear in dB. */
function interpRows(coded: Float64Array, rows: number, m: number, n: number, dec: number): Float64Array {
  const out = new Float64Array(rows * n);
  for (let r = 0; r < rows; r++) {
    const db = new Float64Array(m);
    for (let i = 0; i < m; i++) { const a = coded[r * m + i]; db[i] = a > 0 ? 20 * Math.log10(a) : -240; }
    for (let j = 0; j < n; j++) {
      const x = j / dec;
      let d: number;
      if (x <= 0) d = db[0]; else if (x >= m - 1) d = db[m - 1]; else { const lo = Math.floor(x), f = x - lo; d = db[lo] * (1 - f) + db[lo + 1] * f; }
      const a = 10 ** (d / 20);
      out[r * n + j] = a < 1e-11 ? 0 : a;
    }
  }
  return out;
}

/** Decode a note as stored in the shipped file (level byte already read). */
export function decodeNote(blob: Uint8Array, level: number): Recipe {
  const p = LV[level];
  const dv = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  const T = dv.getUint32(0, true), F = dv.getUint32(4, true), n = dv.getUint32(8, true);
  const cs = dv.getFloat32(12, true), ce = dv.getFloat32(16, true), lvl = dv.getFloat32(20, true), gon = dv.getFloat32(24, true), goff = dv.getFloat32(28, true);
  const hm = dv.getFloat32(32, true), em = dv.getFloat32(36, true), ng = dv.getUint16(44, true);
  let o = 46;
  const nt = Math.ceil(T / p.dt), nf = Math.ceil(F / p.de), nb = p.nb;
  const f0c = new Float64Array(nt);
  for (let i = 0; i < nt; i++) f0c[i] = half(dv.getUint16(o + 2 * i, true));
  o += 2 * nt;
  const u8 = (count: number): Float64Array => { const a = new Float64Array(count); for (let i = 0; i < count; i++) a[i] = dv.getUint8(o + i); o += count; return a; };
  const h = u8(K * nt), rh = u8(NS * nt), e = u8(nb * nf);
  for (let i = 0; i < h.length; i++) h[i] = dq(h[i], p.sh, HR);
  for (let i = 0; i < rh.length; i++) rh[i] = dq(rh[i], p.sh, HR);
  for (let i = 0; i < e.length; i++) e[i] = dq(e[i], p.se, ER);
  const gainT = new Float64Array(ng), gainDb = new Float64Array(ng);
  for (let i = 0; i < ng; i++) gainT[i] = half(dv.getUint16(o + 2 * i, true));
  o += 2 * ng;
  for (let i = 0; i < ng; i++) gainDb[i] = half(dv.getUint16(o + 2 * i, true));
  const f0 = new Float64Array(T);
  for (let j = 0; j < T; j++) { const x = j / p.dt; f0[j] = x >= nt - 1 ? f0c[nt - 1] : f0c[Math.floor(x)] * (1 - (x - Math.floor(x))) + f0c[Math.floor(x) + 1] * (x - Math.floor(x)); }
  const H = interpRows(h, K, nt, T, p.dt), RH = interpRows(rh, NS, nt, T, p.dt);
  for (let i = 0; i < H.length; i++) H[i] *= hm;
  for (let i = 0; i < RH.length; i++) RH[i] *= hm;
  let E = interpRows(e, nb, nf, F, p.de);
  for (let i = 0; i < E.length; i++) E[i] *= em;
  if (nb !== 24) {                                              // bands kept every (24/nb): back to 24, linear in the band index
    const step = 24 / nb, full = new Float64Array(24 * F);
    for (let j = 0; j < F; j++) for (let b = 0; b < 24; b++) {
      const x = b / step;
      full[b * F + j] = x >= nb - 1 ? E[(nb - 1) * F + j] : E[Math.floor(x) * F + j] * (1 - (x - Math.floor(x))) + E[(Math.floor(x) + 1) * F + j] * (x - Math.floor(x));
    }
    E = full;
  }
  return { n, cs, ce, lvl, T, F, f0, H, RH, E, gainT, gainDb, gainOn: gon, gainOff: goff };
}

/** What a note can be asked to change: pitch (a ratio), loudness (a ratio), noise (0 = tone only, for tests), and the seed of its noise. */
export interface SynthOptions { pitch?: number; gain?: number; noise?: number; seed?: number }

/** Rebuild a note as samples at 44.1 kHz. Same arithmetic as synth_recipe in gull_resynth.py. */
export function synthNote(r: Recipe, o: SynthOptions = {}): Float32Array<ArrayBuffer> {
  const { n, T, F } = r, pitch = o.pitch ?? 1, noiseGain = o.noise ?? 1;
  const y = new Float64Array(n);
  // tracks at sample rate: frame j sits at (512 + 128 j) / SR
  const at = (v: Float64Array, row: number, i: number): number => {
    const x = (i - 512) / 128;
    if (x <= 0) return v[row * T]; if (x >= T - 1) return v[row * T + T - 1];
    const lo = Math.floor(x), f = x - lo;
    return v[row * T + lo] * (1 - f) + v[row * T + lo + 1] * f;
  };
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const f0 = at(r.f0, 0, i) * pitch;
    ph += (2 * Math.PI * f0) / SR;
    let s = 0;
    for (let k = 1; k <= K; k++) if (k * f0 < SR / 2) s += at(r.H, k - 1, i) * 2 * Math.sin(k * ph + 0.3 * k);
    for (let m = 0; m < NS; m++) if ((m + 0.5) * f0 < SR / 2) s += at(r.RH, m, i) * 2 * Math.sin((m + 0.5) * ph + 0.7 * (m + 1));
    y[i] = s;
  }
  // the loudness curve (a few dB knots, straight lines), on the fine frame grid, then to sample rate
  const t2 = (j: number): number => (NF2 / 2 + j * HOP2) / SR;
  const gain = new Float64Array(F);
  for (let j = 0; j < F; j++) {
    const t = t2(j);
    if (t < r.gainOn - 1e-9 || t > r.gainOff + 1e-9) continue;
    const gt = r.gainT, gd = r.gainDb, ng = gt.length;
    let d: number;
    if (t <= gt[0]) d = gd[0]; else if (t >= gt[ng - 1]) d = gd[ng - 1]; else { let q = 1; while (gt[q] < t) q++; d = gd[q - 1] + ((gd[q] - gd[q - 1]) * (t - gt[q - 1])) / (gt[q] - gt[q - 1]); }
    gain[j] = 10 ** (d / 20);
  }
  for (let i = 0; i < n; i++) {
    const x = (i / SR - t2(0)) / (HOP2 / SR);
    const g = x <= 0 ? gain[0] : x >= F - 1 ? gain[F - 1] : gain[Math.floor(x)] * (1 - (x - Math.floor(x))) + gain[Math.floor(x) + 1] * (x - Math.floor(x));
    y[i] *= g;
  }
  // the noise: white noise shaped frame by frame (a 256-point STFT, hop 32) to the stored envelope, then overlap-added
  if (noiseGain > 0) {
    const rnd = mulberry32(o.seed ?? 2);
    const white = new Float64Array(n);
    for (let i = 0; i < n; i++) white[i] = gauss(rnd);
    const w = new Float64Array(NF2);
    let sumw = 0;
    for (let i = 0; i < NF2; i++) { w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NF2); sumw += w[i]; }
    const nfr = n >= NF2 ? Math.floor((n - NF2) / HOP2) + 1 : 0;
    const spec: { re: Float64Array; im: Float64Array }[] = [];
    let acc = 0, cnt = 0;
    for (let j = 0; j < nfr; j++) {
      const re = new Float64Array(NF2), im = new Float64Array(NF2);
      for (let i = 0; i < NF2; i++) re[i] = white[j * HOP2 + i] * w[i];
      fft(re, im);
      spec.push({ re, im });
      for (let k = 0; k <= NF2 / 2; k++) { acc += (re[k] * re[k] + im[k] * im[k]) / (sumw * sumw); cnt++; }
    }
    const rmsG = Math.sqrt(acc / Math.max(cnt, 1));
    const out = new Float64Array(n), norm = new Float64Array(n);
    const lc = Array.from(CENT, (c) => Math.log(c));
    const gk = new Float64Array(NF2 / 2 + 1);
    for (let j = 0; j < nfr; j++) {
      const { re, im } = spec[j];
      if (j < F) {
        for (let k = 0; k <= NF2 / 2; k++) {                       // the envelope at this bin, log-frequency interpolation, zero outside the bands
          const f = Math.max((k * SR) / NF2, 1), lf = Math.log(f);
          let v = 0;
          if (lf >= lc[0] && lf <= lc[23]) { let b = 1; while (lc[b] < lf) b++; const a = (lf - lc[b - 1]) / (lc[b] - lc[b - 1]); v = r.E[(b - 1) * F + j] * (1 - a) + r.E[b * F + j] * a; }
          gk[k] = (v / rmsG) * noiseGain;
        }
      } else gk.fill(0);
      for (let k = 0; k < NF2; k++) { const g = gk[k <= NF2 / 2 ? k : NF2 - k]; re[k] *= g; im[k] *= g; }
      fft(re, im, true);
      for (let i = 0; i < NF2; i++) { out[j * HOP2 + i] += (re[i] / NF2) * w[i]; norm[j * HOP2 + i] += w[i] * w[i]; }
    }
    for (let i = 0; i < n; i++) y[i] += norm[i] > 1e-10 ? out[i] / norm[i] : 0;
  }
  const res = new Float32Array(n);
  const lvl = r.lvl * (o.gain ?? 1);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const gate = Math.min(1, Math.max(0, (t - r.cs) / 0.002)) * Math.min(1, Math.max(0, (r.ce + 0.03 - t) / 0.004));
    res[i] = y[i] * gate * lvl;
  }
  return res;
}
