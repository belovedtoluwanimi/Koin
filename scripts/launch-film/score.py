"""Original score for the KOIN launch film (wordless, synthesised, royalty-free).

Writes a 44.1 kHz stereo WAV whose sections line up with film.html's timeline:
  0–7.5 s   night: a soft pad (D major, then B minor as the visitor walks out)
  7.5–11 s  one body: the pad lifts (G → A) with a rising arpeggio
  11–37 s   carousel: a warm pulse, one chord per card, a whoosh on each sweep
  37–40.5 s no one alone: pad breathes, a gentle riser
  40.5 s    the logo: a full D major chord blooms and rings out
Usage: python3 scripts/launch-film/score.py out.wav
"""
import sys
import wave

import numpy as np

SR = 44100
DUR = 45.5
N = int(SR * DUR)
t = np.arange(N) / SR
rng = np.random.default_rng(7)
L = np.zeros(N)
R = np.zeros(N)


def hz(note: str) -> float:
    names = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}
    n, o = note[:-1], int(note[-1])
    return 440.0 * 2 ** ((names[n] + 12 * (o + 1) - 69) / 12)


def env(start, length, attack, release):
    e = np.zeros(N)
    a, b = int(start * SR), min(N, int((start + length) * SR))
    if b <= a:
        return e
    x = (np.arange(a, b) - a) / SR
    e[a:b] = np.minimum(1, x / max(attack, 1e-3)) * np.clip((length - x) / max(release, 1e-3), 0, 1)
    return e


def add(sig, pan=0.0, gain=1.0):
    global L, R
    L += sig * gain * np.sqrt((1 - pan) / 2)
    R += sig * gain * np.sqrt((1 + pan) / 2)


def pad(notes, start, length, gain=0.06, attack=1.2, release=1.4):
    e = env(start, length, attack, release)
    for i, n in enumerate(notes):
        f = hz(n)
        for det, pan in ((-0.004, -0.6), (0.004, 0.6)):
            ff = f * (1 + det)
            # soft, warm tone: fundamental + gentle 2nd and 3rd partials
            s = np.sin(2 * np.pi * ff * t) + 0.35 * np.sin(4 * np.pi * ff * t + 0.3) + 0.12 * np.sin(6 * np.pi * ff * t + 0.7)
            add(s * e, pan=pan * (0.4 + 0.15 * i), gain=gain)


def pluck(note, start, gain=0.09, decay=0.45, pan=0.0):
    f = hz(note)
    a = int(start * SR)
    if a >= N:
        return
    b = min(N, a + int(SR * 1.6))
    x = (np.arange(a, b) - a) / SR
    s = (np.sin(2 * np.pi * f * x) + 0.4 * np.sin(4 * np.pi * f * x) + 0.15 * np.sin(6 * np.pi * f * x)) * np.exp(-x / decay) * np.minimum(1, x / 0.004)
    sig = np.zeros(N)
    sig[a:b] = s
    add(sig, pan=pan, gain=gain)


def kick(start, gain=0.35):
    a = int(start * SR)
    b = min(N, a + int(SR * 0.4))
    x = (np.arange(a, b) - a) / SR
    f = 45 + 75 * np.exp(-x / 0.04)
    phase = 2 * np.pi * np.cumsum(f) / SR
    sig = np.zeros(N)
    sig[a:b] = np.sin(phase) * np.exp(-x / 0.16)
    add(sig, gain=gain)


def whoosh(start, length=0.55, gain=0.05):
    a = int(start * SR)
    b = min(N, a + int(SR * length))
    noise = rng.standard_normal(b - a)
    # one-pole low-pass with a rising then falling cutoff
    out = np.zeros_like(noise)
    y = 0.0
    for i in range(len(noise)):
        p = i / len(noise)
        k = 0.02 + 0.25 * np.sin(np.pi * p)
        y += k * (noise[i] - y)
        out[i] = y
    e = np.sin(np.pi * np.linspace(0, 1, len(out))) ** 2
    sig = np.zeros(N)
    sig[a:b] = out * e
    add(sig, pan=0.5, gain=gain)
    add(np.roll(sig, int(0.012 * SR)), pan=-0.5, gain=gain * 0.8)


