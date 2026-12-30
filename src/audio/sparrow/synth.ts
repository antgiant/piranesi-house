// A house sparrow built from a description rather than from recordings (owner's brief, design/birds-restart.md step 10): a compact, modular vocabulary of one song unit
// (the cheep) and a handful of calls made of frequency sweeps, harmonic warbles and broadband noise bursts. Everything is generated at 44.1 kHz from a seeded random source.
import { gauss, mulberry32 } from '../gull/dsp';

export const SPARROW_SR = 44100;
export type SparrowCall = 'cheep' | 'social' | 'eating' | 'chur' | 'chatter' | 'alarm' | 'begging';
export const SPARROW_CALLS: readonly SparrowCall[] = ['cheep', 'social', 'eating', 'chur', 'chatter', 'alarm', 'begging'];
type Rnd = () => number;
const SR = SPARROW_SR, TAU = 2 * Math.PI;
const U = (r: Rnd, a: number, b: number): number => a + (b - a) * r();

/** A pitch contour as [seconds, Hz] points, joined by raised-cosine (smooth) steps. */
type Contour = [number, number][];
function contourAt(c: Contour, t: number): number {
  if (t <= c[0]![0]) return c[0]![1];
  for (let i = 1; i < c.length; i++) {
    const [t1, f1] = c[i]!;
    if (t <= t1) { const [t0, f0] = c[i - 1]!; const u = (t - t0) / Math.max(t1 - t0, 1e-6); const s = 0.5 - 0.5 * Math.cos(Math.PI * u); return f0 * (1 - s) + f1 * s; }
  }
  return c[c.length - 1]![1];
}

/** A tonal note: a sine with a light second and third harmonic, following a contour, with optional vibrato (the warble) and a per-segment loudness. */
function tone(dur: number, contour: Contour, o: { amp?: [number, number][]; vibHz?: number; vibDepth?: number; h2?: number; h3?: number; attack?: number; release?: number; rough?: number }, r: Rnd): Float32Array {
  const n = Math.round(dur * SR), y = new Float32Array(n);
  const h2 = o.h2 ?? 0.25, h3 = o.h3 ?? 0.08, at = o.attack ?? 0.004, rel = o.release ?? 0.012, vib = o.vibHz ?? 0, vd = o.vibDepth ?? 0, ph0 = r() * TAU, vph = r() * TAU, rough = o.rough ?? 0;
  const amps = o.amp ?? [[0, 1], [dur, 1]];
  let ph = ph0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let f = contourAt(contour, t);
    if (vib) f *= 1 + vd * Math.sin(TAU * vib * t + vph) * (0.7 + 0.3 * Math.sin(TAU * 7.3 * t));      // a fast, slightly irregular vibrato
    if (rough) f *= 1 + rough * Math.sin(TAU * 83 * t);
    ph += (TAU * f) / SR;
    let s = Math.sin(ph) + h2 * Math.sin(2 * ph + 0.4) + h3 * Math.sin(3 * ph);
    if (rough) s *= 1 - 0.5 * rough * 6 * (0.5 + 0.5 * Math.sin(TAU * 83 * t));
    let a = amps[amps.length - 1]![1];
    for (let k = 1; k < amps.length; k++) if (t <= amps[k]![0]) { const [t0, a0] = amps[k - 1]!, [t1, a1] = amps[k]!; const u = (t - t0) / Math.max(t1 - t0, 1e-6); a = a0 + (a1 - a0) * u; break; }
    const e = Math.min(1, t / at) * Math.min(1, (dur - t) / rel);
    y[i] = s * a * Math.max(e, 0) * 0.5;
  }
  return y;
}

/** A second-order band-pass (constant skirt gain). */
function bandpass(x: Float32Array, f: number, q: number): Float32Array {
  const w = (TAU * f) / SR, al = Math.sin(w) / (2 * q), b0 = al, b2 = -al, a0 = 1 + al, a1 = -2 * Math.cos(w), a2 = 1 - al;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i]! + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]!; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
