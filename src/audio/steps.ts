// A bare footstep on each kind of floor (design/steps.md).
//
// What a footstep is, from research and from recordings. The physical models of walking sound (Cook's physically informed stochastic models; Nordahl, Serafin, Turchet
// and Fontana's) treat a step as an exciter (the ground reaction force of the foot) driving the floor: a short impact as the heel lands, then a rolling contact of the
// foot, rough skin on rough stone, which makes a quiet continuous noise while the force lasts, and a push-off. The ground reaction force of a walking step has two humps
// (the heel strike and the push-off) over a stance phase of about 0.6 s, but only the first is a sound: the rest is a soft friction. Measured on ten recordings of
// bare feet (design/steps.md, scripts/audition/stepspec.py averages every step in a recording): there is ONE impact, a click of a few milliseconds across all
// frequencies up to 10 kHz, then a low body (under about 500 Hz) that falls 15 dB in 40 ms and lasts a hundred milliseconds more, the mid and high frequencies fall 20 dB
// within 20 ms, and nothing like a second tap a tenth of a second later. (An earlier version made a heel and a toe, two clacks: that is what a heeled shoe sounds like.)
//
// How this file is organised (after Cook's and the Aalborg group's models, which keep the foot and the ground apart): a footfall is built by ONE function, `build`,
// out of `Layer`s. A layer is a kind of sound (a click, a body, a crowd of grains, a bubble) with ranges for when it comes, its pitch, how long it rings and how loud.
// A ground is a list of layers (the `GROUNDS` table: that is where every number measured from a recording lives), a hard floor starts with the shared `impact`
// layers, and loose ground (gravel, rubble, snow, shells) is mostly a crowd of grains whose count, spread in time and brightness are the surface. A `Walker`
// (weight now; tiredness or unease later) scales the same footfall on any ground. To add a surface: measure it, then add a row.
// A pure plan, so it can be tested without a browser; the engine plays it.

import type { Surface } from './director';

export type Rng = () => number;

/** One sound within a step: a damped note, a burst of noise through a filter (band, low or high pass), or a small bubble. */
export interface Hit {
  /** Seconds after the step begins. */
  dt: number;
  kind: 'thud' | 'noise' | 'bubble';
  /** Hz: the note's pitch, the noise filter's centre or cut-off, or the bubble's pitch. */
  f: number;
  /** Seconds for it to fall away (a thud falls 20 dB in about 2.3 of them). */
  tau: number;
  gain: number;
  /** Filter Q for noise; ignored otherwise. */
  q?: number;
  /** Which filter shapes the noise (default a band-pass). */
  type?: 'bandpass' | 'lowpass' | 'highpass';
  /** Seconds to rise to full level (default almost at once: an impact). */
  attack?: number;
}

/** The level of a foot on a hard floor, so that a step on stone is as present as one in water or on gravel (their sounds are spread over more time, so carry more energy for the same peak). */
const LOUD = 0.9;
type Range = [number, number];
const between = (r: Rng, [lo, hi]: Range): number => lo + r() * (hi - lo);
const logBetween = (r: Rng, [lo, hi]: Range): number => lo * Math.pow(hi / lo, r());
/** A level that varies from step to step: about ±spread/2 dB, as a gain. */
const wobble = (r: Rng, spreadDb: number): number => Math.pow(10, (r() - 0.5) * spreadDb / 20);

/** Who is walking. Everything about the walker that changes the sound of a step on any ground goes here. */
export interface Walker {
  /** 1 is an average adult; a heavier walker is louder and lower, a lighter one the reverse. */
  weight: number;
  /**
   * How the foot lands, 0 (a gentle, rolling walk: weight carried heel to toe, the push-off as loud as the heel) to 1 (a firm, almost stomping step: a hard narrow heel strike and
   * little push-off, which is how the first trial sounds were heard: "walking in place"). It changes the SHAPE of the foot's force over the step (see `grf`), not just the level:
   * a first version that only changed the volume sounded "the same at different volumes". A little quieter when gentle (soft walking is about 7.5 dB lower in the floor).
   */
  effort: number;
}
export const AVERAGE_WALKER: Walker = { weight: 1, effort: 0.5 };

