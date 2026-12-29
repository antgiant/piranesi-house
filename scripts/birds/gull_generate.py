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


def trains_of(lib, rid):
    ns = [n for n in lib['notes'] if n['rid'] == rid]
    out = {}
    for n in ns:
        out.setdefault(n['train'], []).append(n)
    return [sorted(v, key=lambda n: n['idx']) for k, v in sorted(out.items())]


def plan(lib, rid, rng, bout=None):
    """Onset times and the notes to use. Timing follows a real train of this recording (smoothed, jittered); notes are re-drawn."""
    kind = lib['recordings'][rid]['kind']
    trains = trains_of(lib, rid)
    pool = [n for t in trains for n in t if n['good']]
    if not pool:
        raise SystemExit('no good notes for ' + rid)
    if kind == 'long':                                  # one real train is the skeleton: its smoothed, jittered gaps
        cand = [t for t in trains if len(t) >= 8] or trains
        skel = cand[rng.integers(len(cand))]
        starts = np.array([n['start'] for n in skel])
        ioi = np.diff(starts)
        if len(ioi) >= 5:                               # smooth the real gaps (keeps the slowing at the end), then jitter them
            sm = np.array([np.median(ioi[max(i - 2, 0):i + 3]) for i in range(len(ioi))])
            ioi = sm * np.exp(rng.normal(0, 0.05, len(sm)))
    else:                                               # a bout: a stretch of consecutive real notes, their gaps capped and jittered
        seq = sorted((n for t in trains for n in t), key=lambda n: n['start'])
        lo, hi = bout if bout else (6, 17)
        L = int(min(len(seq), rng.integers(lo, hi + 1)))
        i0 = int(rng.integers(0, len(seq) - L + 1))
        starts = np.array([n['start'] for n in seq[i0:i0 + L]])
        ioi = np.clip(np.diff(starts), 0.05, 2.5) * np.exp(rng.normal(0, 0.08, L - 1))
    onsets = np.concatenate([[0.0], np.cumsum(ioi)])
    n = len(onsets)
    def cls(m):                                         # where a note stood in its own real train
        return 'open' if m['idx'] < 3 else ('end' if m['idx'] >= m['ntrain'] - 3 else 'mid')
    chosen, prev = [], None
    for i in range(n):
        want = ('open' if i < 3 else ('end' if i >= n - 3 else 'mid')) if (kind == 'long' and n >= 8) else None
        c = [m for m in pool if (want is None or cls(m) == want) and m is not prev] or [m for m in pool if m is not prev] or pool
        prev = c[rng.integers(len(c))]
        chosen.append(prev)
    return kind, onsets, chosen


def render(lib, rid, onsets, notes, rng, tail=0.6, lead=0.4, bed=True):
    sr = lib['recordings'][rid]['sr']
    y = np.zeros(int((onsets[-1] + lead + tail + 0.8) * sr))
    for on, nt in zip(onsets, notes):
        r = dict(nt['recipe'])
        r['f0s'] = np.asarray(r['f0s']) * np.exp(rng.normal(0, 0.012))          # a little pitch change per note
        r['lvl'] = r['lvl'] * 10 ** (rng.normal(0, 1.0) / 20)                    # and about 1 dB of level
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
