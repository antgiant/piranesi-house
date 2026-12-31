#!/usr/bin/env python3
"""Find the calls in a recording of a harsh-voiced bird, model each with bird_sf, and save them (recipes, the time of each, and a look score).
usage: python3 -I scripts/birds/bird_train.py REC.wav KIND OUTDIR [LO_HZ HI_HZ [F0_LO F0_HI]]
Writes OUTDIR/notes.pkl: a list of {start, dur, look, rms, snr, A (the bird_sf analysis, arrays only)}."""
import os, pickle, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfiltfilt
from scipy.ndimage import percentile_filter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bird_sf as B


def find_calls(x, sr, lo=300, hi=5000, rise_db=9.0, min_dur=0.06, max_dur=float(os.environ.get('MAX_DUR', 1.2)), bridge=float(os.environ.get('BRIDGE', 0.04))):
    y = sosfiltfilt(butter(4, [lo, hi], 'bp', fs=sr, output='sos'), x)
    h = int(0.01 * sr)
    env = np.sqrt(np.convolve(y ** 2, np.ones(h) / h, 'same')[::h] + 1e-12)
    db = 20 * np.log10(env)
    floor = percentile_filter(db, 10, size=300, mode='nearest')      # the quietest tenth over 3 s
    on = db > floor + rise_db
    # bridge short gaps, then keep long enough regions
    segs, i, n = [], 0, len(on)
    while i < n:
        if on[i]:
            j = i
            while j < n and (on[j] or (j + int(bridge / 0.01) < n and on[j:j + int(bridge / 0.01) + 1].any())): j += 1
            if min_dur <= (j - i) * 0.01 <= max_dur: segs.append((i * 0.01, j * 0.01, float(np.mean(db[i:j] - floor[i:j]))))
            i = j
        else: i += 1
    return segs


def main(rec, kind, out, lo=300, hi=5000, f0lo=150, f0hi=900):
    sr, x = wavfile.read(rec)
    x = x.astype(float) / 32768
    if x.ndim > 1: x = x.mean(1)
    assert sr == 44100, sr
    segs = find_calls(x, sr, lo, hi)
    notes = []
    for (a, b, snr) in segs:
        a0, b0 = max(0, a - 0.03), min(len(x) / sr, b + 0.03)
        seg = x[int(a0 * sr):int(b0 * sr)]
        if len(seg) < 2048 or np.abs(seg).max() > float(os.environ.get('CLIP', 0.99)): continue          # clipped notes are not clean
        try:
            A = B.analyse(seg, sr, f_lo=f0lo, f_hi=f0hi)
            y = B.synth(A)
        except Exception as e:
            continue
        notes.append({'start': a, 'dur': b - a, 'pad': a - a0, 'look': B.look(seg, y), 'rms': float(np.sqrt(np.mean(seg ** 2))), 'snr': snr, 'A': A, 'kind': kind, 'rec': os.path.basename(rec)})
    os.makedirs(out, exist_ok=True)
    pickle.dump(notes, open(out + '/notes.pkl', 'wb'))
    lk = [n['look'] for n in notes]
    print('%s: %d calls found, %d analysed, look median %.3f' % (os.path.basename(rec), len(segs), len(notes), np.median(lk) if lk else 0))


if __name__ == '__main__':
    a = sys.argv
    main(a[1], a[2], a[3], *(float(v) for v in a[4:8]))