/** Two one-pole low-passes in a row (12 dB an octave): takes the hiss off above fc. */
function lowpass(x: Float32Array, fc: number): Float32Array {
  const a = Math.exp((-TAU * fc) / SR), y = new Float32Array(x.length);
  let p = 0, q = 0;
  for (let i = 0; i < x.length; i++) { p = a * p + (1 - a) * x[i]!; q = a * q + (1 - a) * p; y[i] = q; }
  return y;
}
/** Scale a call so its loud moments (99.5th percentile) sit at `peak`: calls of every kind are made equally loud, and the game sets how loud a bird is by distance. */
function level(x: Float32Array, peak: number): Float32Array {
  const a = Float32Array.from(x, Math.abs).sort(), p = a[Math.floor(a.length * 0.995)] ?? 1;
  const g = peak / Math.max(p, 1e-6);
  for (let i = 0; i < x.length; i++) x[i] = x[i]! * g;
  return x;
}
function noise(n: number, r: Rnd): Float32Array { const y = new Float32Array(n); for (let i = 0; i < n; i++) y[i] = gauss(r); return y; }
const add = (dst: Float32Array, src: Float32Array, at: number, g = 1): void => { const o = Math.round(at * SR); for (let i = 0; i < src.length && o + i < dst.length; i++) if (o + i >= 0) dst[o + i] = (dst[o + i] ?? 0) + src[i]! * g; };
/** Raised-cosine pulses at a rate (0 between them): a rattle or a buzz. */
const pulseAM = (t: number, rate: number, duty: number): number => { const u = (t * rate) % 1; return u < duty ? 0.5 - 0.5 * Math.cos((TAU * u) / duty) : 0; };

// ---- the units ------------------------------------------------------------------------------------------------

