#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright 2026 Lorenzo Benfenati
# Generates a project's voice-over with Piper, from the ```voice ID blocks of its script.
#
#   voice/generate.sh projects/<name>
#   VOICE=en_US-lessac-medium PITCH=-2 voice/generate.sh projects/<name>   (command line wins over voice.env)
#
# Reads <project>/script.md and <project>/voice.env (VOICE, PITCH, LENGTH_SCALE),
# writes <project>/voice/piper/ID.wav. Only lines whose text, voice or pitch changed are regenerated.
# VOICE: an alias (paola, serena, riccardo) or any Piper voice name, e.g. en_US-lessac-medium
# (list: https://huggingface.co/rhasspy/piper-voices). Models are downloaded once into voice/models/.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
PROJECT="$(cd "${1:?usage: voice/generate.sh <project folder>}" && pwd)"
VENV="$HERE/.venv"
PIPER_VERSION=1.9.1

CLI_VOICE="${VOICE:-}" CLI_PITCH="${PITCH:-}" CLI_LENGTH="${LENGTH_SCALE:-}"
# shellcheck disable=SC1091
[[ -f "$PROJECT/voice.env" ]] && source "$PROJECT/voice.env"
VOICE="${CLI_VOICE:-${VOICE:-en_US-lessac-medium}}"
PITCH="${CLI_PITCH:-${PITCH:-0}}"
LENGTH_SCALE="${CLI_LENGTH:-${LENGTH_SCALE:-1.0}}"

REV=main SHA=
case "$VOICE" in
  paola)    ID=it_IT-paola-medium; REV=58a8b9408e89ae616f72cdef2df05ebce43aa58d
            SHA=f9b8658aa8c01f8280aa88488f6e7643a639b6225a81514c40440a01f6364a20 ;;
  serena)   ID=it_IT-serena-high ;;
  riccardo) ID=it_IT-riccardo-x_low ;;
  *_*-*-*)  ID="$VOICE" ;;
  *) echo "unknown VOICE: $VOICE (aliases: paola, serena, riccardo; or a Piper name such as en_US-lessac-medium)" >&2; exit 1 ;;
esac
# en_US-lessac-medium → en/en_US/lessac/medium/en_US-lessac-medium
IFS=- read -r LOCALE NAME QUALITY <<<"$ID"
URL="${LOCALE%%_*}/$LOCALE/$NAME/$QUALITY/$ID"

if [[ ! -x "$VENV/bin/python" ]]; then
  python3 -m venv "$VENV"
  "$VENV/bin/pip" install -q "piper-tts==$PIPER_VERSION"
fi
mkdir -p "$HERE/models" "$PROJECT/voice/piper"
if [[ ! -f "$HERE/models/$ID.onnx" ]]; then
  base="https://huggingface.co/rhasspy/piper-voices/resolve/$REV/$URL"
  curl -sfL "$base.onnx" -o "$HERE/models/$ID.onnx.tmp"
  [[ -z "$SHA" ]] || echo "$SHA  $HERE/models/$ID.onnx.tmp" | sha256sum -c --quiet -
  mv "$HERE/models/$ID.onnx.tmp" "$HERE/models/$ID.onnx"
  curl -sfL "$base.onnx.json" -o "$HERE/models/$ID.onnx.json"
fi
echo "Voice: $ID, pitch $PITCH semitones, length scale $LENGTH_SCALE"
"$VENV/bin/python" -I -W ignore "$HERE/generate.py" "$PROJECT/script.md" "$HERE/models/$ID.onnx" "$PROJECT/voice/piper" "$PITCH" "$LENGTH_SCALE"
