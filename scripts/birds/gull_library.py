#!/usr/bin/env python3
"""Gather every good note of every analysed recording into one library: each note's recipe (see gull_resynth.synth_recipe) and
measurements, and each recording's background spectrum.   usage: python3 -I scripts/birds/gull_library.py TRAIN_ROOT WAV_DIR OUT.pkl [CLUSTERS.json]
CLUSTERS.json (optional): the owner's alarm calls sorted into kinds, a list of {rec: 'c1'..'c4', idx, cluster}: cluster 3 = kek (short falling), 0/1/2 = yow.
TRAIN_ROOT holds one folder per recording named KIND_ID (long_XC330973, beg_..., mew_..., alarm_..., flight_...) written by gull_train.py;
WAV_DIR holds KIND_ID.wav. The library is a scratch file (pickle), not for the repository (it is derived from licensed recordings)."""
import glob, json, os, pickle, sys
import numpy as np
from scipy.io import wavfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gull_resynth as G, gull_render as R

if __name__ == '__main__':
    root, wavdir, out = sys.argv[1:4]
    cl = {}
    if len(sys.argv) > 4:
        for d in json.load(open(sys.argv[4])):
            cl[('alarm_OWN' + d['rec'][1:], d['idx'])] = d['cluster']
    lib = {'recordings': {}, 'notes': []}
    for d in sorted(glob.glob(os.path.join(root, '*_*'))):
        tj = os.path.join(d, 'trains.json')
        if not os.path.isfile(tj):
            continue
        rid = os.path.basename(d)
        trains = json.load(open(tj))
        sr, x = wavfile.read(os.path.join(wavdir, rid + '.wav'))
        x = x.astype(float) / 32768
        spans = [(p['start'], p['end']) for t in trains for p in t]
        f, p_, rms = R.bed_psd(x, sr, spans)
        lib['recordings'][rid] = {'kind': rid.split('_')[0], 'sr': int(sr), 'bed_f': f, 'bed_p': p_, 'bed_rms': rms}
        tone = [p['tone_rms'] for t in trains for p in t if p['tone_rms'] > 0]
        med = np.median(tone) if tone else 1.0
        kept = 0
        for ti, t in enumerate(trains):
            for p in t:
                rp = os.path.join(d, 'n_%02d_%02d' % (ti, p['idx']), 'recipe.npz')
                if not os.path.isfile(rp):
                    continue
                y = G.synth_recipe(G.load_recipe(rp))                          # wind on the microphone: rumble below 500 Hz, or more noise than tone
                sp = np.abs(np.fft.rfft(y * np.hanning(len(y)))) ** 2
                lf = float(sp[np.fft.rfftfreq(len(y), 1 / sr) < 500].sum() / (sp.sum() + 1e-12))
                nt = p['noise_rms'] / max(p['tone_rms'], 1e-9)
                fr = np.fft.rfftfreq(len(y), 1 / sr)
                ml = float(sp[(fr >= 500) & (fr < 900)].sum() / (sp.sum() + 1e-12))     # a breathy low whoosh, not a call
                wind = lf > 0.10 or nt > 2.0 or ml > 0.35
                good = p['score'] >= 0.7 and 0.04 <= p['dur'] <= 0.7 and 20 * np.log10(max(p['tone_rms'], 1e-9) / med) > -20 and not wind
                lib['notes'].append({'rid': rid, 'kind': rid.split('_')[0], 'train': ti, 'idx': p['idx'], 'ntrain': len(t), 'start': p['start'], 'end': p['end'],
                                     'dur': p['dur'], 'score': p['score'], 'f0med': float(np.median(p['f0_hz'])), 'good': bool(good),
                                     'tone_db': float(20 * np.log10(max(p['tone_rms'], 1e-9) / med)), 'cluster': cl.get((rid, p['idx'])), 'lf': lf, 'ml': ml, 'nt': float(nt), 'wind': bool(wind),
                                     'recipe': G.load_recipe(rp)})
                kept += good
        print('%-22s %3d trains, %3d notes (%d good)' % (rid, len(trains), sum(len(t) for t in trains), kept))
    pickle.dump(lib, open(out, 'wb'))
    print('library: %d notes (%d good) from %d recordings' % (len(lib['notes']), sum(n['good'] for n in lib['notes']), len(lib['recordings'])))
