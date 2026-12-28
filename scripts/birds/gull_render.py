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


def bed_psd(x, sr, spans, quiet=0.2):
    """The spectrum and level of the background of x: the quietest `quiet` share of the stretches outside the given (start, end) spans
    (seconds). Taking only the quietest keeps the tails of calls, and calls the note finder missed, out of the background."""
    keep = np.ones(len(x), bool)
    for a, b in spans:
        keep[max(int((a - 0.03) * sr), 0):int((b + 0.08) * sr)] = False
    blk = int(0.1 * sr)
    nb = len(x) // blk
    idx = [i for i in range(nb) if keep[i * blk:(i + 1) * blk].all()]
    if len(idx) < 3:                                          # no real gaps: a quiet floor 45 dB under the notes
        seg = x * 10 ** (-45 / 20)
    else:
        en = np.array([np.mean(x[i * blk:(i + 1) * blk] ** 2) for i in idx])
        pick = np.argsort(en)[:max(int(len(idx) * quiet), 2)]
        seg = np.concatenate([x[idx[j] * blk:(idx[j] + 1) * blk] for j in sorted(pick)])
    f, p = welch(seg, sr, nperseg=2048)
    return f, p, float(np.sqrt(np.mean(seg ** 2)))


def bed_noise(f, p, rms, sr, n, seed=7):
    """Noise of n samples with the given spectrum and rms."""
    amp = np.sqrt(np.interp(np.fft.rfftfreq(n, 1 / sr), f, p))
    spec = amp * np.exp(2j * np.pi * np.random.default_rng(seed).random(len(amp)))
    bed = np.fft.irfft(spec, n)
    return bed * (rms / (np.sqrt(np.mean(bed ** 2)) + 1e-12))


def background(x, sr, spans, n, seed=7):
    f, p, rms = bed_psd(x, sr, spans)
    return bed_noise(f, p, rms, sr, n, seed)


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


def render_span(rec, train_dir, t0, t1, bed_gain=1.0, pre=0.03):
    """Every analysed note whose start falls in [t0, t1] seconds of the recording, rebuilt and put on the recording's quiet background.
    Returns (sr, real excerpt, rebuilt excerpt)."""
    sr, x = wavfile.read(rec)
    x = x.astype(float) / 32768 if x.dtype == np.int16 else x.astype(float)
    trains = json.load(open(os.path.join(train_dir, 'trains.json')))
    n0, n1 = int(t0 * sr), min(int(t1 * sr), len(x))
    y = np.zeros(n1 - n0)
    allp = [(ti, p) for ti, t in enumerate(trains) for p in t]
    for ti, p in allp:
        if not (t0 <= p['start'] <= t1):
            continue
        s = wavfile.read(os.path.join(train_dir, 'n_%02d_%02d' % (ti, p['idx']), 'synth.wav'))[1].astype(float) / 32768
        k = int(max(p['start'] - pre, 0) * sr) - n0              # pre: how far before the note the rebuilt clip starts (0.03 notes, 0.1 whole calls)
        if k >= 0 and k + len(s) <= len(y):
            y[k:k + len(s)] += s
    f, pp, rms = bed_psd(x, sr, [(p['start'], p['end']) for _, p in allp])
    return sr, x[n0:n1], y + bed_noise(f, pp, rms, sr, len(y)) * bed_gain


if __name__ == '__main__':
    rec, d, out = sys.argv[1:4]
    sr, real, synth, t0 = render(rec, d, int(sys.argv[4]) if len(sys.argv) > 4 else 0)
    wavfile.write(out, sr, (np.clip(synth, -1, 1) * 32767).astype(np.int16))
    print('wrote %s (%.1f s)' % (out, len(synth) / sr))
