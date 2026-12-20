# Synthesizes the demo video's soundtrack: an original chiptune loop plus game SFX
# at the event times the video renderer logged. Usage: python3 music.py events.json out.wav
import json, sys, wave
import numpy as np

SR = 44100
ev = json.load(open(sys.argv[1])); out = sys.argv[2]
total = ev['total']; N = int(total * SR) + SR
L = np.zeros(N)

def t_(d): return np.arange(int(d * SR)) / SR
def midi(n): return 440.0 * 2 ** ((n - 69) / 12)
def sq(f, d, duty=0.5): return np.where((f * t_(d)) % 1 < duty, 1.0, -1.0)
def tri(f, d): x = (f * t_(d)) % 1; return 4 * np.abs(x - 0.5) - 1
def env(n, a=0.005, r=0.08):
    e = np.ones(n); A = max(1, int(a * SR)); R = max(1, int(r * SR))
    e[:A] = np.linspace(0, 1, A); e[-R:] *= np.linspace(1, 0, R); return e
def add(x, t, g):
    i = int(t * SR); n = min(len(x), N - i)
    if n > 0: L[i:i + n] += x[:n] * g

BPM = 120; beat = 60 / BPM; step = beat / 2
# A minor - F - C - G, original progression
chords = [(57, 60, 64), (53, 57, 60), (48, 52, 55), (55, 59, 62)]
lead = [76, 72, 74, 76, 79, 76, 74, 72, 72, 69, 72, 74, 76, 74, 72, 69,
        67, 72, 76, 79, 77, 76, 74, 72, 74, 71, 74, 79, 78, 74, 71, 67]
t = 0.0; bar = 0
while t < total:
    ch = chords[bar % 4]
    for s in range(8):
        tt = t + s * step
        if tt >= total: break
        # bass
        bn = ch[0] - 12 if s % 2 == 0 else ch[0]
        x = tri(midi(bn), step * 0.9); add(x * env(len(x)), tt, 0.16)
        # arpeggio
        an = ch[s % 3] + 12
        x = sq(midi(an), step * 0.5, 0.25); add(x * env(len(x), r=0.05), tt, 0.035)
        # lead melody (after the intro bars)
        if bar >= 2 and bar % 8 < 6:
            ln = lead[(bar % 4) * 8 + s]
            if s % 2 == 0 or bar % 2:
                x = sq(midi(ln), step * 0.8, 0.5); add(x * env(len(x), r=0.1), tt, 0.03)
        # drums: kick on beats, hat on offbeats
        if s % 2 == 0:
            d = t_(0.12); x = np.sin(2 * np.pi * (60 + 120 * np.exp(-d * 30)) * d) * np.exp(-d * 25); add(x, tt, 0.35)
        else:
            x = np.random.default_rng(bar * 8 + s).uniform(-1, 1, int(0.03 * SR)) * np.exp(-np.arange(int(0.03 * SR)) / SR * 120); add(x, tt, 0.05)
    t += 8 * step; bar += 1

def blip(f, d, f2=None, kind='sq', g=0.1):
    n = int(d * SR); tt = np.arange(n) / SR
    fr = f if f2 is None else f * (f2 / f) ** (tt / d)
    ph = 2 * np.pi * np.cumsum(fr) / SR
    x = np.sign(np.sin(ph)) if kind == 'sq' else np.sin(ph)
    return x * np.exp(-tt / (d / 3)) * g
for e in ev['events']:
    k, at = e['e'], e['t']
    if k == 'coin': add(blip(1320, 0.07, g=0.05), at, 1)
    elif k == 'shield': add(blip(440, 0.35, 1320, 'sin', 0.2), at, 1)
    elif k == 'pass': add(blip(660, 0.08, kind='sin', g=0.12), at, 1)
    elif k == 'memo': add(blip(880, 0.1, g=0.08), at, 1); add(blip(1760, 0.12, g=0.08), at + 0.07, 1)
    elif k == 'hit': add(blip(160, 0.3, 80, g=0.15), at, 1)
    elif k == 'confirmed':
        for i, f in enumerate([523, 659, 784, 1046]): add(blip(f, 0.2, g=0.09), at + i * 0.11, 1)

# fade in/out
fi = int(1.5 * SR); L[:fi] *= np.linspace(0, 1, fi)
fo = int(3 * SR); end = int(total * SR); L[end - fo:end] *= np.linspace(1, 0, fo); L[end:] = 0
L = L[:end]
L = np.tanh(L * 1.2) * 0.8
pcm = (L * 32767).astype(np.int16)
with wave.open(out, 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
print('wrote', out, total, 's')
