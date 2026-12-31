"""A bill clap, measured and rebuilt (nothing of the recording is kept).

A clap is a very short broadband click or a burst of a few of them. We keep, for each of NB log-spaced bands (60 Hz to 16 kHz: the hollow body of the clap is below 1 kHz), the
rms level every 2 ms (the room's own noise subtracted, quantised in 3 dB steps), and rebuild it as band-passed noise with that
level. The gaps between claps in a train are kept separately, as the rhythm.

  python3 -I clap_model.py REC.wav OUTDIR     -> OUTDIR/events.pkl: [{t, dur, E (NB x nframes, dB), snr, train, look}]
"""
import os, pickle, sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import lfilter, butter, sosfiltfilt, hilbert

SR = 44100
NB = 28
F_LO, F_HI = 60.0, 16000.0
EDGES = F_LO * (F_HI / F_LO) ** (np.arange(NB + 1) / NB)
CENTRES = np.sqrt(EDGES[:-1] * EDGES[1:])
Q = 5.0
HOP = 88                     # 2 ms
STEP_DB = 3.0
DB0 = -100.0                 # level code 1 is DB0 + STEP_DB; 0 is silence
PAD = 0.012
LOW_MAX = 1400.0                                                # below this the clap is a few damped tones (a wooden thump); above it, band noise (the click)
HI0 = int(np.argmax(CENTRES >= LOW_MAX))
MODES = 5
BODY = np.where((CENTRES > 1500) & (CENTRES < 8000))[0]        # the click's body
LOW = np.where((CENTRES > 100) & (CENTRES < 1200))[0]           # the hollow thump


def biquad(fc, q=Q, sr=SR):
    """RBJ band-pass, constant 0 dB peak gain."""
    w0 = 2 * np.pi * fc / sr; al = np.sin(w0) / (2 * q)
    b = np.array([al, 0, -al]); a = np.array([1 + al, -2 * np.cos(w0), 1 - al])
    return b / a[0], a / a[0]


def band_noise(n, seed=1, sr=SR):
    """Unit-rms noise in each band, shape (NB, n)."""
    rng = np.random.default_rng(seed); w = rng.standard_normal(n + 3000)
    out = np.zeros((NB, n))
    for k in range(NB):
        b, a = biquad(CENTRES[k], sr=sr); y = lfilter(b, a, w)[3000:]
        out[k] = y / (np.sqrt(np.mean(y ** 2)) + 1e-12)
    return out


def band_rms(x, sr=SR):
    """Per band, the rms of each 2 ms frame, shape (NB, nframes)."""
    nf = len(x) // HOP; out = np.zeros((NB, nf), np.float32)
    for k in range(NB):
        b, a = biquad(CENTRES[k], sr=sr); y = lfilter(b, a, x)[:nf * HOP]
        out[k] = np.sqrt((y.reshape(nf, HOP) ** 2).mean(1))
    return out


def to_db(E):
    return 20 * np.log10(np.maximum(E, 1e-9))


def quant(Edb, peak_db):
    """dB -> level codes 0..255 (0 = silent: more than 45 dB under this event's loudest band-frame, or under the floor)."""
    q = np.round((Edb - DB0) / STEP_DB).astype(int)
    q[Edb < peak_db - 45] = 0
    return np.clip(q, 0, 255)


def dequant(q):
    return np.where(q > 0, DB0 + q * STEP_DB, -200.0)


def synth(Edb, seed=1, sr=SR, modes=(), padf=0):
    """Edb: (NB, nframes) levels in dB (-200 = silent), one value per 2 ms; only bands from HI0 up are used (noise: the click).
    modes: [(f Hz, amplitude, tau s, phase rad)] damped tones (the hollow body), starting padf frames in. -> samples."""
    nf = Edb.shape[1]; n = nf * HOP + HOP
    N = band_noise(n, seed, sr)
    amp = 10 ** (Edb / 20); tc = (np.arange(nf) + 0.5) * HOP
    xs = np.arange(n); out = np.zeros(n)
    for k in range(HI0, NB):
        a = np.interp(xs, tc, amp[k], left=0.0, right=0.0)
        out += N[k] * a
    t = np.arange(n) / sr
    for f, A, tau, ph in modes:
        tt = t - padf * HOP / sr; m = tt >= 0
        env = np.zeros(n); env[m] = A * np.exp(-tt[m] / tau) * np.minimum(1.0, tt[m] / 0.0004)
        out += env * np.cos(2 * np.pi * f * tt + ph)
    return out