/** One kind of sound in a step, with ranges for the things that differ from step to step. */
interface Layer {
  kind?: 'noise' | 'thud' | 'bubble'; // default noise
  type?: 'bandpass' | 'lowpass' | 'highpass';
  /** Chance that the layer is there at all (default always), and how many of it there are, min and max (default one). */
  p?: number;
  n?: Range;
  /** Seconds after the step begins. With `crowd` above 1 the sounds bunch toward the start and thin out. */
  dt?: Range;
  crowd?: number;
  f: Range;
  tau: Range;
  q?: Range;
  attack?: Range;
  gain: number;
  /** Per-sound level variation in dB (peak to peak). */
  spread?: number;
  /** How much the last sounds are quieter than the first, 0 to 1. */
  taper?: number;
  /** Follows the foot's force over the step (`grf`): when the sounds come, and how loud, is drawn from the heel strike, the weight rolling forward, and the push-off of the toe. */
  grf?: boolean;
  /** Which force curve drives a `grf` layer: the default brief heel spike of a hard or firm ground, or 'roll' for a yielding one (the foot lands softly, sinks, and rolls through the grains the whole time it is down, then kicks them at push-off). */
  curve?: 'roll';
  /** A loose-grain layer: a heavier foot sets more grains moving and pushes them harder (more, and louder), but does not lower their pitch, as it would a floor's resonance. */
  loose?: boolean;
  /** Takes the level of this footfall (shared by the whole impact), so the click, body and slap rise and fall together. */
  step?: boolean;
}
const at0: Range = [0, 0];

/**
 * The foot's force on the ground over one step, as the sound sees it (Cook's average step envelope; Serafin, Turchet and Nordahl take the GRF to be the amplitude envelope of the
 * footstep). It is a POWER envelope relative to the heel strike, fitted to 17 barefoot and 6 shod walking recordings (design/steps.md): a very brief heel spike (onset under 5 ms on
 * soft ground), a sustained bed of scrunch or scuff about 15 to 18 dB below it for 200 to 300 ms, and a toe event 100 to 190 ms after the heel, 12 to 19 dB below. A gentle step:
 * a slightly wider heel, a stronger and later toe event (about -12 dB at 180 ms) and a stronger bed; a firm one: a sharp heel, the toe event squeezed up against it and weaker (about -19 dB at 120 ms).
 * `p` is the fraction of the time the foot is down.
 */
export function grf(p: number, effort: number): number {
  const soft = 1 - effort, g = (c: number, w: number): number => Math.exp(-0.5 * ((p - c) / w) ** 2);
  const fade = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3);
  return g(0.02, 0.02 + 0.02 * soft) + (0.1 + 0.05 * soft) * fade + (0.06 + 0.12 * soft) * g(0.25 + 0.1 * soft, 0.06);
}
/** The force the sound sees on a yielding ground (sand, gravel, snow): no hard spike. A soft landing (about 25 ms to its peak), a long sustained roll of the foot forward through the grains, and a kick of them at push-off. */
export function rollForce(p: number, effort: number): number {
  const soft = 1 - effort, g = (c: number, w: number): number => Math.exp(-0.5 * ((p - c) / w) ** 2);
  const up = 1 - Math.exp(-p / 0.04), fade = p < 0.72 ? 1 : Math.max(0, 1 - (p - 0.72) / 0.28);
  return 0.9 * g(0.07, 0.05) + (0.5 + 0.15 * soft) * up * fade + 0.55 * g(0.78, 0.08);
}
/** How long the foot is down, seconds (a slower, gentler step has the foot down longer). */
export const stanceSeconds = (effort: number): number => 0.4 + 0.1 * (1 - effort);
const fixed = (x: number): Range => [x, x];

