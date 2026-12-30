#!/usr/bin/env python3
"""A sinusoidal-tracks model for tonal bird song with fast pitch sweeps (the blackbird): a unit (a strophe, or a note) is a set of partial tracks, each a frequency curve and a level curve over time.
Analysis: a short-window spectrum (5.8 ms, a frame every 0.73 ms, zero-padded for fine peak interpolation), the peaks above the recording's own noise floor, joined frame to frame by continuity of
the predicted frequency. Synthesis: a sinusoid per track, phase integrated from its frequency. Nothing of the original waveform is kept, only the curves.
usage: python3 -I scripts/birds/bird_tracks.py REC.wav T0 T1 [OUTDIR]  (analyse, resynthesise, report how well the spectrogram is matched, write real.wav, synth.wav, compare.png)"""
import os, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import stft, get_window

SR = 44100
NF, HOP, NFFT = 256, 32, 1024
WIN = get_window('hann', NF)
FR = np.arange(NFFT // 2 + 1) * SR / NFFT
F_LO, F_HI = 700.0, 10000.0
K_LO, K_HI = int(F_LO / (SR / NFFT)), int(F_HI / (SR / NFFT))


def spectrogram(x):
    n = 1 + (len(x) - NF) // HOP
    idx = np.arange(NF)[None, :] + HOP * np.arange(n)[:, None]
    X = np.fft.rfft(x[idx] * WIN, NFFT, axis=1)
    return np.abs(X) * 2 / WIN.sum()                            # amplitude of a sine at its peak


def peaks(S, floor_db, rel_db=36.0, above_db=7.0, maxp=12):
    """per frame, the spectral peaks (freq Hz, amp, dB) above the floor and within rel_db of the frame's strongest"""
    out = []
    L = 20 * np.log10(S + 1e-9)
    for t in range(S.shape[0]):
        l = L[t]
        c = np.where((l[K_LO:K_HI] > l[K_LO - 1:K_HI - 1]) & (l[K_LO:K_HI] >= l[K_LO + 1:K_HI + 1]))[0] + K_LO
        if not len(c): out.append(np.zeros((0, 2))); continue
        top = l[c].max()
        c = c[(l[c] > floor_db[c] + above_db) & (l[c] > top - rel_db)]
        c = c[np.argsort(-l[c])][:maxp]
        a, b, d = l[c - 1], l[c], l[c + 1]
        den = a - 2 * b + d
        off = np.where(den < 0, 0.5 * (a - d) / np.where(den < 0, den, -1), 0.0)
        pk = b - 0.25 * (a - d) * off
        out.append(np.stack([(c + off) * SR / NFFT, 10 ** (pk / 20)], 1))
    return out


def link(pk, tol_hz=170.0, tol_rel=0.06, max_gap=2, min_len=6):
    """join peaks of successive frames into tracks, each frame going to the nearest unclaimed track whose predicted frequency is close"""
    live, done = [], []
    for t, P in enumerate(pk):
        used = set()
        cand = []
        for ti, tr in enumerate(live):
            f, a = tr['f'][-1], None
            vel = (tr['f'][-1] - tr['f'][-4]) / 3 if len(tr['f']) >= 4 else 0.0
            pred = f + vel * (t - tr['t'][-1])
            for pi in range(len(P)):
                d = abs(P[pi, 0] - pred)
                if d <= max(tol_hz, tol_rel * pred): cand.append((d, ti, pi))
        for d, ti, pi in sorted(cand):
            if ti in used or ('p%d' % pi) in used: continue
            used.add(ti); used.add('p%d' % pi)
            tr = live[ti]; tr['t'].append(t); tr['f'].append(P[pi, 0]); tr['a'].append(P[pi, 1])
        nxt = []
        for ti, tr in enumerate(live):
            if tr['t'][-1] >= t - max_gap: nxt.append(tr)
            else: done.append(tr)
        for pi in range(len(P)):
            if ('p%d' % pi) not in used: nxt.append({'t': [t], 'f': [P[pi, 0]], 'a': [P[pi, 1]]})
        live = nxt
    done += live
    return [tr for tr in done if len(tr['t']) >= min_len]


def analyse(x, floor_db=None):
    S = spectrogram(x)
    if floor_db is None: floor_db = np.percentile(20 * np.log10(S + 1e-9), 25, axis=0) + 4
    tracks = link(peaks(S, floor_db))
    return {'tracks': tracks, 'n': S.shape[0], 'len': len(x)}


def synth(A, seed=2):
    n = A['len']
    y = np.zeros(n + NF)
    for tr in A['tracks']:
        t = np.array(tr['t']); f = np.array(tr['f']); a = np.array(tr['a'])
        # fill gaps by interpolation, and fade in and out over 2 frames
        tt = np.arange(t[0], t[-1] + 1); f = np.interp(tt, t, f); a = np.interp(tt, t, a)
        a = np.concatenate([[0], a, [0]]); f = np.concatenate([[f[0]], f, [f[-1]]]); tt = np.concatenate([[tt[0] - 1], tt, [tt[-1] + 1]])
        s0, s1 = tt[0] * HOP + NF // 2, tt[-1] * HOP + NF // 2
        s = np.arange(max(s0, 0), min(s1, n))
        fi = np.interp(s, tt * HOP + NF // 2, f); ai = np.interp(s, tt * HOP + NF // 2, a)
        ph = np.cumsum(2 * np.pi * fi / SR)
        y[s] += ai * np.sin(ph + (hash((seed, int(tt[0]), int(f[0]))) % 628) / 100)
    return y[:n]


def score(real, syn, lo=700, hi=9000):
    """how well the singing is matched: on the bins where the bird is clearly above the recording's own background (10 dB over its 25th percentile, within 40 dB of the loudest),
    the correlation of the log spectrograms (unblurred) and the mean dB difference. The background itself is not part of the song."""
    f, t, Za = stft(real, SR, nperseg=512, noverlap=384); _, _, Zb = stft(syn, SR, nperseg=512, noverlap=384)
    m = (f >= lo) & (f <= hi)
    A = 20 * np.log10(np.abs(Za[m]) + 1e-6); B = 20 * np.log10(np.abs(Zb[m]) + 1e-6)
    sig = (A > np.percentile(A, 25, axis=1, keepdims=True) + 10) & (A > A.max() - 40)
    a, b = A[sig], np.maximum(B[sig], A[sig].min() - 20)
    return float(np.corrcoef(a, b)[0, 1]), float(np.mean(np.abs(a - b)))


if __name__ == '__main__':
    rec, t0, t1 = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
    out = sys.argv[4] if len(sys.argv) > 4 else '.'
    sr, x = wavfile.read(rec); x = x.astype(float) / 32768 if x.dtype == np.int16 else x.astype(float)
    x = x[int(t0 * sr):int(t1 * sr)]
    A = analyse(x); y = synth(A)
    r, d = score(x, y)
    print('%d tracks, %d track-frames, texture r %.3f, mean |dB| diff %.1f' % (len(A['tracks']), sum(len(t['t']) for t in A['tracks']), r, d))
    os.makedirs(out, exist_ok=True)
    k = 0.8 / max(np.abs(x).max(), np.abs(y).max())
    wavfile.write(out + '/real.wav', SR, (x * k * 32767).astype(np.int16)); wavfile.write(out + '/synth.wav', SR, (y * k * 32767).astype(np.int16))


# ---- packing: what would ship in the game --------------------------------------------------------------------------------------------------------------------------------------
import gzip as _gz

D = 4                      # keep every 4th frame (2.9 ms); decoding interpolates
FSTEP = 0.003              # frequency in steps of 0.3 % (log)
ASTEP, ADB0 = 1.5, -110.0  # level in 1.5 dB steps from -110 dB re full scale


def _vi(n):
    out = bytearray()
    while n >= 0x80: out.append((n & 0x7f) | 0x80); n >>= 7
    out.append(n); return bytes(out)


def _zz(v): return (v << 1) ^ (v >> 31) if v < 0 else v << 1


def _rd(b, i):
    n, sh = 0, 0
    while True:
        c = b[i]; i += 1; n |= (c & 0x7f) << sh; sh += 7
        if c < 0x80: return n, i


def pack(A, min_pts=3):
    """-> bytes (before gzip). Per track (ordered by start): start gap, points, first f and level, then zigzag deltas of both."""
    trs = []
    for tr in sorted(A['tracks'], key=lambda t: t['t'][0]):
        t = np.array(tr['t']); f = np.array(tr['f']); a = np.array(tr['a'])
        k = t >= 0; t, f, a = t[k], f[k], a[k]                      # a track that began before a cut keeps only its part inside
        if len(t) < 2: continue
        tt = np.arange(t[0], t[-1] + 1, D)
        if len(tt) < min_pts: continue
        fq = np.round(np.log(np.interp(tt, t, f) / F_LO) / FSTEP).astype(int)
        aq = np.round((20 * np.log10(np.interp(tt, t, a) + 1e-9) - ADB0) / ASTEP).astype(int).clip(0, 255)
        trs.append((tt[0] // D, fq, aq))
    trs.sort(key=lambda q: q[0])
    out = bytearray(_vi(A['len']) + _vi(len(trs)))
    prev = 0
    for s, fq, aq in trs:
        out += _vi(s - prev) + _vi(len(fq)) + _vi(_zz(int(fq[0]))) + bytes([int(aq[0])])
        out += b''.join(_vi(_zz(int(d))) for d in np.diff(fq)) + b''.join(_vi(_zz(int(d))) for d in np.diff(aq))
        prev = s
    return bytes(out)


def unpack(b):
    n, i = _rd(b, 0); nt, i = _rd(b, i); tracks = []; prev = 0
    for _ in range(nt):
        g, i = _rd(b, i); m, i = _rd(b, i); f0, i = _rd(b, i); f0 = (f0 >> 1) ^ -(f0 & 1); a0 = b[i]; i += 1
        fq = [f0]; aq = [a0]
        for _ in range(m - 1):
            z, i = _rd(b, i); fq.append(fq[-1] + ((z >> 1) ^ -(z & 1)))
        for _ in range(m - 1):
            z, i = _rd(b, i); aq.append(aq[-1] + ((z >> 1) ^ -(z & 1)))
        prev += g
        t = (prev + np.arange(m)) * D
        tracks.append({'t': list(t), 'f': list(F_LO * np.exp(np.array(fq) * FSTEP)), 'a': list(10 ** ((np.array(aq) * ASTEP + ADB0) / 20))})
    return {'tracks': tracks, 'n': 0, 'len': n}
