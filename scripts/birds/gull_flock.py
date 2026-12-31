#!/usr/bin/env python3
"""Flocks and solo birds from the note library: individual birds with a voice each, a colony-wide arousal that rises and falls, calls that set off
neighbours, and the environment (distance, stereo position, Doppler, a diffuse tail for the far ones) put on afterwards.
usage: python3 -I scripts/birds/gull_flock.py LIB.pkl OUTDIR [seed]
Writes OUTDIR/*.wav (stereo, 44.1 kHz) and events.json (who called what when). The library is a scratch pickle (see gull_library.py).

Model, in plain words:
  * a bird has a position (moving, for a flock on the wing), a role (adult or chick) and one recording of each call kind as its voice;
  * a colony arousal A(t) drifts slowly and has bursts (a disturbance spreading); a bird's call rate = its own base rate x (0.25 + 1.5 A) x its
    excitement; every call raises the excitement of birds near it for a few seconds (so one call sets off a chain);
  * a call is a short bout of notes from gull_generate.plan; it is rendered dry, then placed: level falls as 1/(1 + d/6), a low-pass closes with distance
    (air absorption), a Doppler change for a moving bird, equal-power stereo pan with up to 0.6 ms between the ears;
  * birds far away (over 60 m) get only distance (level and a closing high-cut): no reverb (a noise-tail version rang like a spring reverb and was removed);
  * a continuous background (the quietest stretches of a real colony recording) sits under everything.
Not modelled: wing sounds (no clean recordings; synthetic ones were rejected earlier), echoes off buildings, wind."""
import json, os, pickle, sys, zlib
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt, fftconvolve
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gull_generate as GEN, gull_resynth as G, gull_render as R

SR = 44100
POOL = {  # voices by call kind: recordings with enough good notes
    'yow': ['alarm_OWN1', 'alarm_OWN4', 'alarm_OWN3'],        # the owner's recordings, notes of groups A, B, C, D (cluster 3, 0, 1, 2)
    'kek': ['kek_OWN1'],                                     # the runs of short bursts (gull_kek.py)
    'long': ['long_XC330973', 'long_XC412743', 'long_XC412742', 'long_XC1173241', 'long_XC327084', 'long_XC412745'],
    'mew': ['mew_XC112581', 'mew_XC112582', 'mew_XC1150087', 'mew_XC1005243'],
    'alarm': ['alarm_OWN1', 'alarm_OWN2', 'alarm_OWN3', 'alarm_OWN4', 'alarm_XC804195', 'alarm_XC804205', 'alarm_XC1002938'],
    'beg': ['beg_XC436943', 'beg_XC845875', 'beg_XC951767'],
    'flight': ['flight_XC289797', 'flight_XC636548'],
}
WANT = {'yow': lambda n: n.get('cluster') in (0, 1, 2, 3), 'kek': lambda n: True}      # every smooth call is a yow; the kek is the bursts
BOUT = {'yow': (1, 4), 'kek': (2, 8), 'long': None, 'mew': (1, 4), 'alarm': (2, 7), 'beg': (2, 5), 'flight': (2, 6)}


def norms(lib, rng):
    """A gain per recording so that every voice plays at a similar loudness (the recordings were made at different gains)."""
    out = {}
    for rid in {r for v in POOL.values() for r in v}:
        good = [n for n in lib['notes'] if n['rid'] == rid and n['good']]
        if not good:
            continue
        pk = []
        for n in [good[i] for i in rng.choice(len(good), min(14, len(good)), replace=False)]:
            pk.append(np.percentile(np.abs(G.synth_recipe(n['recipe'])), 99.5))
        out[rid] = 0.22 / (np.median(pk) + 1e-9)
    return out


def highpass(y, fc):
    """A gull's lowest line is its fundamental (750 Hz and up), so below about 450 Hz in a call there is only wind and handling noise from the microphone."""
    return sosfilt(butter(4 if fc < 400 else 2, fc, 'hp', fs=SR, output='sos'), y)


def lowpass(y, fc):
    fc = min(fc, SR * 0.45)
    return sosfilt(butter(2, fc, 'lp', fs=SR, output='sos'), y)