def extract_modes(xl, on, end, sr=SR, k=MODES):
    """The clap's hollow body: up to k damped tones below LOW_MAX, from the low-passed signal xl between sample `on` (the click) and `end`."""
    a = on + int(0.004 * sr); b = min(end, on + int(0.15 * sr))
    if b - a < int(0.03 * sr): return []
    seg = xl[a:b] * np.hanning(b - a); nfft = 32768
    S = np.abs(np.fft.rfft(seg, nfft)); fr = np.fft.rfftfreq(nfft, 1 / sr); sel = (fr > 70) & (fr < LOW_MAX)
    db = 20 * np.log10(S[sel] + 1e-12); ff = fr[sel]
    peaks = [i for i in range(2, len(db) - 2) if db[i] == db[i - 2:i + 3].max() and db[i] > db.max() - 24]
    picked = []
    for i in sorted(peaks, key=lambda i: -db[i]):
        if all(abs(ff[i] - ff[j]) > 40 for j in picked): picked.append(i)
        if len(picked) >= k: break
    out = []
    w0 = max(0, on - int(0.02 * sr)); w1 = min(len(xl), b + int(0.02 * sr))
    for i in picked:
        f = float(ff[i]); bw = max(30.0, 0.16 * f)
        sos = butter(2, [max(20.0, f - bw), f + bw], 'bandpass', fs=sr, output='sos'); y = sosfiltfilt(sos, xl[w0:w1])
        z = hilbert(y); env = np.abs(z); ph = np.unwrap(np.angle(z))
        i0 = on - w0; t = (np.arange(len(y)) - i0) / sr
        m = (t >= 0.004) & (t <= (b - on) / sr)
        if m.sum() < 20: continue
        pk = env[m].max(); m &= env > pk * 10 ** (-25 / 20)
        # keep the run from the first sample to where it first drops 25 dB
        idx = np.where(m)[0]
        if len(idx) < 20: continue
        lo, hi = idx[0], idx[0]
        for q in idx[1:]:
            if q - hi > 3: break
            hi = q
        r = slice(lo, hi + 1)
        c = np.polyfit(t[r], np.log(env[r] + 1e-12), 1)
        if c[0] >= 0: continue
        tau = float(np.clip(-1 / c[0], 0.002, 0.2)); A0 = float(np.exp(c[1]))
        if tau > 0.06: continue                                                    # a wooden body dies away in tens of ms; a slower 'mode' is background hum
        p = np.polyfit(t[r], ph[r], 1); f2 = p[0] / (2 * np.pi)
        if abs(f2 - f) > 0.08 * f: f2 = f; p = [2 * np.pi * f, float(np.median(ph[r] - 2 * np.pi * f * t[r]))]
        out.append((float(f2), A0, tau, float(p[1] % (2 * np.pi))))
    return out


