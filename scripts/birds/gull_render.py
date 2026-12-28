#!/usr/bin/env python3
"""Put a train of rebuilt notes back together, on a continuous background, so the gaps are not digital silence.
A real recording never goes silent between notes (room, wind, distance: about -35 to -40 dB in the gaps); notes rebuilt one by one and
placed in empty space sound chopped and mechanical. The background is noise shaped like the real recording's own quiet moments.
usage: python3 -I scripts/birds/gull_render.py REC.wav TRAINDIR OUT.wav [train_index]
(TRAINDIR is what gull_train.py wrote: trains.json and n_TT_NN/synth.wav)"""
import json, os, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import welch


def background(x, sr, spans, n, seed=7):
    """Noise of n samples with the spectrum and level of x outside the given (start, end) spans (seconds)."""
    keep = np.ones(len(x), bool)
    for a, b in spans:
        keep[max(int((a - 0.03) * sr), 0):int((b + 0.08) * sr)] = False
    seg = x[keep]
    if len(seg) < sr // 4:                                    # no real gaps: a quiet floor 45 dB under the notes
        seg = x * 10 ** (-45 / 20)
    f, p = welch(seg, sr, nperseg=2048)
    amp = np.sqrt(np.interp(np.fft.rfftfreq(n, 1 / sr), f, p))
    rng = np.random.default_rng(seed)
    spec = amp * np.exp(2j * np.pi * rng.random(len(amp)))
    bed = np.fft.irfft(spec, n)
    return bed * (np.sqrt(np.mean(seg ** 2)) / (np.sqrt(np.mean(bed ** 2)) + 1e-12))


def render(rec, train_dir, train_index=0, pad=0.3, bed_gain=1.0):
    sr, x = wavfile.read(rec)
    x = x.astype(float) / 32768 if x.dtype == np.int16 else x.astype(float)
    trains = json.load(open(os.path.join(train_dir, 'trains.json')))
    tr = trains[train_index]
    t0, t1 = max(tr[0]['start'] - pad, 0), tr[-1]['end'] + pad + 0.3
    n0, n1 = int(t0 * sr), min(int(t1 * sr), len(x))
    y = np.zeros(n1 - n0)
    for p in tr:
        s = wavfile.read(os.path.join(train_dir, 'n_%02d_%02d' % (train_index, p['idx']), 'synth.wav'))[1].astype(float) / 32768
        k = int(max(p['start'] - 0.03, 0) * sr) - n0
        if k >= 0 and k + len(s) <= len(y):
            y[k:k + len(s)] += s
    spans = [(p['start'], p['end']) for p in tr]
    bed = background(x, sr, [(a, b) for a, b in spans], len(y)) * bed_gain
    return sr, x[n0:n1], y + bed, t0


if __name__ == '__main__':
    rec, d, out = sys.argv[1:4]
    sr, real, synth, t0 = render(rec, d, int(sys.argv[4]) if len(sys.argv) > 4 else 0)
    wavfile.write(out, sr, (np.clip(synth, -1, 1) * 32767).astype(np.int16))
    print('wrote %s (%.1f s)' % (out, len(synth) / sr))
