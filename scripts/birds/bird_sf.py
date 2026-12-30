#!/usr/bin/env python3
"""A source-filter model for harsh, pulsed bird calls (rook caw, and later the buzzard, owl and others), where the gull's tonal-lines model fits badly.
A call is: a pitch track f0(t) (the rate of the vocal pulses), a periodicity h(t) (0 = all noise, 1 = a clean pulse train), a loudness-and-colour envelope E(t, band)
(24 log-spaced bands, 150 Hz to 10 kHz, true RMS amplitudes) and the note's length. Synthesis: an excitation of a jittered pulse train and white noise, mixed by h(t),
is put through a short-time filter that forces the measured envelope E on it band by band, so the spectral shape is exact while the pulse structure comes from f0 and h.
usage: python3 -I scripts/birds/bird_sf.py REC.wav T0 T1 [OUTDIR]  (analyse a note, resynthesise, report the look score, write real.wav, synth.wav, compare.png)"""
import os, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import stft, istft, butter, sosfiltfilt
from scipy.ndimage import median_filter, gaussian_filter

SR = 44100
NF, HOP = 512, 128                                           # analysis: 11.6 ms window, 2.9 ms hop
NBIN = 116                                                   # fine magnitudes: bins 1..116 of the 512-point frame (86 Hz apart, to 10 kHz)
EDGES = np.geomspace(150, 10000, 25)
CENT = np.sqrt(EDGES[:-1] * EDGES[1:])
_FB = np.arange(NF // 2 + 1) * SR / NF
VALID = np.array([((_FB >= EDGES[b]) & (_FB < EDGES[b + 1])).any() for b in range(24)])      # the lowest bands can be narrower than a bin: those carry no measurement
GL = int(os.environ.get('GL', '0'))
FINE_OFF = os.environ.get('FINE_OFF', '0') == '1'
F_LO, F_HI = float(os.environ.get('F_LO', 150)), float(os.environ.get('F_HI', 900))


def analyse(x, sr=SR, f_lo=None, f_hi=None):
    f_lo, f_hi = f_lo or F_LO, f_hi or F_HI
    f, t, Z = stft(x, sr, window='hann', nperseg=NF, noverlap=NF - HOP, boundary=None, padded=False)
    M = np.abs(Z)                                              # (scipy gives A/2 for a sine of amplitude A; bands below sum power, so the same units come back out of synth)
    # the envelope: RMS amplitude in each band (sum of power over the bins of the band, as an amplitude)
    E = np.zeros((24, M.shape[1]))
    for b in range(24):
        m = (f >= EDGES[b]) & (f < EDGES[b + 1])
        E[b] = np.sqrt(np.sum(M[m] ** 2, axis=0) + 1e-18)
    # pitch: harmonic-sum salience on a longer window, then the best path (a pulse rate glides, rarely jumps)
    NL = 1024
    fl, tl, ZL = stft(x, sr, window='hann', nperseg=NL, noverlap=NL - HOP, boundary=None, padded=False)
    ML = np.abs(ZL)
    cand = np.arange(f_lo, f_hi, 2.0)
    S = np.zeros((len(cand), ML.shape[1]))
    for k in range(1, 9):
        S += np.log(np.array([np.interp(cand * k, fl, ML[:, j]) for j in range(ML.shape[1])]).T + 1e-6) / np.sqrt(k)
    D = -S[:, 0].copy(); back = np.zeros(S.shape, int)
    ic = np.arange(len(cand))
    for q in range(1, S.shape[1]):
        # cost of moving between candidates: 0.05 per 2 Hz step, capped at a flat jump cost
        best = np.empty(len(cand)); arg = np.empty(len(cand), int)
        am = int(np.argmin(D))
        for i in range(0, len(cand), 1):
            lo, hi = max(0, i - 40), min(len(cand), i + 41)
            c = D[lo:hi] + 0.05 * np.abs(ic[lo:hi] - i)
            j = int(np.argmin(c)); best[i] = c[j]; arg[i] = lo + j
        jump = D[am] + 6.0
        take = jump < best
        best = np.where(take, jump, best); arg = np.where(take, am, arg)
        D = best - S[:, q]; back[:, q] = arg
    path = np.zeros(S.shape[1], int); path[-1] = int(np.argmin(D))
    for q in range(S.shape[1] - 1, 0, -1):
        path[q - 1] = back[path[q], q]
    f0l = cand[path]
    n = min(len(f0l), M.shape[1])
    f0 = median_filter(f0l[:n], 3)
    # periodicity: how far each harmonic peak (within one bin of k f0) stands above the valley after it, on the long window.
    # h = the strength of the periodicity over the first 1.5 kHz; fc = the highest frequency where it still shows (12 dB or more)
    h = np.zeros(n); fc = np.zeros(n)
    for j in range(n):
        rip, fk_ = [], []
        for k in range(1, 60):
            fk = k * f0[j]
            if fk > 8000: break
            ip, iv = int(round(fk / fl[1])), int(round((fk + f0[j] / 2) / fl[1]))
            rip.append(10 * np.log10((np.max(ML[ip - 1:ip + 2, j]) ** 2 + 1e-18) / (np.mean(ML[iv - 1:iv + 2, j]) ** 2 + 1e-18))); fk_.append(fk)
        rip, fk_ = np.array(rip), np.array(fk_)
        low = rip[fk_ < 1500]
        h[j] = np.mean(low) if len(low) else 0
        good = np.where(rip > 12)[0]
        fc[j] = fk_[good[-1]] if len(good) else 0
    h = np.clip((h - 0.5) / 5, 0, 1)
    fc = np.maximum(gaussian_filter(fc, 1.5), 0)
    return {'f0': f0, 'h': gaussian_filter(h, 1.0), 'fc': fc[:n], 'E': E[:, :n], 'M': M[1:NBIN + 1, :n], 'n': len(x), 'hop': HOP}


def model_mag(A, nb=40, kmax_hz=9000):
    """The magnitudes a smaller recipe would give: a smooth floor (the median across a window as wide as the pitch picks the valleys of the harmonic comb,
    smoothed to nb log-spaced knots) plus the measured peak at each harmonic of f0, spread as the window's main lobe."""
    from scipy.ndimage import uniform_filter1d
    M = A['M']; nbin, nfr = M.shape; f0 = A['f0']; df = SR / NF
    N = np.zeros_like(M)
    for j in range(nfr):
        N[:, j] = median_filter(M[:, j], size=max(3, int(round(f0[j] / df)) | 1), mode='nearest')
    fb = (np.arange(nbin) + 1) * df; knots = np.geomspace(150, 10000, nb)
    L = np.log(np.maximum(N, 1e-9)); Ls = np.zeros_like(L)
    for j in range(nfr):
        Ls[:, j] = np.interp(np.log(fb), np.log(knots), np.interp(np.log(knots), np.log(fb), L[:, j]))
    N = np.exp(uniform_filter1d(Ls, 3, axis=1)); out = N ** 2
    for j in range(nfr):
        k = 1
        while k * f0[j] < kmax_hz and k < 60:
            b0 = k * f0[j] / df - 1; lo = int(np.floor(b0)) - 1
            seg = M[max(lo, 0):max(lo + 4, 0), j]
            a = seg.max() if len(seg) else 0.0
            d = np.arange(nbin) - b0
            lobe = 0.5 * np.sinc(d) + 0.25 * np.sinc(d - 1) + 0.25 * np.sinc(d + 1); lobe[np.abs(d) >= 2] = 0
            out[:, j] += max(a ** 2 - N[min(max(int(round(b0)), 0), nbin - 1), j] ** 2, 0) * lobe ** 2
            k += 1
    return np.sqrt(out)


def synth(A, sr=SR, seed=2):
    n, f0, h, E = A['n'], A['f0'], A['h'], A['E']
    rng = np.random.default_rng(seed)
    nfr = E.shape[1]
    tc = (NF / 2 + np.arange(nfr) * HOP) / sr
    tt = np.arange(n) / sr
    F0 = np.interp(tt, tc, f0)
    F0 = F0 * (1 + 0.002 * np.convolve(rng.standard_normal(n), np.ones(220) / 220, 'same') * 15)    # slight jitter: pulses are never exact
    H = np.interp(tt, tc, h)
    ph = np.cumsum(F0) / sr
    # a band-limited pulse train: sum of harmonics up to 8 kHz with a gentle tilt (the filter below sets the real shape)
    pulse = np.zeros(n)
    for k in range(1, int(8000 / max(F0.min(), 100)) + 1):
        pulse += (k * F0 < 8000) * np.cos(2 * np.pi * k * ph + 0.9 * k * k % 6.28) / np.sqrt(k)
    noise = rng.standard_normal(n)
    pulse /= (np.sqrt(np.mean(pulse ** 2)) + 1e-12)
    P = 2 * NF                                                  # pad both ends: the inverse transform is unreliable where fewer than all four frames overlap
    pulse, noise = np.pad(pulse, (P, P)), np.pad(noise, (P, P))
    E = np.pad(E, ((0, 0), (P // HOP, P // HOP)), mode='edge')
    nfr = E.shape[1]
    fcp = np.pad(A['fc'], (P // HOP, P // HOP), mode='edge'); hp_ = np.pad(A['h'], (P // HOP, P // HOP), mode='edge')
    f, t, Zp = stft(pulse, sr, window='hann', nperseg=NF, noverlap=NF - HOP, boundary=None, padded=False)
    _, _, Zn = stft(noise, sr, window='hann', nperseg=NF, noverlap=NF - HOP, boundary=None, padded=False)
    k = min(Zp.shape[1], nfr)
    # per bin: the pulse train below the periodicity cut-off (weighted by how periodic the call is), noise above and elsewhere
    W = np.zeros((len(f), k))
    for j in range(k):
        W[:, j] = hp_[j] / (1 + np.exp((f - max(fcp[j], 250)) / (0.12 * max(fcp[j], 250))))
    Z = (W * Zp[:, :k] + np.sqrt(1 - W ** 2) * Zn[:, :k])
    NB_ = A['M'].shape[0] if A.get('M') is not None else 0
    Mt = np.pad(A['M'], ((0, 0), (P // HOP, P // HOP)), mode='edge') if A.get('M') is not None else None
    if Mt is not None and not FINE_OFF:
        # the fine layer: force the measured magnitude on every bin (the excitation only supplies the phase, and with it the pulse and noise texture)
        for j in range(k):
            mag = np.abs(Z[1:NB_ + 1, j]) + 1e-12
            Z[1:NB_ + 1, j] *= Mt[:, j] / mag
            Z[NB_ + 1:, j] = 0; Z[0, j] = 0
    else:
        lc, lf = np.log(CENT), np.log(np.maximum(f, 1))
        for j in range(k):
            mag = np.abs(Z[:, j])
            eb = np.zeros(24)
            for b in range(24):
                m = (f >= EDGES[b]) & (f < EDGES[b + 1])
                eb[b] = np.sqrt(np.sum(mag[m] ** 2) + 1e-18)
            ratio = E[:, j] / eb
            g = np.exp(np.interp(lf, lc[VALID], np.log(np.maximum(ratio[VALID], 1e-9)), left=-30, right=-30))
            g[(f < EDGES[0]) | (f >= EDGES[-1])] = 0
            Z[:, j] *= g
    _, y = istft(Z, sr, window='hann', nperseg=NF, noverlap=NF - HOP, boundary=False)
    y = np.pad(y, (0, max(0, n + 2 * P - len(y))))[:n + 2 * P]
    if Mt is not None and not FINE_OFF:
        # a few rounds of making the spectrogram consistent: re-analyse, put the target magnitudes back on the new phases, and rebuild (Griffin and Lim)
        for _ in range(GL):
            _, _, Zi = stft(y, sr, window='hann', nperseg=NF, noverlap=NF - HOP, boundary=None, padded=False)
            kk = min(Zi.shape[1], Mt.shape[1])
            Zn2 = np.zeros_like(Zi)
            Zn2[1:NB_ + 1, :kk] = Zi[1:NB_ + 1, :kk] / (np.abs(Zi[1:NB_ + 1, :kk]) + 1e-12) * Mt[:, :kk]
            _, y2 = istft(Zn2, sr, window='hann', nperseg=NF, noverlap=NF - HOP, boundary=False)
            y = np.pad(y2, (0, max(0, n + 2 * P - len(y2))))[:n + 2 * P]
    return y[P:P + n]


def look(a, b, lo=150, hi=6000):
    n = min(len(a), len(b))
    Zs = []
    for s in (a[:n], b[:n]):
        f, t, z = stft(s, SR, window='hann', nperseg=1024, noverlap=896, boundary=None, padded=False)
        Zs.append(20 * np.log10(np.abs(z[int(lo / f[1]):int(hi / f[1])]) + 1e-9))
    top = Zs[0].max()
    A, B = (gaussian_filter(np.maximum(v, top - 70), (1.5, 3)) for v in Zs)
    return float(np.corrcoef(A.ravel(), B.ravel())[0, 1])


def texture(a, b, lo=150, hi=8000):
    """An unblurred comparison: the correlation of the two log spectrograms (512-point frames, hop 128) over the loud part of the note, and the mean absolute difference in dB."""
    n = min(len(a), len(b))
    Zs = []
    for sgn in (a[:n], b[:n]):
        f, t, z = stft(sgn, SR, window='hann', nperseg=NF, noverlap=NF - HOP, boundary=None, padded=False)
        Zs.append(20 * np.log10(np.abs(z[int(lo / f[1]):int(hi / f[1])]) + 1e-7))
    A, Bm = Zs
    m = A.max(0) > A.max() - 35                                     # frames within 35 dB of the loudest
    A, Bm = A[:, m], Bm[:, m]
    top = A.max()
    A, Bm = np.maximum(A, top - 70), np.maximum(Bm, top - 70)
    return float(np.corrcoef(A.ravel(), Bm.ravel())[0, 1]), float(np.mean(np.abs(A - Bm)))


if __name__ == '__main__':
    rec, T0, T1 = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
    out = sys.argv[4] if len(sys.argv) > 4 else None
    sr, x = wavfile.read(rec)
    x = x.astype(float) / 32768
    seg = x[int((T0 - 0.03) * sr):int((T1 + 0.03) * sr)]
    A = analyse(seg)
    y = synth(A)
    sc = look(seg, y)
    ra = np.sqrt(np.mean(seg ** 2)); rs = np.sqrt(np.mean(y ** 2))
    tx = texture(seg, y)
    print('texture r=%.3f diff %.1f dB' % tx, end='  ')
    print('look %.3f  level synth/real %.2f dB  f0 median %.0f Hz  periodicity mean %.2f' % (sc, 20 * np.log10(rs / ra), np.median(A['f0']), A['h'].mean()))
    if out:
        os.makedirs(out, exist_ok=True)
        wavfile.write(out + '/real.wav', SR, (seg * 32767).astype(np.int16)); wavfile.write(out + '/synth.wav', SR, (np.clip(y, -1, 1) * 32767).astype(np.int16))
        import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
        fig, ax = plt.subplots(2, 1, figsize=(10, 6), sharex=True)
        for a_, s_, nm in zip(ax, (seg, y), ('real', 'synth')):
            f, t, Z = stft(s_, SR, nperseg=1024, noverlap=896); a_.imshow(20 * np.log10(np.abs(Z[:int(6000 / f[1])]) + 1e-9), origin='lower', aspect='auto', extent=(0, len(s_) / SR, 0, 6), cmap='magma', vmin=-110, vmax=-30); a_.set_title(nm)
        fig.savefig(out + '/compare.png', dpi=60)