def place(buf, y, t0, x, yv, vx, vy, gain, rng, near_only=False):
    """Add event y (mono, starts at t0 s) into the stereo buffer for a bird at (x, yv) metres moving at (vx, vy): the listener is at the origin facing +y."""
    d = float(np.hypot(x, yv)) + 1.0
    vr = (x * vx + yv * vy) / d                                  # radial speed, positive = going away
    if abs(vr) > 0.5:                                            # Doppler: resample by c/(c+vr)
        r = 343.0 / (343.0 + vr)
        y = np.interp(np.arange(0, len(y) - 1, r), np.arange(len(y)), y)
    y = lowpass(highpass(y, 450.0), 14000.0 / (1.0 + d / 40.0)) * gain / (1.0 + d / 6.0)
    p = x / d                                                    # pan position, -1 left .. +1 right
    gl, gr = np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)
    sh = int(abs(p) * 0.0006 * SR)                               # interaural delay: the far ear hears it later
    k = int(t0 * SR)
    for ch, g, late in ((0, gl, p > 0), (1, gr, p < 0)):
        kk = k + (sh if late else 0)
        if 0 <= kk and kk + len(y) <= buf.shape[1]:
            buf[ch, kk:kk + len(y)] += y * g


MIX = {  # relative weights of the call kinds, by situation (before excitement is applied)
    'flying': {'yow': 0.25, 'beg': 0.22, 'flight': 0.18, 'kek': 0.12, 'mew': 0.18, 'alarm': 0.05},
    'nesting': {'yow': 0.20, 'beg': 0.12, 'kek': 0.10, 'mew': 0.30, 'long': 0.14, 'alarm': 0.14},
    'beach': {'yow': 0.28, 'beg': 0.30, 'kek': 0.10, 'mew': 0.20, 'long': 0.05, 'flight': 0.05, 'alarm': 0.02},
    'juvenile': {'beg': 0.62, 'yow': 0.20, 'mew': 0.18},
}


def simulate(lib, mode, dur, seed, n_near, n_mid, n_far, centre=None, speed=0.0, arousal_bursts=3):
    rng = np.random.default_rng(seed)
    nm = norms(lib, rng)
    birds = []
    def bird(r_lo, r_hi, role='adult', moving=False):
        ang = rng.uniform(-np.pi * 0.8, np.pi * 0.8)              # in front and to the sides
        r = rng.uniform(r_lo, r_hi)
        x, y = r * np.sin(ang), r * np.cos(ang)
        v = (0.0, 0.0)
        if moving:                                                # a flock on the wing: near and mid birds around its centre, far ones a second group behind
            if r_lo >= 60:
                x, y = centre[0] + rng.uniform(-120, 120), centre[1] + rng.uniform(90, 260)
            else:
                sx = 12 if r_hi <= 28 else 30
                x, y = centre[0] + rng.normal(0, sx), centre[1] + rng.normal(0, sx / 2.5)
            v = (speed * rng.uniform(0.9, 1.1), rng.normal(0, 0.8))
        voices = {k: POOL[k][rng.integers(len(POOL[k]))] for k in POOL}
        return {'x': x, 'y': y, 'vx': v[0], 'vy': v[1], 'role': role, 'voices': voices, 'base': rng.uniform(0.04, 0.12) * (3.0 if r_lo > 60 else 1.0),
                'busy': 0.0, 'exc': 0.0, 'lvl': 10 ** (rng.normal(0, 2.5) / 20), 'far': r_lo >= 60}
    for _ in range(n_near):
        birds.append(bird(6, 28, moving=(mode == 'flying')))
    for _ in range(n_mid):
        birds.append(bird(28, 70, moving=(mode == 'flying')))
    for _ in range(n_far):
        birds.append(bird(90, 420, moving=(mode == 'flying')))
    near_birds = [b for b in birds if not b['far']]
    if mode == 'nesting':                                         # a few chicks near the nests
        for b in rng.choice(near_birds, min(5, len(near_birds)), replace=False):
            b['role'] = 'chick'
    if mode in ('beach', 'flying'):                               # juveniles still begging from adults: about a third of the birds you can hear
        for b in rng.choice(near_birds, int(len(near_birds) * (0.35 if mode == 'beach' else 0.25)), replace=False):
            b['role'] = 'juvenile'
    # arousal: a slow wander plus bursts that decay over 6 s (a disturbance)
    dt = 0.1
    ts = np.arange(0, dur, dt)
    A = 0.25 + 0.12 * np.convolve(rng.standard_normal(len(ts)), np.ones(40) / 40, 'same') * 3
    for tb in rng.uniform(dur * 0.15, dur * 0.85, arousal_bursts):
        A += 0.7 * np.exp(-np.clip(ts - tb, 0, None) / 6.0) * (ts >= tb)
    A = np.clip(A, 0.05, 1.0)
    events = []
    for i, t in enumerate(ts):
        for b in birds:
            b['exc'] *= np.exp(-dt / 2.5)
        for bi, b in enumerate(birds):
            if t < b['busy']:
                continue
            ex = 0.6 + 1.2 * A[i]                                  # excitement: more yow, begging, alarm and long calls
            if b['role'] == 'chick':
                kind, rate = 'beg', 0.25 + 0.6 * A[i]
            else:
                rate = b['base'] * (0.25 + 1.5 * A[i]) * (1.0 + b['exc']) * (1.6 if b['role'] == 'juvenile' else 1.0)
                wts = dict(MIX['juvenile' if b['role'] == 'juvenile' else mode])
                for k in ('yow', 'beg', 'alarm', 'long'):
                    if k in wts:
                        wts[k] *= ex
                ks = list(wts)
                pr = np.array([wts[k] for k in ks]); kind = ks[rng.choice(len(ks), p=pr / pr.sum())]
            if rng.random() > 1 - np.exp(-rate * dt):
                continue
            rid = b['voices'][kind]
            ps = GEN.plan(lib, rid, rng, bout=BOUT[kind], want=WANT.get(kind))
            kind_, onsets, notes = ps
            sr, y = GEN.render(lib, rid, onsets, notes, rng, tail=0.3, lead=0.05, bed=False)
            y = y * nm.get(rid, 1.0)
            events.append({'t': float(t), 'bird': bi, 'kind': kind, 'rid': rid, 'dur': len(y) / SR, 'y': y})
            b['busy'] = t + len(y) / SR + rng.uniform(0.15, 0.6)
            for j, o in enumerate(birds):                         # a call raises the excitement of the birds near it
                if j == bi:
                    continue
                d = np.hypot(o['x'] - (b['x'] + b['vx'] * t), o['y'] - (b['y'] + b['vy'] * t)) if mode == 'flying' else np.hypot(o['x'] - b['x'], o['y'] - b['y'])
                o['exc'] += (3.0 if kind == 'long' else 1.0) * 0.9 / (1.0 + d / 12.0) * (0.5 if o['far'] else 1.0)
    return birds, events, A, ts, rng