/** The impact of a bare foot on a hard floor: the click (broad, a few milliseconds), the low body of the heel and the floor under it, a mid slap of the sole, and the foot rolling over it, a faint noise that swells and fades over a tenth of a second or two. No toe tap. */
function impact(o: { click: number; clickTau?: Range; clickHigh?: boolean; clickHz: Range; body: number; bodyHz: Range; bodyTau: Range; thud: number; slap: number; slapHz: Range; slapTau: number; roll: number }): Layer[] {
  const l: Layer[] = [
    { type: o.clickHigh ? 'highpass' : 'bandpass', f: o.clickHz, q: fixed(o.clickHigh ? 0.7 : 0.3), tau: o.clickTau ?? [0.0018, 0.003], gain: o.click, step: true },
    { type: 'lowpass', f: o.bodyHz, q: fixed(0.5), tau: o.bodyTau, gain: o.body, attack: fixed(0.002), step: true },
    ...(o.thud > 0 ? [{ kind: 'thud', f: [70, 130], tau: [0.015, 0.025], gain: o.thud, step: true } as Layer] : []),
    { type: 'bandpass', f: o.slapHz, q: fixed(0.5), tau: fixed(o.slapTau), gain: o.slap, step: true },
  ];
  if (o.roll > 0) l.push({ type: 'bandpass', dt: [0.015, 0.05], f: [500, 1500], q: fixed(0.4), tau: [0.05, 0.1], attack: [0.03, 0.06], gain: o.roll, spread: 10, step: true });
  return l;
}

/** Put a group of layers `d` seconds later than the layers in `first` (which stay at the start of the step). */
function later(layers: Layer[], d: number, first: Layer[]): Layer[] {
  return [...first, ...layers.map((l) => ({ ...l, dt: [(l.dt?.[0] ?? 0) + d, (l.dt?.[1] ?? 0) + d] as Range }))];
}

/** The heel strike on loose or wet ground: one brief tick, a few milliseconds (measured onsets on sand, grass, gravel and shell are 0 to 5 ms), under the bed of grains the foot then makes. */
const heel = (gain: number, f: Range = [700, 3500]): Layer => ({ type: 'bandpass', f, q: fixed(0.4), tau: [0.003, 0.006], gain, step: true });
const SNOW = LOUD * 0.27;
/** A rough normal draw from three uniforms: mean 0, standard deviation about 1. */
const gauss = (r: Rng): number => (r() + r() + r() - 1.5) * 2;

/**
 * A bare foot on tile, driven by a small foot model. Measured on the owner's bare-foot tile clip (18 steps, see design/steps.md): the strength of the slap varies by 15 dB from
 * step to step (a dead flat landing is loud, sharp (rise 0.6 ms) and has one or two toe hits close behind it; an angled one is quiet, slower (rise up to 4.5 ms) and has up to nine
 * soft toe hits spread over 30 ms), and these all move together (the slap level against the rise -0.84, against the number of toe hits -0.49). The heel is separate: it lands
 * 50 to 105 ms before the foot comes down (sd 22 ms) and its level against the slap varies by 9 dB with no link to how flat the foot lands. So each step draws:
 *   flat  - how flat the foot lands, 0 (angled, a rolling slap) to 1 (dead on); most steps are partly angled (median about 0.3)
 *   lead  - seconds the heel sounds before the slap
 *   heel  - the heel strike's own level (dB, random and independent)
 */