def events(x, sr=SR, bridge=0.06, min_dur=0.005, max_dur=0.35):
    xl = sosfiltfilt(butter(4, [70, 1500], 'bandpass', fs=sr, output='sos'), x)
    E = band_rms(x, sr); nf = E.shape[1]
    floor = np.percentile(E, 25, axis=1)[:, None] + 1e-9                          # the room, per band
    S = np.sqrt(np.maximum(E ** 2 - (1.7 * floor) ** 2, 0))                     # the room subtracted
    br = to_db(np.sqrt((S[BODY] ** 2).sum(0)))                                  # 1.5-8 kHz, the clap's body
    rb = to_db(np.sqrt((E[BODY] ** 2).sum(0)))
    lw = to_db(np.sqrt((S[LOW] ** 2).sum(0))); lbase = np.percentile(to_db(np.sqrt((E[LOW] ** 2).sum(0))), 25)
    base = np.percentile(rb, 25)
    act = (rb > base + 14) & (br > base + 8)
    ev, i = [], 0
    gap = int(bridge * sr / HOP)
    while i < nf:
        if not act[i]: i += 1; continue
        j = i; last = i
        while j < nf and j - last <= gap:
            if act[j]: last = j
            j += 1
        # the hollow thump rings on after the click's high frequencies have died: follow it while it stays well over its floor (up to 120 ms)
        e = last + 1
        while e < nf and e - last < int(0.12 * sr / HOP) and lw[e] > lbase + 9 and not act[e]: e += 1
        ev.append((i, e)); i = e
    out = []
    for a, b in ev:
        d = (b - a) * HOP / sr
        if d < min_dur or d > max_dur: continue
        a0, b0 = max(0, a - int(PAD * sr / HOP)), min(nf, b + int(PAD * sr / HOP))
        Sd = to_db(S[:, a0:b0]); pk = Sd.max()
        snr = float(rb[a:b].max() - base)
        out.append({'t': a * HOP / sr, 'dur': d, 'pad': (a - a0) * HOP / sr, 'padf': a - a0, 'a0': a0, 'E': Sd.astype(np.float32), 'snr': snr, 'peak_db': float(pk), 'xl_end': None})
    for i, e in enumerate(out):
        on = int(e['t'] * sr); nxt = int(out[i + 1]['t'] * sr) - int(0.004 * sr) if i + 1 < len(out) else len(xl)
        e['modes'] = extract_modes(xl, on, nxt, sr)
        # how like the real low band the modes are, waveform against waveform (the phases are kept, so this is a true correlation) over the 4-60 ms after the click
        a = on + int(0.004 * sr); b = min(nxt, on + int(0.06 * sr))
        if e['modes'] and b - a > int(0.02 * sr):
            tt = (np.arange(a, b) - on) / sr; y = sum(A * np.exp(-tt / tau) * np.cos(2 * np.pi * f * tt + ph) for f, A, tau, ph in e['modes'])
            e['low_r'] = float(np.corrcoef(xl[a:b], y)[0, 1])
        else: e['low_r'] = 0.0
    return out


def look(Edb_q, Edb_re):
    """r between the quantised target and the band envelope of the rebuilt sound, over the cells that sound (0..1)."""
    m = Edb_q > -150
    if m.sum() < 20: return 0.0
    a = Edb_q[m]; b = Edb_re[m]
    return float(np.corrcoef(a, b)[0, 1])


def trains(evs, gap=0.5):
    n = 0
    for i, e in enumerate(evs):
        if i and e['t'] - (evs[i - 1]['t'] + evs[i - 1]['dur']) > gap: n += 1
        e['train'] = n
    return evs


def main(rec, out):
    sr, x = wavfile.read(rec); x = x.astype(np.float64) / 32768
    if x.ndim > 1: x = x.mean(1)
    assert sr == SR, sr
    evs = trains(events(x, sr))
    for e in evs:
        q = quant(e['E'], e['peak_db']); Dq = dequant(q)
        y = synth(Dq, 1, sr); R = band_rms(y, sr); nf = min(R.shape[1], Dq.shape[1])
        e['look'] = look(Dq[HI0:, :nf], to_db(R[HI0:, :nf]))             # the click (the noise bands); the thump is judged by low_r
    os.makedirs(out, exist_ok=True); pickle.dump(evs, open(os.path.join(out, 'events.pkl'), 'wb'))
    lk = [e['look'] for e in evs]
    print('%s: %d claps in %d trains, durations median %.0f ms, snr median %.0f dB, look median %.2f, thump waveform r median %.2f' % (os.path.basename(rec), len(evs), (evs[-1]['train'] + 1) if evs else 0, 1000 * np.median([e['dur'] for e in evs]) if evs else 0, np.median([e['snr'] for e in evs]) if evs else 0, np.median(lk) if lk else 0, np.median([e['low_r'] for e in evs]) if evs else 0))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