/** The cheep: about 160 ms, three linked sweeps (up, down, up-and-back), the first loudest, 2.1 to 3.7 kHz. */
export function cheep(r: Rnd, pitch = 1): Float32Array {
  const d = U(r, 0.13, 0.2), k = pitch * U(r, 0.94, 1.06);
  const c: Contour = [[0, 2200 * k], [0.3 * d, 3600 * k * U(r, 0.96, 1.04)], [0.58 * d, 2400 * k], [0.8 * d, 2900 * k * U(r, 0.95, 1.05)], [d, 2150 * k]];
  return tone(d, c, { amp: [[0, 1], [0.35 * d, 1], [0.6 * d, 0.55], [d, 0.4]], h2: 0.22, h3: 0.07 }, r);
}
/** A soft contact chirp: shorter and relaxed, a warbling pitch, 1.5 to 6 kHz. */
export function social(r: Rnd, pitch = 1): Float32Array {
  const d = U(r, 0.07, 0.15), k = pitch * U(r, 0.8, 1.25), top = U(r, 3200, 5200) * k;
  const c: Contour = [[0, U(r, 1900, 2600) * k], [0.4 * d, top], [d, U(r, 2200, 3200) * k]];
  return tone(d, c, { vibHz: U(r, 28, 48), vibDepth: U(r, 0.02, 0.05), h2: 0.18, h3: 0.05, amp: [[0, 0.8], [0.4 * d, 1], [d, 0.5]] }, r);
}
/** The eating chirp: a two-part chirp of about 180 ms, a dominant downsweep and then a minor up and down, with clear overtones. */
export function eating(r: Rnd, pitch = 1): Float32Array {
  const k = pitch * U(r, 0.93, 1.08), d = U(r, 0.15, 0.21);
  const c: Contour = [[0, 4300 * k], [0.4 * d, 2300 * k], [0.55 * d, 2000 * k], [0.78 * d, 2900 * k * U(r, 0.95, 1.05)], [d, 2300 * k]];
  return tone(d, c, { amp: [[0, 1], [0.45 * d, 0.9], [0.6 * d, 0.35], [d, 0.3]], h2: 0.5, h3: 0.25 }, r);
}
/** The scold: a harsh, low, raspy buzz (noise with a fast rattle) ending in sharp clipped tit notes. */
export function chur(r: Rnd, pitch = 1): Float32Array {
  const dur = U(r, 0.22, 0.42), tits = 2 + Math.floor(r() * 3), k = pitch * U(r, 0.9, 1.1);
  const total = dur + tits * 0.095 + 0.05, y = new Float32Array(Math.round(total * SR));
  const n = Math.round(dur * SR), nz = bandpass(noise(n, r), 2200 * k, 0.8), buzz = new Float32Array(n);
  const rate = U(r, 60, 95);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, am = 0.35 + 0.65 * pulseAM(t, rate, 0.6);
    ph += (TAU * (520 + 140 * Math.sin(TAU * 11 * t)) * k) / SR;
    const e = Math.min(1, t / 0.02) * Math.min(1, (dur - t) / 0.03);
    buzz[i] = (0.55 * nz[i]! * 6 + 0.4 * (Math.sin(ph) + 0.6 * Math.sin(2 * ph) + 0.4 * Math.sin(3 * ph))) * am * e;
  }
  add(y, bandpass(buzz, 1900 * k, 0.5), 0, 0.5);
  for (let q = 0; q < tits; q++) add(y, tone(0.035, [[0, 5200 * k], [0.035, 3600 * k]], { h2: 0.4, h3: 0.2, attack: 0.002, release: 0.01, amp: [[0, 1], [0.035, 0.7]] }, r), dur + 0.03 + q * 0.085, 0.85 - 0.12 * q);
  return y;
}
/** The chatter: a fast rattling run of clipped, harsh syllables (12 to 16 a second). */
export function chatter(r: Rnd, pitch = 1): Float32Array {
  const n = 6 + Math.floor(r() * 7), rate = U(r, 12, 16), k = pitch * U(r, 0.9, 1.1);
  const y = new Float32Array(Math.round(((n + 1) / rate + 0.08) * SR));
  for (let i = 0; i < n; i++) {
    const d = U(r, 0.028, 0.045), nzv = bandpass(noise(Math.round(d * SR), r), U(r, 3200, 4600) * k, 2.2), t = tone(d, [[0, U(r, 3800, 4800) * k], [d, U(r, 2600, 3400) * k]], { h2: 0.5, h3: 0.3, attack: 0.002, release: 0.008 }, r);
    for (let j = 0; j < nzv.length; j++) t[j]! += nzv[j]! * 3.2 * Math.min(1, j / 60) * Math.min(1, (nzv.length - j) / 80);
    add(y, t, i / rate + U(r, -0.006, 0.006), (0.7 + 0.3 * r()) * (1 - 0.3 * (i / n)));
  }
  return lowpass(y, 7000);
}
/** The alarm "quer": about six semi-broadband pulses at about 21 a second, energy peaking near 4 kHz (a 3.7 kHz carrier with noise, 2 to 8 kHz). */
export function alarm(r: Rnd, pitch = 1): Float32Array {
  const pulses = 5 + Math.floor(r() * 3), rate = U(r, 19, 23), k = pitch * U(r, 0.95, 1.05), dur = pulses / rate + 0.03, n = Math.round(dur * SR);
  const nz = bandpass(noise(n, r), 4200 * k, 1.6), y = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, am = pulseAM(t, rate, 0.7) * (1 - 0.12 * (t * rate) / pulses);
    ph += (TAU * 3700 * k * (1 + 0.04 * Math.sin(TAU * 4 * t))) / SR;
    y[i] = (0.55 * Math.sin(ph) + 0.25 * Math.sin(2 * ph) + 1.6 * nz[i]!) * am * Math.min(1, t / 0.006) * 0.55;
  }
  return lowpass(y, 7500);
}
/** The juvenile begging call: a repetitive, buzzy cheep that speeds up and gets louder (urgency). */
export function begging(r: Rnd, pitch = 1, urgency = 0.5): Float32Array {
  const n = 5 + Math.floor(r() * 6), k = pitch * U(r, 0.92, 1.08), rate = 3.5 + 4 * urgency + U(r, -0.3, 0.3), y = new Float32Array(Math.round(((n + 1) / rate + 0.1) * SR));
  for (let i = 0; i < n; i++) {
    const d = U(r, 0.06, 0.1), f = 3000 * k * (1 + 0.05 * urgency);
    add(y, tone(d, [[0, f * 0.92], [0.4 * d, f * 1.08], [d, f * 0.9]], { rough: 0.05 + 0.05 * urgency, h2: 0.45, h3: 0.25, amp: [[0, 0.8], [0.3 * d, 1], [d, 0.6]] }, r), i / (rate * (1 + 0.04 * i * urgency)), (0.55 + 0.45 * (i / n)) * (0.7 + 0.5 * urgency));
  }
  return y;
}