# ── 0–7.5 s: night ─────────────────────────────────────────────
pad(["D3", "A3", "F#4", "E5"], 0.0, 4.4, gain=0.05, attack=2.0)
pad(["B2", "F#3", "D4", "A4"], 4.0, 3.9, gain=0.045)
for i, n in enumerate(["A4", "F#4", "D5", "E5"]):
    pluck(n, 1.2 + i * 0.75, gain=0.035, decay=0.9, pan=-0.3 + 0.2 * i)

# ── 7.5–11 s: one body ────────────────────────────────────────
pad(["G2", "D3", "B3", "F#4"], 7.5, 2.0, gain=0.055, attack=0.6)
pad(["A2", "E3", "C#4", "E4"], 9.3, 2.0, gain=0.06, attack=0.4)
for i, n in enumerate(["D4", "F#4", "A4", "B4", "C#5", "D5", "E5", "F#5", "A5"]):
    pluck(n, 7.9 + i * 0.34, gain=0.045 + 0.003 * i, decay=0.5, pan=-0.5 + i * 0.12)

# ── 11–37 s: the carousel ─────────────────────────────────────
slot = 26 / 8
beat = slot / 8
chords = [
    ("D3", ["D3", "A3", "F#4", "A4"], ["D5", "A4", "F#5", "A4"]),
    ("A2", ["A2", "E3", "C#4", "E4"], ["C#5", "A4", "E5", "A4"]),
    ("B2", ["B2", "F#3", "D4", "F#4"], ["D5", "B4", "F#5", "B4"]),
    ("G2", ["G2", "D3", "B3", "D4"], ["B4", "G4", "D5", "G4"]),
    ("D3", ["D3", "A3", "F#4", "A4"], ["F#5", "D5", "A5", "D5"]),
    ("A2", ["A2", "E3", "C#4", "E4"], ["E5", "C#5", "A5", "C#5"]),
    ("G2", ["G2", "D3", "B3", "D4"], ["D5", "B4", "G5", "B4"]),
    ("A2", ["A2", "E3", "C#4", "G4"], ["E5", "C#5", "A5", "G5"]),
]
for c, (bass, padn, arp) in enumerate(chords):
    s0 = 11 + c * slot
    pad(padn, s0, slot + 0.3, gain=0.04, attack=0.25, release=0.5)
    whoosh(s0 - 0.25)
    for b in range(8):
        pluck(arp[b % 4], s0 + b * beat, gain=0.05 if b % 2 == 0 else 0.035, decay=0.32, pan=-0.35 if b % 2 else 0.35)
    for b in (0, 4):
        kick(s0 + b * beat, gain=0.22 if c > 0 else 0.16)
    pluck(bass[:-1] + str(int(bass[-1])), s0, gain=0.08, decay=1.2)

# ── 37–40.5 s: no one alone ───────────────────────────────────
pad(["B2", "F#3", "D4", "E4", "A4"], 37.0, 3.7, gain=0.055, attack=0.8)
riser = env(38.6, 1.9, 1.7, 0.1) * np.sin(2 * np.pi * (300 + 900 * np.clip((t - 38.6) / 1.9, 0, 1)) * t) * 0.012
add(riser)
for i, n in enumerate(["F#4", "A4", "D5"]):
    pluck(n, 37.4 + i * 0.9, gain=0.04, decay=1.0, pan=0.3 - 0.3 * i)

# ── 40.5 s: the logo ──────────────────────────────────────────
pad(["D2", "D3", "A3", "D4", "F#4", "A4", "E5"], 40.5, 5.0, gain=0.05, attack=0.08, release=3.8)
kick(40.5, gain=0.4)
for i, n in enumerate(["D5", "F#5", "A5", "D6"]):
    pluck(n, 40.5 + i * 0.12, gain=0.05, decay=1.6, pan=-0.3 + 0.2 * i)

# ── a little room: two short echoes for warmth ────────────────
for d, g in ((0.11, 0.22), (0.23, 0.12)):
    k = int(d * SR)
    L[k:] += R[:-k] * g
    R[k:] += L[:-k] * g

# fade in/out and normalise
fade = np.minimum(1, t / 0.3) * np.clip((DUR - t) / 1.2, 0, 1)
L *= fade
R *= fade
peak = max(np.abs(L).max(), np.abs(R).max())
L, R = L / peak * 0.85, R / peak * 0.85
pcm = (np.stack([L, R], axis=1) * 32767).astype("<i2")
with wave.open(sys.argv[1] if len(sys.argv) > 1 else "score.wav", "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print("score written", DUR, "s")