def mix(lib, birds, events, dur, rng, bed_rid, reverb=False):
    n = int((dur + 12) * SR)
    near = np.zeros((2, n)); far = np.zeros((2, n))
    for e in events:
        b = birds[e['bird']]
        t = e['t']
        x, y = b['x'] + b['vx'] * (t + e['dur'] / 2), b['y'] + b['vy'] * (t + e['dur'] / 2)
        place(far if b['far'] else near, e['y'], t, x, y, b['vx'], b['vy'], b['lvl'], rng)
    if reverb:                                                    # off by default: a noise tail on many calls rings like a spring reverb
        k = int(1.2 * SR)
        ir = rng.standard_normal(k) * np.exp(-np.arange(k) / (0.35 * SR))
        ir[0] = 1.0
        far = np.stack([fftconvolve(far[c], ir * 0.5)[:n] for c in range(2)]) * 1.6
    out = near + far
    b = lib['recordings'][bed_rid]
    bed = np.stack([R.bed_noise(b['bed_f'], b['bed_p'], b['bed_rms'], SR, n, seed=int(rng.integers(1, 10 ** 6))) for _ in range(2)])
    out += np.stack([highpass(bed[c], 300.0) for c in range(2)]) * 0.8        # the background keeps its hiss and murmur but not the microphone's wind rumble
    out = out[:, :int((dur + 4) * SR)]
    pk = np.abs(out).max()
    return out * (0.9 / pk)


def solo(lib, rid, seed, bout, dist=8.0, moving=None, want=None, smooth=True):
    """One bird. moving = (x0, y0, vx): a fly-past, each note placed where the bird is at that moment (slowed 3x so it takes a few seconds)."""
    rng = np.random.default_rng(seed)
    kind, onsets, notes = GEN.plan(lib, rid, rng, bout=bout, want=want, smooth=smooth)
    n = int((onsets[-1] * (3 if moving else 1) + 5) * SR)
    buf = np.zeros((2, n))
    if moving:
        for on, nt in zip(onsets, notes):
            sr, y = GEN.render(lib, rid, [0.0], [nt], rng, tail=0.2, lead=0.05, bed=False, smooth=smooth)
            t = 0.6 + on * 3.0
            place(buf, y, t, moving[0] + moving[2] * t, moving[1], moving[2], 0.0, 1.0, rng)
    else:
        sr, y = GEN.render(lib, rid, onsets, notes, rng, tail=0.5, lead=0.4, bed=False, smooth=smooth)
        place(buf, y, 0.6, 0.3 * dist, dist, 0.0, 0.0, 1.0, rng)
    b = lib['recordings'][rid]
    for c in range(2):
        buf[c] += highpass(R.bed_noise(b['bed_f'], b['bed_p'], b['bed_rms'], SR, n, seed=seed + c), 300.0) * 0.8
    return buf * (0.8 / np.abs(buf).max()), kind, len(notes)


