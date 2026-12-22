// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Lorenzo Benfenati
// Piccole utilità condivise dai progetti video.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// cartella radice di videomaker (struttura generica)
export const VIDEOMAKER = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Legge un file KEY=valore (formato .env); manca il file → oggetto vuoto
export function leggiEnv(file) {
  const out = {}
  if (!fs.existsSync(file)) return out
  for (const riga of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = riga.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m) out[m[1]] = m[2].replace(/^"|"$/g, '')
  }
  return out
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