function tileFoot(r: Rng): Layer[] {
  const flat = Math.pow(r(), 1.5), ang = 1 - flat;
  const lead = Math.min(0.115, Math.max(0.04, 0.072 + 0.022 * gauss(r)));
  const A = Math.pow(10, (-18 * ang + 4) / 20); // the slap's level
  const toes = 1 + Math.round(7 * Math.pow(ang, 1.7) * (0.6 + 0.8 * r()));
  const rise = 0.0002 + 0.0011 * ang; // measured on the unsmoothed spike: rise 0.2 to 1.3 ms (median 0.57), then 10 dB down in 0.26 ms and 20 dB in 0.9 ms
  const impactLayers = impact({ click: 2.7 * A, clickTau: [0.0005, 0.0008], clickHigh: true, clickHz: [3000, 4200], body: 0.45 * A, bodyHz: [120, 260], bodyTau: [0.003, 0.006], thud: 0, slap: 0.22 * A, slapHz: [3000, 5500], slapTau: 0.0009, roll: 0 });
  impactLayers[0]!.attack = [rise, rise + 0.0008];
  const ring = Math.pow(10, (5 - 9 * ang) / 20); // an angled landing leaves relatively more tail behind a quieter slap
  const layers: Layer[] = [
    ...impactLayers,
    // the toes, close behind the slap: more of them, later and softer the more the foot was angled
    { type: 'bandpass', dt: [0.003, 0.009 + 0.022 * ang], n: [toes, toes], crowd: 1.6, f: [2500, 7000], q: fixed(0.9), tau: [0.0006, 0.001], gain: 0.19 * Math.pow(10, -7 * ang / 20), taper: 0.5, spread: 8, step: true },
    // the body of the slap (measured: 7 to 11 dB more energy from 350 to 2500 Hz in the first 6 ms than a bare click has): a very short mid burst, so the slap is full and not a tick
    { type: 'bandpass', f: [500, 2200], q: fixed(0.5), tau: [0.0006, 0.0009], gain: 2.0 * A, step: true },
    // and the bright air that stays after it (measured: above 6 kHz the tail is 7 to 14 dB stronger from 6 to 300 ms than a bare click's): skin on tile, slowly fading
    { type: 'highpass', f: [6000, 8500], q: fixed(0.7), tau: [0.05, 0.075], gain: 0.14 * ring * Math.pow(A, 0.6), step: true, attack: fixed(0.002) },
    // the room's ring: narrow lines near 2.45 kHz and 3.65 to 4 kHz, and a faint hum under 300 Hz
    { type: 'bandpass', f: [2400, 2520], q: fixed(8), tau: [0.06, 0.08], gain: 0.15 * ring * A, step: true, attack: fixed(0.002) },
    { type: 'bandpass', f: [3600, 3750], q: fixed(8), tau: [0.06, 0.08], gain: 0.15 * ring * A, step: true, attack: fixed(0.002) },
    { type: 'bandpass', f: [3900, 4050], q: fixed(8), tau: [0.05, 0.07], gain: 0.12 * ring * A, step: true, attack: fixed(0.002) },
    { type: 'bandpass', f: [2300, 5200], q: fixed(1.2), tau: [0.03, 0.04], gain: 0.04 * ring * A, step: true, attack: fixed(0.002) },
    { type: 'lowpass', f: [150, 260], q: fixed(0.7), tau: [0.05, 0.07], gain: 0.11 * ring, step: true, attack: fixed(0.003) },
    // the warm body the slap settles into (measured: below 1 kHz the tail is 8 to 14 dB stronger, against the slap, than a bright ring alone gives)
    { type: 'bandpass', f: [400, 950], q: fixed(0.6), tau: [0.035, 0.05], gain: 0.11 * ring * Math.pow(A, 0.5), step: true, attack: fixed(0.002) },
  ];
  const d = lead + 0.011; // the heel's low note (7 ms rise, 12 to 20 ms fall) peaks about 26 ms after it starts
  const out: Layer[] = layers.map((l) => ({ ...l, dt: [(l.dt?.[0] ?? 0) + d, (l.dt?.[1] ?? 0) + d] as Range }));
  // the heel: a soft low thump and a little low-mid knock, its own level (about 6 dB either way) whatever the foot does after
  out.unshift({ type: 'lowpass', f: [80, 190], q: fixed(0.5), tau: [0.012, 0.02], gain: 0.21 * Math.pow(10, 6 * gauss(r) / 20), attack: fixed(0.007) });
  return out;
}

/**
 * What a granular ground (sand, gravel, shingle, cobbles, crushed shell, even loose snow) is, in the few numbers that change how a step on it sounds.
 *   size     - typical grain diameter, millimetres (sand 0.3, pea gravel 5 to 10, shingle 20 to 30, cobbles 60)
 *   sorting  - 0 every grain the same, 1 a wide mix: the size under each foot varies from step to step
 *   angular  - 0 rounded pebbles, 1 sharp crushed stone or shell (brighter, sharper, more ringing clicks)
 *   wet      - 0 dry, 1 soaked: duller, smaller clicks, a squelch under the foot
 *   loose    - 0 packed and firm, 1 deep and loose (the foot sinks, a longer slide)
 * Physics behind the scaling (each a prior, then checked against recordings, see design/steps.md): the time two bodies are in contact when they collide grows in proportion
 * to their size (Hertz), so a smaller grain gives a shorter and brighter click; the number of grains the foot sets moving falls with the square of their size (a few hundred stones
 * under a foot of gravel, many thousands of sand grains), and a single bigger grain is louder. Below about 2 mm the clicks merge into a hiss, so that is built as a continuous bed.
 */
