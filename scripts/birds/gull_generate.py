#!/usr/bin/env python3
"""Make a new gull call from the library: a grammar learned from the real trains of a recording says how many notes, when they come and how the
call slows at the end; the notes are measured notes of the same bird (recording) recombined, each with a small random change of pitch and level,
placed on that recording's own background.   usage: python3 -I scripts/birds/gull_generate.py LIB.pkl RECORDING_ID OUT.wav [seed]
The grammar is deliberately plain: it copies the real timing pattern with jitter, and re-draws the notes, so a call is new but of the same kind."""
import os, pickle, sys
import numpy as np
from scipy.io import wavfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gull_resynth as G, gull_render as R


def ar_noise(rng, n, sigma, phi=0.5):
    """n values of a slowly wandering wobble (first-order autoregressive), standard deviation about sigma."""
    e = np.zeros(n)
    prev = 0.0
    for i in range(n):
        prev = phi * prev + rng.normal(0, sigma * np.sqrt(1 - phi ** 2))
        e[i] = prev
    return e


def trains_of(lib, rid):
    ns = [n for n in lib['notes'] if n['rid'] == rid]
    out = {}
    for n in ns:
        out.setdefault(n['train'], []).append(n)
    return [sorted(v, key=lambda n: n['idx']) for k, v in sorted(out.items())]


def plan(lib, rid, rng, bout=None, want=None, smooth=True):
    """Onset times and the notes to use. Timing follows a real train or bout of this recording (smoothed, with a slowly changing wobble);
    each note is chosen to resemble the one before it (near in length, pitch and loudness), as in a real run of calls. want: a test a note must pass."""
    kind = lib['recordings'][rid]['kind']
    trains = trains_of(lib, rid)
    pool = [n for t in trains for n in t if n['good'] and (want is None or want(n))]
    if not pool:
        raise SystemExit('no good notes for ' + rid)
    if kind == 'long':                                  # one real train is the skeleton: its smoothed, jittered gaps
        cand = [t for t in trains if len(t) >= 8] or trains
        skel = cand[rng.integers(len(cand))]
        starts = np.array([n['start'] for n in skel])
        ioi = np.diff(starts)
        if len(ioi) >= 5:                               # smooth the real gaps (keeps the slowing at the end), then jitter them
            sm = np.array([np.median(ioi[max(i - 2, 0):i + 3]) for i in range(len(ioi))])
            ioi = sm * (np.exp(ar_noise(rng, len(sm), 0.04)) if smooth else np.exp(rng.normal(0, 0.05, len(sm))))
    else:                                               # a bout: a stretch of consecutive real notes, their gaps capped and jittered
        seq = sorted((n for t in trains for n in t), key=lambda n: n['start'])
        lo, hi = bout if bout else (6, 17)
        L = int(min(len(seq), rng.integers(lo, hi + 1)))
        i0 = int(rng.integers(0, len(seq) - L + 1))
        starts = np.array([n['start'] for n in seq[i0:i0 + L]])
        ioi = np.clip(np.diff(starts), 0.05, 2.5) * (np.exp(ar_noise(rng, L - 1, 0.04)) if smooth else np.exp(rng.normal(0, 0.08, L - 1)))
    onsets = np.concatenate([[0.0], np.cumsum(ioi)])
    n = len(onsets)
    def cls(m):                                         # where a note stood in its own real train
        return 'open' if m['idx'] < 3 else ('end' if m['idx'] >= m['ntrain'] - 3 else 'mid')
    chosen, prev = [], None
    for i in range(n):
        want_cls = ('open' if i < 3 else ('end' if i >= n - 3 else 'mid')) if (kind == 'long' and n >= 8) else None
        c = [m for m in pool if (want_cls is None or cls(m) == want_cls) and m is not prev] or [m for m in pool if m is not prev] or pool
        if prev is None:
            prev = c[rng.integers(len(c))]
        else:                                           # the next note resembles the last: weight by closeness in length, pitch and loudness
            d2 = np.array([((np.log(m['dur'] / prev['dur']) / 0.45) ** 2 + (np.log(m['f0med'] / prev['f0med']) / 0.12) ** 2 + ((m['tone_db'] - prev['tone_db']) / 5.0) ** 2) for m in c])
            w = (np.exp(-d2 / 2) + 1e-6) if smooth else np.ones(len(c))
            prev = c[rng.choice(len(c), p=w / w.sum())]
        chosen.append(prev)
    return kind, onsets, chosen


def render(lib, rid, onsets, notes, rng, tail=0.6, lead=0.4, bed=True, smooth=True):
    sr = lib['recordings'][rid]['sr']
    y = np.zeros(int((onsets[-1] + lead + tail + 0.8) * sr))
    n = len(notes)
    if smooth:
        p_bout, l_bout = rng.normal(0, 0.02), rng.normal(0, 1.5)       # this performance: a little higher or lower, louder or softer
        p_drift, l_drift = ar_noise(rng, n, 0.006, 0.7), ar_noise(rng, n, 0.5, 0.7)
    else:                                                              # the earlier way: every note jumps on its own
        p_bout = l_bout = 0.0
        p_drift, l_drift = rng.normal(0, 0.012, n), rng.normal(0, 1.0, n)
    for i, (on, nt) in enumerate(zip(onsets, notes)):
        r = dict(nt['recipe'])
        r['f0s'] = np.asarray(r['f0s']) * np.exp(p_bout + p_drift[i])
        r['lvl'] = r['lvl'] * 10 ** ((l_bout + l_drift[i]) / 20)
        s = G.synth_recipe(r, seed=int(rng.integers(1, 10 ** 6)))
        k = int((on + lead - r['cs']) * sr)
        if k >= 0 and k + len(s) <= len(y):
            y[k:k + len(s)] += s
    if bed:
        b = lib['recordings'][rid]
        y += R.bed_noise(b['bed_f'], b['bed_p'], b['bed_rms'], sr, len(y), seed=int(rng.integers(1, 10 ** 6)))
    return sr, y


if __name__ == '__main__':
    libp, rid, out = sys.argv[1:4]
    seed = int(sys.argv[4]) if len(sys.argv) > 4 else 1
    lib = pickle.load(open(libp, 'rb'))
    rng = np.random.default_rng(seed)
    kind, onsets, notes = plan(lib, rid, rng)
    sr, y = render(lib, rid, onsets, notes, rng)
    y *= min(1.0, 0.9 / (np.abs(y).max() + 1e-9))
    wavfile.write(out, sr, (np.clip(y, -1, 1) * 32767).astype(np.int16))
    print('%s from %s: %d notes over %.1f s' % (kind, rid, len(notes), onsets[-1]))
