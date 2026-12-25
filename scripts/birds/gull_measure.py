#!/usr/bin/env python3
"""Measure every isolated call in a recording (the pitch curve, steps, level knots, second-voice share) and save the numbers as JSON,
for sorting calls into kinds.   usage: python3 -I scripts/birds/gull_measure.py REC.wav OUTDIR
Writes OUTDIR/measurements.json (one record per call) and, per call, OUTDIR/call_NN/{real,synth}.wav and compare.png."""
import json, os, sys
import numpy as np
from scipy.io import wavfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gull_resynth as G, gull_batch as B

if __name__ == '__main__':
    rec, out = sys.argv[1:3]
    sr, x = wavfile.read(rec)
    x = x.astype(float) / 32768 if x.dtype == np.int16 else x.astype(float)
    res = []
    for n, (a, b) in enumerate(B.find_calls(x, sr)):
        try:
            _, P = G.main(rec, a - 0.1, b + 0.15, a, b, os.path.join(out, 'call_%02d' % n), return_params=True)
            P.update(idx=n, start=a)
            res.append(P)
        except Exception as ex:
            print('call %02d FAILED %r' % (n, ex))
    os.makedirs(out, exist_ok=True)
    json.dump(res, open(os.path.join(out, 'measurements.json'), 'w'))
    print('%d calls measured' % len(res))
