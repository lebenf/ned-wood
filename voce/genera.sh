#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright 2026 Lorenzo Benfenati
# Genera la voce fuori campo di un progetto con Piper, dai blocchi ```voce ID del suo copione.
#
#   voce/genera.sh progetti/<nome>
#   VOCE=serena TONO=-2 voce/genera.sh progetti/<nome>     (la riga di comando vince su voce.env)
#
# Legge <progetto>/copione.md e <progetto>/voce.env (VOCE, TONO, LENTEZZA), scrive <progetto>/voce/piper/ID.wav.
# Rigenera solo le battute il cui testo, voce o tono sono cambiati.
# VOCE: un alias (paola, serena, riccardo) o il nome di una voce Piper qualsiasi, es. en_US-lessac-medium
# (elenco: https://huggingface.co/rhasspy/piper-voices). I modelli si scaricano una volta in voce/modello/.
set -euo pipefail
QUI="$(cd "$(dirname "$0")" && pwd)"
PROGETTO="$(cd "${1:?uso: voce/genera.sh <cartella del progetto>}" && pwd)"
VENV="$QUI/.venv"
PIPER_VERSION=1.9.1

CLI_VOCE="${VOCE:-}" CLI_TONO="${TONO:-}" CLI_LENTEZZA="${LENTEZZA:-}"
# shellcheck disable=SC1091
[[ -f "$PROGETTO/voce.env" ]] && source "$PROGETTO/voce.env"
VOCE="${CLI_VOCE:-${VOCE:-paola}}"
TONO="${CLI_TONO:-${TONO:-0}}"
LENTEZZA="${CLI_LENTEZZA:-${LENTEZZA:-1.08}}"

REV=main SHA=
case "$VOCE" in
  paola)    ID=it_IT-paola-medium; REV=58a8b9408e89ae616f72cdef2df05ebce43aa58d
            SHA=f9b8658aa8c01f8280aa88488f6e7643a639b6225a81514c40440a01f6364a20 ;;
  serena)   ID=it_IT-serena-high ;;
  riccardo) ID=it_IT-riccardo-x_low ;;
  *_*-*-*)  ID="$VOCE" ;;
  *) echo "VOCE sconosciuta: $VOCE (alias: paola, serena, riccardo; oppure un nome Piper come it_IT-paola-medium)" >&2; exit 1 ;;
esac
# it_IT-paola-medium → it/it_IT/paola/medium/it_IT-paola-medium
IFS=- read -r LOCALE NOME QUALITA <<<"$ID"
URL="${LOCALE%%_*}/$LOCALE/$NOME/$QUALITA/$ID"

if [[ ! -x "$VENV/bin/python" ]]; then
  python3 -m venv "$VENV"
  "$VENV/bin/pip" install -q "piper-tts==$PIPER_VERSION"
fi
mkdir -p "$QUI/modello" "$PROGETTO/voce/piper"
if [[ ! -f "$QUI/modello/$ID.onnx" ]]; then
  base="https://huggingface.co/rhasspy/piper-voices/resolve/$REV/$URL"
  curl -sfL "$base.onnx" -o "$QUI/modello/$ID.onnx.tmp"
  [[ -z "$SHA" ]] || echo "$SHA  $QUI/modello/$ID.onnx.tmp" | sha256sum -c --quiet -
  mv "$QUI/modello/$ID.onnx.tmp" "$QUI/modello/$ID.onnx"
  curl -sfL "$base.onnx.json" -o "$QUI/modello/$ID.onnx.json"
fi
echo "Voce: $ID, tono $TONO semitoni, lentezza $LENTEZZA"
"$VENV/bin/python" -I -W ignore "$QUI/genera.py" "$PROGETTO/copione.md" "$QUI/modello/$ID.onnx" "$PROGETTO/voce/piper" "$TONO" "$LENTEZZA"