/** Every call at the same loudness (peak 0.22, as the other birds'), the scold and the alarm a little stronger. */
export function makeCall(kind: SparrowCall, r: Rnd, pitch = 1, urgency = 0.5): Float32Array {
  return level(rawCall(kind, r, pitch, urgency), kind === 'chur' || kind === 'alarm' ? 0.3 : 0.22);
}
function rawCall(kind: SparrowCall, r: Rnd, pitch: number, urgency: number): Float32Array {
  switch (kind) {
    case 'cheep': return cheep(r, pitch);
    case 'social': return social(r, pitch);
    case 'eating': return eating(r, pitch);
    case 'chur': return chur(r, pitch);
    case 'chatter': return chatter(r, pitch);
    case 'alarm': return alarm(r, pitch);
    case 'begging': return begging(r, pitch, urgency);
  }
}

// ---- behaviour ------------------------------------------------------------------------------------------------

export interface SparrowEvent { at: number; kind: SparrowCall; samples: Float32Array }
/** A song bout: a male repeating the cheep monotonously (a steady rhythm with slow drift), at a nest site. */
export function songBout(seed: number, n = 14, pitch = 1): SparrowEvent[] {
  const r = mulberry32(seed), out: SparrowEvent[] = [];
  let t = 0, gap = U(r, 0.38, 0.6), drift = 0;
  for (let i = 0; i < n; i++) {
    out.push({ at: t, kind: 'cheep', samples: level(cheep(r, pitch * (1 + 0.015 * gauss(r))), 0.22) });
    drift = 0.7 * drift + 0.06 * gauss(r);
    t += gap * Math.exp(drift);
  }
  return out;
}
/** Contact chatter of a resting or foraging group: short, irregular runs of soft chirps with the odd eating chirp. */
export function contactBout(seed: number, secs = 12, pitch = 1): SparrowEvent[] {
  const r = mulberry32(seed), out: SparrowEvent[] = [];
  let t = U(r, 0, 0.4);
  while (t < secs) {
    const run = 1 + Math.floor(r() * 4);
    for (let i = 0; i < run; i++) {
      const eat = r() < 0.16;
      out.push({ at: t, kind: eat ? 'eating' : 'social', samples: level(eat ? eating(r, pitch) : social(r, pitch * U(r, 0.9, 1.1)), 0.22) });
      t += U(r, 0.11, 0.3);
    }
    t += U(r, 0.5, 2.2);
  }
  return out;
}
/** A quarrel: scolding churs, a chatter, and a few cheeps. */
export function quarrel(seed: number, secs = 8): SparrowEvent[] {
  const r = mulberry32(seed), out: SparrowEvent[] = [];
  let t = 0;
  while (t < secs) {
    const k = r() < 0.5 ? 'chur' : r() < 0.6 ? 'chatter' : 'cheep';
    const s = makeCall(k, r, U(r, 0.92, 1.1));
    out.push({ at: t, kind: k, samples: s });
    t += s.length / SR + U(r, 0.1, 0.6);
  }
  return out;
}
