# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright 2026 Lorenzo Benfenati
"""Legge le battute ```voce ID dal copione e le sintetizza con Piper.

uso: genera.py COPIONE MODELLO.onnx CARTELLA_USCITA [TONO_SEMITONI] [LENTEZZA]

TONO_SEMITONI: negativo = voce più bassa (ffmpeg rubberband, stessa velocità, timbro conservato).
LENTEZZA: length_scale di Piper, > 1 parla più lento.
"""
import hashlib
import re
import subprocess
import sys
import wave
from pathlib import Path

try:
    from piper_tts import PiperVoice, SynthesisConfig
except ImportError:  # piper-tts < 1.9
    from piper import PiperVoice, SynthesisConfig

copione, modello, uscita = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
tono = float(sys.argv[4]) if len(sys.argv) > 4 else 0.0
lentezza = float(sys.argv[5]) if len(sys.argv) > 5 else 1.08

battute = re.findall(r"```voce ([\w-]+)\n(.*?)```", copione.read_text(encoding="utf-8"), re.S)
if not battute:
    sys.exit("nessun blocco ```voce nel copione")

# trascrizioni fonetiche delle parole straniere (blocco ```pronuncia del copione)
pronuncia = {}
for blocco in re.findall(r"```pronuncia\n(.*?)```", copione.read_text(encoding="utf-8"), re.S):
    for riga in blocco.splitlines():
        if "=" in riga:
            parola, suono = (x.strip() for x in riga.split("=", 1))
            pronuncia[parola] = suono


def fonetica(testo: str) -> str:
    # parole più lunghe prima (ChatGPT prima di chat…), solo parole intere, maiuscole indifferenti
    for parola in sorted(pronuncia, key=len, reverse=True):
        testo = re.sub(rf"\b{re.escape(parola)}\b", pronuncia[parola], testo, flags=re.I)
    return testo

voce = PiperVoice.load(modello)
config = SynthesisConfig(length_scale=lentezza)

for ident, testo in battute:
    testo = fonetica(" ".join(testo.split()))
    impronta = hashlib.sha256(f"{Path(modello).name}|{tono}|{lentezza}|{testo}".encode()).hexdigest()[:16]
    wav, segno = uscita / f"{ident}.wav", uscita / f"{ident}.sha"
    if wav.exists() and segno.exists() and segno.read_text() == impronta:
        print(f"  = {ident} (invariata)")
        continue
    grezzo = uscita / f".{ident}.wav"
    with wave.open(str(grezzo), "wb") as w:
        voce.synthesize_wav(testo, w, syn_config=config)
    if tono:
        filtro = f"rubberband=pitch={2 ** (tono / 12):.5f}:formant=preserved"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(grezzo), "-af", filtro, str(wav)], check=True)
        grezzo.unlink()
    else:
        grezzo.replace(wav)
    segno.write_text(impronta)
    with wave.open(str(wav)) as w:
        print(f"  ✓ {ident}: {w.getnframes() / w.getframerate():.1f} s")
