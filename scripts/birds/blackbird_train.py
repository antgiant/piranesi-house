#!/usr/bin/env python3
"""Find the strophes in a blackbird song recording, model each with bird_tracks, split each into motifs at its own silences, and save them.
usage: python3 -I scripts/birds/blackbird_train.py REC.wav OUTDIR [alarm]   (alarm: the units are trains of notes, 0.25 to 14 s long, joined across gaps up to 0.5 s; each note is a motif)
Writes OUTDIR/strophes.pkl: a list of {start, dur, snr, look, motifs: [{t0, t1, cls, A (tracks, in the motif's own time), gap_after}]}.
cls: 0 an opening motif, 1 a middle one, 2 an ending one (the last two of a strophe of six or more motifs, else the last one)."""
import os, pickle, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bird_tracks as T

SR = T.SR


def strophes(x, sr, bridge=0.35, min_dur=0.8, max_dur=6.0):
    y = sosfiltfilt(butter(4, [1200, 7000], 'bp', fs=sr, output='sos'), x)
    h = int(0.01 * sr); dt = h / sr
    e = 20 * np.log10(np.sqrt(np.convolve(y ** 2, np.ones(h) / h, 'same')[::h]) + 1e-7)
    lo, hi = np.percentile(e, 20), np.percentile(e, 97)
    on = e > lo + 0.4 * (hi - lo); nb = int(bridge / dt); out = []; i = 0
    while i < len(on):
        if on[i]:
            j = i
            while j < len(on) and (on[j] or on[j:j + nb].any()): j += 1
            if min_dur < (j - i) * dt < max_dur: out.append((i * dt, j * dt))
            i = j
        else: i += 1
    return out, hi - lo


def _cut(db, lo, hi, quiet_db, gap):
    on = db[lo:hi] > db[lo:hi].max() - quiet_db; segs = []; i = 0
    while i < len(on):
        if on[i]:
            j = i
            while j < len(on) and (on[j] or on[j:j + gap].any()): j += 1
            segs.append((lo + i, lo + j)); i = j
        else: i += 1
    return segs


def motifs(A, nframes, gap_ms=28.0, quiet_db=42.0, max_s=1.5):
    """cut the tracks at the frames where nothing above quiet_db under the strophe's loudest is sounding for gap_ms; a piece still longer than max_s is cut again
    against its own loudest, with a tighter threshold and a shorter gap"""
    P = np.zeros(nframes)
    for tr in A['tracks']:
        for t, a in zip(tr['t'], tr['a']):
            if t < nframes: P[t] += a * a
    db = 10 * np.log10(P + 1e-12)
    segs = _cut(db, 0, nframes, quiet_db, int(gap_ms / 1000 * SR / T.HOP)); out = []
    for lo, hi in segs:
        if (hi - lo) * T.HOP / SR > max_s:
            for q, g in ((30, 20), (24, 14), (18, 10)):
                sub = _cut(db, lo, hi, q, int(g / 1000 * SR / T.HOP))
                if len(sub) > 1: out += sub; break
            else: out.append((lo, hi))
        else: out.append((lo, hi))
    return [s for s in out if (s[1] - s[0]) * T.HOP / SR > 0.03]


def main(rec, out, mode='song'):
    sr, x = wavfile.read(rec); x = x.astype(float) / 32768 if x.dtype == np.int16 else x.astype(float)
    segs, snr = strophes(x, sr, bridge=0.5, min_dur=0.25, max_dur=14.0) if mode == 'alarm' else strophes(x, sr)
    res = []
    floor = np.percentile(20 * np.log10(T.spectrogram(x[:min(len(x), 60 * sr)]) + 1e-9), 25, axis=0) + 4        # the recording's own background, per frequency
    for a, b in segs:
        a0, b0 = max(a - 0.15, 0), min(b + 0.15, len(x) / sr)
        seg = x[int(a0 * sr):int(b0 * sr)]
        A = T.analyse(seg, floor)
        if not A['tracks']: continue
        pk = max(max(t['a']) for t in A['tracks'])
        A['tracks'] = [t for t in A['tracks'] if max(t['a']) > pk * 10 ** (-40 / 20)]
        look = T.score(seg, T.synth(A))[0]
        ms = motifs(A, A['n'])
        if len(ms) < 2: continue
        n = len(ms); items = []
        for k, (i0, i1) in enumerate(ms):
            cls = 0 if k < (2 if n >= 6 else 1) else 2 if k >= n - (2 if n >= 6 else 1) else 1
            sub = [dict(t, t=[q - i0 for q in t['t']]) for t in A['tracks'] if i0 <= t['t'][len(t['t']) // 2] < i1]
            if not sub: continue
            items.append({'t0': i0 * T.HOP / sr, 't1': i1 * T.HOP / sr, 'cls': cls, 'A': {'tracks': sub, 'n': i1 - i0, 'len': (i1 - i0) * T.HOP + T.NF},
                          'gap_after': (ms[k + 1][0] - i1) * T.HOP / sr if k + 1 < n else None})
        res.append({'start': a0, 'dur': b0 - a0, 'snr': float(snr), 'look': look, 'motifs': items})
        print('strophe %.1f-%.1f s: %d motifs, texture r %.2f' % (a, b, len(items), look), flush=True)
    os.makedirs(out, exist_ok=True)
    pickle.dump(res, open(out + '/strophes.pkl', 'wb'))


if __name__ == '__main__':
    main(*sys.argv[1:4])
