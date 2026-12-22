// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Lorenzo Benfenati
// Example scene recording: node projects/<name>/record.mjs [--headed]
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { Scene } from '../../lib/scene.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const browser = await chromium.launch({ headless: !process.argv.includes('--headed') })

const s = new Scene(browser, 'demo', { dir: path.join(HERE, 'recordings') })
const p = await s.open()
await p.goto('https://example.org')
await s.pause(1500)
await s.click(p.getByRole('link').first()) // visible cursor movement and click
s.mark('after-click') // a mark usable in the direction (project.mjs)
await s.pause(2000)
await s.close()

await browser.close()
