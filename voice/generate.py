# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright 2026 Lorenzo Benfenati
"""Reads the ```voice ID lines of a script and synthesizes them with Piper.

usage: generate.py SCRIPT MODEL.onnx OUTPUT_DIR [PITCH_SEMITONES] [LENGTH_SCALE]

PITCH_SEMITONES: negative = lower voice (ffmpeg rubberband: same speed, timbre preserved).
LENGTH_SCALE: Piper's length_scale, > 1 speaks more slowly.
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

script, model, out_dir = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
pitch = float(sys.argv[4]) if len(sys.argv) > 4 else 0.0
length_scale = float(sys.argv[5]) if len(sys.argv) > 5 else 1.0

source = script.read_text(encoding="utf-8")
lines = re.findall(r"```voice ([\w-]+)\n(.*?)```", source, re.S)
if not lines:
    sys.exit("no ```voice blocks in the script")

# phonetic spellings of foreign words (```pronunciation block of the script)
pronunciation = {}
for block in re.findall(r"```pronunciation\n(.*?)```", source, re.S):
    for row in block.splitlines():
        if "=" in row:
            word, sound = (x.strip() for x in row.split("=", 1))
            pronunciation[word] = sound


def phonetic(text: str) -> str:
    # longest words first (ChatGPT before chat…), whole words only, case-insensitive
    for word in sorted(pronunciation, key=len, reverse=True):
        text = re.sub(rf"\b{re.escape(word)}\b", pronunciation[word], text, flags=re.I)
    return text


voice = PiperVoice.load(model)
config = SynthesisConfig(length_scale=length_scale)

for ident, text in lines:
    text = phonetic(" ".join(text.split()))
    fingerprint = hashlib.sha256(f"{Path(model).name}|{pitch}|{length_scale}|{text}".encode()).hexdigest()[:16]
    wav, stamp = out_dir / f"{ident}.wav", out_dir / f"{ident}.sha"
    if wav.exists() and stamp.exists() and stamp.read_text() == fingerprint:
        print(f"  = {ident} (unchanged)")
        continue
    raw = out_dir / f".{ident}.wav"
    with wave.open(str(raw), "wb") as w:
        voice.synthesize_wav(text, w, syn_config=config)
    if pitch:
        filt = f"rubberband=pitch={2 ** (pitch / 12):.5f}:formant=preserved"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(raw), "-af", filt, str(wav)], check=True)
        raw.unlink()
    else:
        raw.replace(wav)
    stamp.write_text(fingerprint)
    with wave.open(str(wav)) as w:
        print(f"  ✓ {ident}: {w.getnframes() / w.getframerate():.1f} s")