export interface GrainSpec { size: number; sorting: number; angular: number; wet: number; loose: number }
export const GRAINS = {
  sand: { size: 0.3, sorting: 0.15, angular: 0.2, wet: 0, loose: 0.6 },
  gravel: { size: 8, sorting: 0.3, angular: 0.35, wet: 0, loose: 0.4 },
  shingle: { size: 25, sorting: 0.4, angular: 0.1, wet: 0, loose: 0.5 },
} satisfies Record<string, GrainSpec>;
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** A granular ground: the layers for one step, drawn from a grain description. */
function granular(spec: GrainSpec): (r: Rng) => Layer[] {
  return (r) => {
    const d = clamp(spec.size * Math.pow(10, 0.35 * spec.sorting * gauss(r)), 0.1, 120); // the grain size under this foot
    const wet = spec.wet, ang = spec.angular;
    const fc = clamp(2100 * Math.pow(8 / d, 0.2) * (1 - 0.45 * wet), 800, 6000); // where a click's energy is centred
    const tau = clamp(0.0035 * Math.pow(d / 8, 0.6) * (1 + 0.8 * wet), 0.0009, 0.02); // how long a click lasts
    const n = Math.round(clamp(100 * Math.pow(8 / d, 0.8), 12, 160)); // how many clicks the foot makes
    const level = clamp(Math.pow(d / 8, 0.25), 0.5, 1.5) * (1 - 0.35 * wet); // how loud one is
    const hiss = clamp(Math.pow(4 / d, 0.5) - 0.6, 0, 3); // fine grains merge into a continuous sound
    const soft = { curve: 'roll' as const, grf: true as const, loose: true as const };
    const layers: Layer[] = [
      // the landing is soft, the stones give: a gentle low-mid thump, no sharp tick
      { loose: true, type: 'bandpass', f: [300, 650], q: fixed(0.5), tau: [0.01, 0.02], gain: 0.2 * level, spread: 8, attack: [0.006, 0.012], step: true },
      // the foot sinking and rolling: a continuous wash of overlapping swells of grain noise, the whole time the foot is down
      { ...soft, type: 'bandpass', n: [10, 16], f: [fc * 0.4, fc * 1.3], q: fixed(0.4), tau: [0.05, 0.11], gain: 0.07 * level * (1 + spec.loose), spread: 8, attack: [0.015, 0.04] },
      // the stones, each a short soft click (not a sharp crack), coming as the foot's force does
      { ...soft, n: [Math.round(n * 0.7), Math.round(n * 1.3)], f: [fc * 0.35, Math.min(9500, fc * 2.2)], q: [0.4 * (1 + 1.2 * ang), 0.8 * (1 + 1.2 * ang)], tau: [tau * 0.9, tau * 2.2], gain: 0.16 * level * (1 + 0.4 * ang), spread: 12, attack: [0.0015, 0.004] },
    ];
    layers.push({ ...soft, type: 'highpass', n: [6, 12], f: [6500, 9000], q: fixed(0.7), tau: [0.004, 0.012], gain: 0.04 * level, spread: 10, attack: [0.001, 0.003] }); // air
    if (d > 3) layers.push({ ...soft, n: [Math.max(1, Math.round(60 * Math.pow(d, -1))), Math.max(2, Math.round(140 * Math.pow(d, -1)))], f: [fc * 0.2, fc * 0.8], q: [0.5, 1], tau: [tau * 2.5, tau * 5], gain: 0.2 * level, spread: 10, attack: [0.003, 0.008] }); // the bigger stones shifting
    if (hiss > 0.02) layers.push({ ...soft, n: [4, 8], f: [fc * 0.6, Math.min(9500, fc * 1.8)], q: fixed(0.4), tau: [0.015, 0.045], gain: 0.16 * hiss * level, spread: 8, attack: [0.004, 0.012] }); // the hiss of very fine grains
    if (wet > 0.05) layers.push({ type: 'bandpass', dt: [0.01, 0.06], f: [300, 900], q: fixed(0.5), tau: [0.03, 0.08], gain: 0.15 * wet, spread: 10, attack: [0.01, 0.03] }); // the squelch
    return layers;
  };
}

