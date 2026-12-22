// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Lorenzo Benfenati
// Small helpers shared by the tools and the projects.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Root folder of Ned Wood
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Reads a KEY=value file (.env format); a missing file gives an empty object
export function readEnv(file) {
  const out = {}
  if (!fs.existsSync(file)) return out
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m) out[m[1]] = m[2].replace(/^"|"$/g, '')
  }
  return out
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