def write(path, a):
    wavfile.write(path, SR, (np.clip(a.T, -1, 1) * 32767).astype(np.int16))


if __name__ == '__main__':
    libp, out = sys.argv[1:3]
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else 1
    os.makedirs(out, exist_ok=True)
    lib = pickle.load(open(libp, 'rb'))
    ngood = {}
    for n in lib['notes']:
        if n['good']:
            ngood[n['rid']] = ngood.get(n['rid'], 0) + 1
    for k in POOL:                                                # a voice needs at least 8 good notes (wind-heavy recordings lose most of theirs)
        POOL[k] = [r for r in POOL[k] if ngood.get(r, 0) >= 8]
        print('voices for %-7s %s' % (k, [(r, ngood[r]) for r in POOL[k]]))
    info = {}
    jobs = [('beach_flock_1', 'beach', 60, dict(n_near=12, n_mid=20, n_far=40, arousal_bursts=4)),
            ('beach_flock_2', 'beach', 45, dict(n_near=8, n_mid=14, n_far=30, arousal_bursts=2)),
            ('flock_flying_1', 'flying', 42, dict(n_near=10, n_mid=8, n_far=10, centre=(-150.0, 30.0), speed=7.5)),
            ('flock_flying_2', 'flying', 30, dict(n_near=6, n_mid=6, n_far=6, centre=(160.0, 55.0), speed=-9.0)),
            ('flock_nesting_1', 'nesting', 60, dict(n_near=8, n_mid=18, n_far=60))]
    for name, mode, dur, kw in jobs:
        birds, events, A, ts, rng = simulate(lib, mode, dur, seed + zlib.crc32(name.encode()) % 1000, **kw)
        bed = 'mew_XC1150087'                                     # the cleanest background (flight_XC289797's was 70% wind rumble)
        y = mix(lib, birds, events, dur, rng, bed)
        write(os.path.join(out, name + '.wav'), y)
        cnt = {}
        for e in events:
            cnt[e['kind']] = cnt.get(e['kind'], 0) + 1
        info[name] = {'mode': mode, 'seconds': dur, 'birds': len(birds), 'events': len(events), 'by_kind': cnt}
        print(name, info[name], flush=True)
    solos = [('solo_long_call_A', 'long_XC412743', 11, None, None), ('solo_long_call_B', 'long_XC330973', 12, None, None),
             ('solo_yow', 'alarm_OWN4', 13, (3, 5), None), ('solo_single_call', 'alarm_OWN4', 17, (1, 1), None),
             ('solo_kek_run', 'alarm_OWN3', 14, (6, 10), None), ('solo_mew', 'mew_XC112582', 15, (6, 10), None),
             ('solo_begging', 'beg_XC845875', 16, (4, 7), None), ('solo_flyby_calls', 'flight_XC289797', 18, (5, 9), (-90.0, 16.0, 9.0))]
    for name, rid, sd, bout, mv in solos:
        buf, kind, nn = solo(lib, rid, sd, bout, moving=mv, want=WANT.get('kek') if name == 'solo_kek_run' else (WANT.get('yow') if name in ('solo_yow', 'solo_single_call') else None))
        write(os.path.join(out, name + '.wav'), buf)
        info[name] = {'voice': rid, 'notes': nn}
        print(name, info[name], flush=True)
    for tag, sm in (('before', False), ('after', True)):          # the same rapid-fire runs made the old way and the new way
        for nm, rid, sd, bout, want in (('rapid_kek', 'alarm_OWN3', 31, (8, 12), WANT['kek']), ('rapid_flight', 'flight_XC289797', 32, (8, 12), None), ('rapid_mew', 'mew_XC112582', 33, (8, 12), None)):
            buf, kind, nn = solo(lib, rid, sd, bout, want=want, smooth=sm)
            write(os.path.join(out, '%s_%s.wav' % (nm, tag)), buf)
            info['%s_%s' % (nm, tag)] = {'voice': rid, 'notes': nn}
            print(nm, tag, info['%s_%s' % (nm, tag)], flush=True)
    json.dump(info, open(os.path.join(out, 'info.json'), 'w'), indent=1)
