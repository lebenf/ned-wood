// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Lorenzo Benfenati
// Esempio di registrazione di una scena: node progetti/<nome>/registra.mjs
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { Scena } from '../../lib/scena.mjs'

const QUI = path.dirname(fileURLToPath(import.meta.url))
const browser = await chromium.launch({ headless: !process.argv.includes('--visibile') })

const s = new Scena(browser, 'demo', { cartella: path.join(QUI, 'registrazioni') })
const p = await s.apri()
await p.goto('https://example.org')
await s.pausa(1500)
await s.clicca(p.getByRole('link').first()) // movimento del cursore visibile e clic
await s.segna('dopo-il-clic') // segno utilizzabile nella regia (progetto.mjs)
await s.pausa(2000)
await s.chiudi()

await browser.close()
