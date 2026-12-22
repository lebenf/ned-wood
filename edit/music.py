# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright 2026 Lorenzo Benfenati
"""Generates original background music (no licences to deal with): slow chords on a soft
electric piano, a pad and a light arpeggio.

usage: music.py OUTPUT.wav [DURATION_S] [BPM]
"""
import sys
import wave

import numpy as np

SR = 44100
output = sys.argv[1]
duration = float(sys.argv[2]) if len(sys.argv) > 2 else 240
bpm = float(sys.argv[3]) if len(sys.argv) > 3 else 76
beat = 60 / bpm
rng = np.random.default_rng(7)


def note(n):  # MIDI number → Hz
    return 440 * 2 ** ((n - 69) / 12)


# progression in C major, 2 bars per chord (4/4): C – Am – F – G, then C – Em – F – G
CHORDS = [
    [48, 55, 60, 64, 67], [45, 52, 57, 60, 64], [41, 53, 57, 60, 65], [43, 50, 55, 59, 62],
    [48, 55, 60, 64, 67], [40, 52, 55, 59, 64], [41, 53, 57, 60, 65], [43, 50, 55, 59, 62],
]
bars_per_chord = 2
chord_len = beat * 4 * bars_per_chord

n = int(duration * SR)
mix = np.zeros(n)
t_all = np.arange(n) / SR


def piano(freq, length, vel):
    """electric piano: sine with a few harmonics, soft attack and slow decay"""
    k = int(length * SR)
    t = np.arange(k) / SR
    wave_ = np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(2 * np.pi * 2 * freq * t) * np.exp(-t * 3) \
        + 0.08 * np.sin(2 * np.pi * 3 * freq * t) * np.exp(-t * 5)
    envelope = np.minimum(t / 0.015, 1) * np.exp(-t * 1.1)
    return vel * wave_ * envelope


def add(signal, start):
    i = int(start * SR)
    if i >= n:
        return
    end = min(n, i + len(signal))
    mix[i:end] += signal[: end - i]


t = 0.0
k = 0
while t < duration:
    chord = CHORDS[k % len(CHORDS)]
    # pad: the chord notes held, very soft, with a light tremolo
    plen = int(chord_len * SR)
    tt = np.arange(plen) / SR
    pad = sum(np.sin(2 * np.pi * note(m) * tt + rng.uniform(0, 6)) for m in chord[1:])
    pad *= 0.035 * (1 + 0.15 * np.sin(2 * np.pi * 0.25 * tt)) * np.minimum(np.minimum(tt / 1.2, 1), (chord_len - tt) / 1.2)
    add(pad, t)
    # piano chord on the first beat of each bar, bass an octave below
    for b in range(bars_per_chord):
        start = t + b * 4 * beat
        add(piano(note(chord[0] - 12), 4 * beat, 0.22), start)
        for m in chord[2:]:
            add(piano(note(m), 4 * beat, 0.10), start + rng.uniform(0, 0.02))
        # light arpeggio on the eighth notes of the second half of the bar
        for j, m in enumerate([chord[2], chord[3], chord[4], chord[3]]):
            add(piano(note(m + 12), 1.5 * beat, 0.045), start + (2 + j * 0.5) * beat)
    t += chord_len
    k += 1

# soft echo (a poor man's reverb) and a moving-average low-pass to round off the edges
for delay, gain in [(0.23, 0.25), (0.37, 0.18), (0.51, 0.12)]:
    d = int(delay * SR)
    mix[d:] += gain * mix[:-d]
kern = np.ones(6) / 6
mix = np.convolve(mix, kern, mode="same")

# fades and normalisation to -3 dBFS
fade = int(3 * SR)
mix[:fade] *= np.linspace(0, 1, fade)
mix[-fade:] *= np.linspace(1, 0, fade)
mix *= 0.7 / np.max(np.abs(mix))

stereo = np.stack([mix, np.roll(mix, int(0.012 * SR))], axis=1)  # slight stereo widening
with wave.open(output, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((stereo * 32767).astype(np.int16).tobytes())
print(f"  ✓ music: {output} ({duration:.0f} s, {bpm:.0f} bpm)")
