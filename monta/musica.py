# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright 2026 Lorenzo Benfenati
"""Genera una musica di sottofondo originale (niente licenze da gestire): accordi lenti
con un suono di piano elettrico morbido, un tappeto e un arpeggio leggero.

uso: musica.py USCITA.wav [DURATA_S] [BPM]
"""
import sys
import wave

import numpy as np

SR = 44100
uscita = sys.argv[1]
durata = float(sys.argv[2]) if len(sys.argv) > 2 else 240
bpm = float(sys.argv[3]) if len(sys.argv) > 3 else 76
battito = 60 / bpm
rng = np.random.default_rng(7)


def nota(n):  # numero MIDI → Hz
    return 440 * 2 ** ((n - 69) / 12)


# progressione in Do maggiore, 2 battute per accordo (4/4): Do – Lam – Fa – Sol, poi Do – Mim – Fa – Sol
ACCORDI = [
    [48, 55, 60, 64, 67], [45, 52, 57, 60, 64], [41, 53, 57, 60, 65], [43, 50, 55, 59, 62],
    [48, 55, 60, 64, 67], [40, 52, 55, 59, 64], [41, 53, 57, 60, 65], [43, 50, 55, 59, 62],
]
battute_per_accordo = 2
dur_accordo = battito * 4 * battute_per_accordo

n = int(durata * SR)
mix = np.zeros(n)
t_all = np.arange(n) / SR


def piano(freq, lunghezza, vel):
    """piano elettrico: seno con poche armoniche, attacco morbido e decadimento lento"""
    k = int(lunghezza * SR)
    t = np.arange(k) / SR
    onda = np.sin(2 * np.pi * freq * t) + 0.25 * np.sin(2 * np.pi * 2 * freq * t) * np.exp(-t * 3) \
        + 0.08 * np.sin(2 * np.pi * 3 * freq * t) * np.exp(-t * 5)
    inviluppo = np.minimum(t / 0.015, 1) * np.exp(-t * 1.1)
    return vel * onda * inviluppo


def aggiungi(segnale, inizio):
    i = int(inizio * SR)
    if i >= n:
        return
    fine = min(n, i + len(segnale))
    mix[i:fine] += segnale[: fine - i]


t = 0.0
k = 0
while t < durata:
    acc = ACCORDI[k % len(ACCORDI)]
    # tappeto: le note dell'accordo tenute, molto piano, con un leggero tremolo
    lung = int(dur_accordo * SR)
    tt = np.arange(lung) / SR
    pad = sum(np.sin(2 * np.pi * nota(m) * tt + rng.uniform(0, 6)) for m in acc[1:])
    pad *= 0.035 * (1 + 0.15 * np.sin(2 * np.pi * 0.25 * tt)) * np.minimum(np.minimum(tt / 1.2, 1), (dur_accordo - tt) / 1.2)
    aggiungi(pad, t)
    # accordo di piano sul primo battito di ogni battuta, basso all'ottava sotto
    for b in range(battute_per_accordo):
        inizio = t + b * 4 * battito
        aggiungi(piano(nota(acc[0] - 12), 4 * battito, 0.22), inizio)
        for m in acc[2:]:
            aggiungi(piano(nota(m), 4 * battito, 0.10), inizio + rng.uniform(0, 0.02))
        # arpeggio leggero sulle crome della seconda metà della battuta
        for j, m in enumerate([acc[2], acc[3], acc[4], acc[3]]):
            aggiungi(piano(nota(m + 12), 1.5 * battito, 0.045), inizio + (2 + j * 0.5) * battito)
    t += dur_accordo
    k += 1

# eco morbida (riverbero povero ma efficace) e passa-basso a media mobile per togliere spigoli
for ritardo, guadagno in [(0.23, 0.25), (0.37, 0.18), (0.51, 0.12)]:
    d = int(ritardo * SR)
    mix[d:] += guadagno * mix[:-d]
kern = np.ones(6) / 6
mix = np.convolve(mix, kern, mode="same")

# dissolvenze e normalizzazione a -3 dBFS
dis = int(3 * SR)
mix[:dis] *= np.linspace(0, 1, dis)
mix[-dis:] *= np.linspace(1, 0, dis)
mix *= 0.7 / np.max(np.abs(mix))

stereo = np.stack([mix, np.roll(mix, int(0.012 * SR))], axis=1)  # leggero allargamento stereo
with wave.open(uscita, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((stereo * 32767).astype(np.int16).tobytes())
print(f"  ✓ musica: {uscita} ({durata:.0f} s, {bpm:.0f} bpm)")