/** Every ground: what its footfall is made of (measured from recordings where one exists, see design/steps.md). */
const GROUNDS: Record<Surface, Layer[] | ((r: Rng) => Layer[])> = {
  // bare foot on tile, calibrated on a bare-foot recording the owner judged "really captures the slap of a foot on tile" (onset 4 ms, -20 dB in 8 ms, 2 to 16 kHz 6 to 12 dB above 1 kHz): a bright slap, hardly any body
  tile: tileFoot,

  // dry stone: no give, so a sharp click, a low body and a quick slap; the room does the rest
  marble: impact({ click: 0.8, clickHz: [3000, 8000], body: 0.5, bodyHz: [350, 600], bodyTau: [0.02, 0.032], thud: 0.025, slap: 0.12, slapHz: [900, 2300], slapTau: 0.005, roll: 0.03 }),
  // a film of water: the click is smothered, the slap dull, the body the same; and the foot leaves a small wet sound and a bubble or two
  wet: [
    ...impact({ click: 0.07, clickHz: [2500, 5000], body: 0.5, bodyHz: [300, 500], bodyTau: [0.022, 0.034], thud: 0.02, slap: 0.12, slapHz: [700, 1800], slapTau: 0.01, roll: 0.05 }),
    { dt: [0.01, 0.03], f: [2200, 4200], q: fixed(0.6), tau: [0.03, 0.06], gain: 0.07, spread: 10 },
    { kind: 'bubble', p: 0.55, n: [1, 2], dt: [0.02, 0.14], f: [900, 3200], tau: fixed(0.012), gain: 0.05, spread: 10 },
  ],
  // water over the foot (measured wading through puddles and creeks): no thud to speak of, a broad splash that peaks near 1 kHz and falls for a fifth of a second or more, and bubbles
  shallow: [
    { dt: at0, f: [600, 1300], q: fixed(0.5), tau: [0.11, 0.19], gain: 0.3, spread: 10 },
    { dt: at0, f: [1800, 4200], q: fixed(0.5), tau: [0.07, 0.14], gain: 0.17, spread: 12 },
    { dt: [0.03, 0.09], f: [500, 1000], q: fixed(0.5), tau: [0.08, 0.14], gain: 0.14, spread: 12 }, // the water falling back
    { dt: fixed(0.005), f: [180, 420], q: fixed(0.5), tau: [0.06, 0.11], gain: 0.14, spread: 10 }, // the low slosh of the water moving aside
    { kind: 'bubble', n: [3, 7], dt: [0.01, 0.3], f: [500, 3400], tau: [0.01, 0.025], gain: 0.07, spread: 12 },
  ],
  // snow underfoot (measured in boots, so only the snow is taken): muffled, mostly below 500 Hz, nothing above 2 kHz to speak of, a soft crunch of small grains, no ring
  snow: [
    { kind: 'thud', f: [60, 150], tau: [0.009, 0.014], gain: 0.3 * SNOW, spread: 8 },
    { f: [130, 480], q: fixed(0.5), tau: [0.012, 0.02], gain: 0.6 * SNOW, spread: 8 },
    { grf: true, n: [8, 15], f: [300, 1100], q: [0.8, 1.6], tau: [0.006, 0.016], gain: 0.12 * SNOW, spread: 14 },
  ],
  // loose stones: a soft thud (the stones give), and a crowd of grains over about a fifth of a second, from sharp to dull
  rubble: [
    heel(0.35),
    { kind: 'thud', f: [220, 380], tau: fixed(0.009), gain: 0.012, spread: 8 },
    { grf: true, n: [16, 29], f: [900, 5000], q: [0.9, 2], tau: [0.008, 0.024], gain: 0.28, spread: 19, taper: 0.5 },
  ],
  gravel: granular(GRAINS.gravel),
  sand: granular(GRAINS.sand),
  shingle: granular(GRAINS.shingle),
  // bare foot on rock crusted with barnacles (no recording of this exists to measure: a hard rock footfall, the crush of shell underfoot (crushed shell, mussels:
  // energy 500 Hz to 2 kHz, a sharp edge) and the crackle of barnacles themselves: dense ticks a few milliseconds long, 1.5 to 6 kHz)
  barnacle: [
    heel(0.12, [1500, 5000]),
    ...impact({ click: 0.07, clickHz: [2000, 5000], body: 0.1, bodyHz: [300, 520], bodyTau: [0.02, 0.03], thud: 0.005, slap: 0.06, slapHz: [800, 1800], slapTau: 0.008, roll: 0.01 }),
    { type: 'bandpass', grf: true, n: [120, 200], f: [1500, 6000], q: [1.2, 3], tau: [0.0015, 0.004], gain: 0.7, spread: 20, taper: 0.6 }, // dense ticks, as the barnacle recordings: hundreds a second
    { grf: true, n: [3, 7], f: [700, 2200], q: fixed(1.4), tau: [0.006, 0.014], gain: 0.2, spread: 14 }, // shells breaking
  ],
  // bare foot on wet seaweed (measured: a walk on seaweed): a soft low body, a wet slap, the slide of the foot on slime that fades over a fifth of a second, and a few bladders popping and squelches
  kelp: [
    heel(0.3, [500, 2500]),
    { type: 'lowpass', f: [160, 320], q: fixed(0.5), tau: [0.015, 0.03], gain: 0.55 * LOUD * 0.5, spread: 8, attack: fixed(0.002) },
    { kind: 'thud', f: [70, 130], tau: fixed(0.025), gain: 0.04, spread: 8 },
    { type: 'bandpass', f: [500, 1500], q: fixed(0.5), tau: [0.02, 0.04], gain: 0.28, spread: 10 },
    { type: 'bandpass', grf: true, n: [2, 3], f: [1200, 3200], q: fixed(0.5), tau: [0.08, 0.16], gain: 0.1, spread: 10, attack: [0.02, 0.05] }, // the slide of the foot on slime, while the weight is on it
    { grf: true, n: [12, 24], f: [900, 4500], q: [0.8, 1.6], tau: [0.005, 0.015], gain: 0.12, spread: 14 }, // a thin layer of grit under the weed
    { grf: true, n: [2, 3], f: [600, 1600], q: fixed(0.5), tau: [0.05, 0.1], gain: 0.1, spread: 10 }, // the film of water squeezed out
    { grf: true, p: 0.7, n: [1, 4], f: [900, 3200], q: [2, 4], tau: [0.004, 0.009], gain: 0.2, spread: 14 }, // a bladder pops
    { kind: 'bubble', p: 0.6, n: [1, 2], dt: [0.03, 0.18], f: [350, 1400], tau: [0.012, 0.025], gain: 0.06, spread: 10 },
  ],
};

