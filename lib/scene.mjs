// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Lorenzo Benfenati
// Recording of one scene with Playwright: sharp 1920×1080 video, visible cursor, human-like
// mouse moves and typing, idle time to cut, and marks for the editing direction.
import fs from 'node:fs'
import path from 'node:path'

// ── visible cursor (the real pointer is not captured by the recording) ──────
const CURSOR = `
(() => {
  if (window.__nwCursor) return
  window.__nwCursor = true
  const start = () => {
    const c = document.createElement('div')
    c.id = '__nw_cursor'
    c.style.cssText = 'position:fixed;left:-100px;top:-100px;width:22px;height:22px;margin:-3px 0 0 -3px;z-index:2147483647;pointer-events:none;transition:transform .08s;'
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2 L3 18 L7.5 13.8 L10.5 20.5 L13.2 19.3 L10.3 12.8 L16.5 12.8 Z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>'
    document.documentElement.appendChild(c)
    // the page may be zoomed: the cursor undoes the zoom to stay under the real pointer
    const z = () => 1 / (parseFloat(document.documentElement.style.zoom) || 1)
    addEventListener('mousemove', (e) => { c.style.zoom = z(); c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px' }, true)
    addEventListener('mousedown', (e) => {
      c.style.transform = 'scale(.85)'
      const o = document.createElement('div')
      o.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border-radius:50%;border:3px solid rgba(91,75,196,.7);width:10px;height:10px;transition:all .45s ease-out;opacity:1;'
      o.style.zoom = z()
      o.style.left = e.clientX - 5 + 'px'; o.style.top = e.clientY - 5 + 'px'
      document.documentElement.appendChild(o)
      requestAnimationFrame(() => { o.style.width = o.style.height = '44px'; o.style.left = e.clientX - 22 + 'px'; o.style.top = e.clientY - 22 + 'px'; o.style.opacity = '0' })
      setTimeout(() => o.remove(), 500)
    }, true)
    addEventListener('mouseup', () => { c.style.transform = '' }, true)
  }
  if (document.documentElement) start(); else addEventListener('DOMContentLoaded', start)
})()
`

// ── recorded scene ───────────────────────────────────────────────────────────
// Each scene is a browser context with its own recording. Long waits (a model answering,
// a page loading) are marked with idle(): the editor cuts them, keeping only their start and end.
//
// options: dir (where <name>.webm and <name>.cuts.json are saved, required),
//          zoom (1.5: the UI looks like a 1280-wide screen), locale ('en-US')
export class Scene {
  constructor(browser, name, options = {}) {
    if (!options.dir) throw new Error('Scene: options.dir is required')
    this.browser = browser
    this.name = name
    this.options = options
    this.cuts = []
    this.marks = {}
    this.mouse = { x: 960, y: 540 }
  }

  async open() {
    const dir = this.options.dir
    fs.mkdirSync(dir, { recursive: true })
    this.tmp = path.join(dir, `.tmp-${this.name}`)
    fs.rmSync(this.tmp, { recursive: true, force: true })
    this.ctx = await this.browser.newContext({
      // the recording captures CSS pixels: a 1920 viewport with the page zoomed in
      // gives the proportions of a 1280-wide screen in a sharp 1920×1080 video
      viewport: { width: 1920, height: 1080 },
      locale: this.options.locale ?? 'en-US',
      recordVideo: { dir: this.tmp, size: { width: 1920, height: 1080 } },
    })
    await this.ctx.addInitScript((z) => {
      const apply = () => { document.documentElement.style.zoom = String(z) }
      if (document.documentElement) apply()
      document.addEventListener('DOMContentLoaded', apply)
    }, this.options.zoom ?? 1.5)
    await this.ctx.addInitScript(CURSOR)
    this.page = await this.ctx.newPage()
    this.t0 = Date.now()
    await this.page.mouse.move(this.mouse.x, this.mouse.y)
    return this.page
  }

  // seconds since the recording started
  now() {
    return (Date.now() - this.t0) / 1000
  }

  // Runs fn and marks its time as idle, to be cut (keeps keepStart s at the start and keepEnd s at the end)
  async idle(fn, { keepStart = 1.2, keepEnd = 1.0 } = {}) {
    const start = this.now()
    const result = await fn()
    const end = this.now()
    if (end - start > keepStart + keepEnd + 0.5) this.cuts.push([+(start + keepStart).toFixed(2), +(end - keepEnd).toFixed(2)])
    return result
  }

  // Marks a moment of the recording, usable in the editing direction (fast forward, end of scene)
  mark(name) {
    this.marks[name] = +this.now().toFixed(2)
  }

  async pause(ms) {
    await this.page.waitForTimeout(ms)
  }

  async moveTo(locator) {
    await locator.scrollIntoViewIfNeeded()
    const box = await locator.boundingBox()
    if (!box) throw new Error(`element not visible (${this.name})`)
    const x = box.x + box.width / 2
    const y = box.y + Math.min(box.height / 2, 18)
    const dist = Math.hypot(x - this.mouse.x, y - this.mouse.y)
    await this.page.mouse.move(x, y, { steps: Math.max(8, Math.round(dist / 18)) })
    this.mouse = { x, y }
  }

  async click(locator, { after = 500 } = {}) {
    await locator.waitFor({ state: 'visible' })
    await this.moveTo(locator)
    await this.pause(200)
    await locator.click()
    await this.pause(after)
  }

  async type(locator, text, { delay = 45 } = {}) {
    await this.click(locator, { after: 150 })
    await locator.pressSequentially(text, { delay })
    await this.pause(300)
  }

  // Scrolls with the mouse wheel in small steps, so the movement is visible
  async scroll(pixels, { step = 60, ms = 25 } = {}) {
    const n = Math.ceil(Math.abs(pixels) / step)
    for (let i = 0; i < n; i++) {
      await this.page.mouse.wheel(0, Math.sign(pixels) * step)
      await this.page.waitForTimeout(ms)
    }
    await this.pause(400)
  }

  async close() {
    const duration = this.now()
    const video = this.page.video()
    await this.ctx.close()
    const dir = this.options.dir
    const dest = path.join(dir, `${this.name}.webm`)
    await video.saveAs(dest)
    fs.rmSync(this.tmp, { recursive: true, force: true })
    fs.writeFileSync(path.join(dir, `${this.name}.cuts.json`), JSON.stringify({ duration, cuts: this.cuts, marks: this.marks }, null, 2))
    console.log(`  ✓ ${path.relative(process.cwd(), dest)} (${duration.toFixed(0)} s, ${this.cuts.length} idle stretches to cut)`)
  }
}