/**
 * Grounds whose numbers were measured from recordings of people in shoes or boots (most recordings are). A shoe makes a harsher, sharper start and a more abrupt end than a
 * bare sole, which is soft skin that spreads the contact: so, for the bare foot of the game, the onset is not allowed to be instant, the grains and ticks ring a little
 * longer (they end less abruptly), the brightest of them are dulled, and the click on top is quieter. These numbers are a first guess from that rule, not measured: the
 * ear decides (design/steps.md). Marble and wet were measured from bare feet and are left alone.
 */
const SHOD_SOURCE: ReadonlySet<Surface> = new Set<Surface>(['gravel', 'barnacle', 'kelp', 'snow', 'rubble']);
export const BAREFOOT = { minAttack: 0, tauLonger: 1.3, dullAbove: 2500, dull: 0.9, clickQuieter: 0.7 } as const;

/** The one footfall builder: every ground, every walker. */
function build(layers: Layer[], r: Rng, walker: Walker, soften: boolean, hard: boolean): Hit[] {
  const soft = 1 - walker.effort, stance = stanceSeconds(walker.effort);
  let gmax = 0, rmax = 0; for (let k = 0; k <= 50; k++) { gmax = Math.max(gmax, grf(k / 50, walker.effort)); rmax = Math.max(rmax, rollForce(k / 50, walker.effort)); }
  const w = wobble(r, 8 + 4 * soft) * LOUD; // one level for the whole impact, so its click, body and slap rise and fall together
  const heavy = Math.pow(walker.weight, 0.9), low = Math.pow(walker.weight, -0.2);
  const hits: Hit[] = [];
  for (const l of layers) {
    if (l.p !== undefined && r() >= l.p) continue;
    const n0 = l.n ? l.n[0] + Math.floor(r() * (l.n[1] - l.n[0] + 1)) : 1, n = l.loose ? Math.max(1, Math.round(n0 * walker.weight)) : n0; // a heavy foot moves more grains
    for (let i = 0; i < n; i++) {
      let u = l.crowd ? Math.pow(r(), l.crowd) : r(), dt = l.dt ? l.dt[0] + (l.dt[1] - l.dt[0]) * u : 0, force = 1;
      if (l.grf) { // when: drawn in proportion to the foot's force (rejection sampling); how loud: follows the force there
        const fn = l.curve === 'roll' ? rollForce : grf, fm = l.curve === 'roll' ? rmax : gmax;
        let p = r(); for (let k = 0; k < 60 && r() * Math.sqrt(fm) > Math.sqrt(fn(p, walker.effort)); k++) p = r();
        u = p; dt = p * stance; force = Math.pow(fn(p, walker.effort) / fm, 0.25); // grains arrive at a rate and with a level that together make the envelope's power
      }
      let f = logBetween(r, l.f);
      if (f < 700 && !l.loose) f *= low; // a heavy foot is lower
      const h: Hit = {
        dt, kind: l.kind ?? 'noise', f, tau: between(r, l.tau),
        gain: l.gain * heavy * force * (l.step ? w : 1) * (l.spread ? wobble(r, l.spread) : 1) * (l.grf ? 1 : 1 - (l.taper ?? 0) * u),
      };
      if (l.kind !== 'thud' && l.kind !== 'bubble') { if (l.q) h.q = between(r, l.q); if (l.type) h.type = l.type; }
      if (l.attack) h.attack = between(r, l.attack);
      h.gain *= Math.pow(10, -3 * soft / 20); // a gentler step is a little quieter
      if (hard && !l.grf && dt < 0.04 && h.tau < 0.03 && h.kind === 'noise') h.attack = Math.max(h.attack ?? 0, 0.012 * soft); // and the sharp start of the heel is rounded off
      if (soften) {
        const click = h.tau < 0.004;
        if (h.kind === 'noise') { h.attack = Math.max(h.attack ?? 0, BAREFOOT.minAttack); if (h.f > BAREFOOT.dullAbove) h.f *= BAREFOOT.dull; }
        h.tau *= BAREFOOT.tauLonger; if (click) h.gain *= BAREFOOT.clickQuieter;
      }
      hits.push(h);
    }
  }
  return hits;
}

/** `side` is -1 for the left foot and 1 for the right: the two are never quite alike (the pitch of the body of the step differs by a few per cent, and one lands a little harder). */
export function stepPlan(surface: Surface, r: Rng = Math.random, side: -1 | 1 = 1, walker: Walker = AVERAGE_WALKER, grain?: Partial<GrainSpec>): Hit[] {
  const preset = (GRAINS as Record<string, GrainSpec>)[surface];
  const ground = preset && grain ? granular({ ...preset, ...grain }) : GROUNDS[surface];
  const hits = build(typeof ground === 'function' ? ground(r) : ground, r, walker, SHOD_SOURCE.has(surface), surface === 'marble' || surface === 'wet' || surface === 'tile');
  for (const h of hits) { if (h.type === 'lowpass' || h.kind === 'thud') h.f *= 1 + 0.07 * side; h.gain *= side > 0 ? 1.06 : 0.94; }
  return hits;
}
