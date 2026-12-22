// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Lorenzo Benfenati
// Registrazione di una scena con Playwright: video nitido a 1920×1080, cursore visibile,
// movimenti del mouse e digitazione "umani", attese da tagliare e segni per il montaggio.
import fs from 'node:fs'
import path from 'node:path'

// ── cursore visibile nelle registrazioni (il puntatore vero non viene ripreso) ─
const CURSORE = `
(() => {
  if (window.__cursore) return
  window.__cursore = true
  const avvia = () => {
    const c = document.createElement('div')
    c.id = '__cursore'
    c.style.cssText = 'position:fixed;left:-100px;top:-100px;width:22px;height:22px;margin:-3px 0 0 -3px;z-index:2147483647;pointer-events:none;transition:transform .08s;'
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2 L3 18 L7.5 13.8 L10.5 20.5 L13.2 19.3 L10.3 12.8 L16.5 12.8 Z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>'
    document.documentElement.appendChild(c)
    // la pagina può avere uno zoom: il cursore lo annulla per stare sotto il puntatore vero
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
  if (document.documentElement) avvia(); else addEventListener('DOMContentLoaded', avvia)
})()
`

// ── scena registrata ─────────────────────────────────────────────────────────
// Ogni scena è un contesto del browser con la sua registrazione. Le attese lunghe
// (il modello che risponde, la lettura delle foto) vengono segnate con attesa():
// il montaggio le taglia e ne tiene solo l'inizio e la fine.
//
// opzioni: cartella (dove salvare <nome>.webm e <nome>.tagli.json, obbligatoria),
//          zoom (1.5: interfaccia grande come su uno schermo da 1280), locale ('it-IT')
export class Scena {
  constructor(browser, nome, opzioni = {}) {
    if (!opzioni.cartella) throw new Error('Scena: manca opzioni.cartella')
    this.browser = browser
    this.nome = nome
    this.opzioni = opzioni
    this.tagli = []
    this.segni = {}
    this.mouse = { x: 960, y: 540 }
  }

  async apri() {
    const cartella = this.opzioni.cartella
    fs.mkdirSync(cartella, { recursive: true })
    const tmp = path.join(cartella, `.tmp-${this.nome}`)
    fs.rmSync(tmp, { recursive: true, force: true })
    this.tmp = tmp
    this.ctx = await this.browser.newContext({
      // la registrazione cattura i pixel CSS: viewport a 1920 e pagina ingrandita con lo zoom,
      // così l'interfaccia ha la grandezza di uno schermo da 1280 ma il video è nitido
      viewport: { width: 1920, height: 1080 },
      locale: this.opzioni.locale ?? 'it-IT',
      recordVideo: { dir: tmp, size: { width: 1920, height: 1080 } },
    })
    await this.ctx.addInitScript((z) => {
      const applica = () => { document.documentElement.style.zoom = String(z) }
      if (document.documentElement) applica()
      document.addEventListener('DOMContentLoaded', applica)
    }, this.opzioni.zoom ?? 1.5)
    await this.ctx.addInitScript(CURSORE)
    this.page = await this.ctx.newPage()
    this.t0 = Date.now()
    await this.page.mouse.move(this.mouse.x, this.mouse.y)
    return this.page
  }

  ora() {
    return (Date.now() - this.t0) / 1000
  }

  // Esegue fn segnando il tempo come attesa da tagliare (tiene `testa` s all'inizio e `coda` s alla fine)
  async attesa(fn, { testa = 1.2, coda = 1.0 } = {}) {
    const inizio = this.ora()
    const r = await fn()
    const fine = this.ora()
    if (fine - inizio > testa + coda + 0.5) this.tagli.push([+(inizio + testa).toFixed(2), +(fine - coda).toFixed(2)])
    return r
  }

  // Segna un momento della registrazione, usato dal montaggio (avanti veloce, fine scena)
  segna(nome) {
    this.segni[nome] = +this.ora().toFixed(2)
  }

  async pausa(ms) {
    await this.page.waitForTimeout(ms)
  }

  async muovi(locator) {
    await locator.scrollIntoViewIfNeeded()
    const box = await locator.boundingBox()
    if (!box) throw new Error(`elemento non visibile (${this.nome})`)
    const x = box.x + box.width / 2
    const y = box.y + Math.min(box.height / 2, 18)
    const dist = Math.hypot(x - this.mouse.x, y - this.mouse.y)
    await this.page.mouse.move(x, y, { steps: Math.max(8, Math.round(dist / 18)) })
    this.mouse = { x, y }
  }

  async clicca(locator, { dopo = 500 } = {}) {
    await locator.waitFor({ state: 'visible' })
    await this.muovi(locator)
    await this.pausa(200)
    await locator.click()
    await this.pausa(dopo)
  }

  async scrivi(locator, testo, { ritardo = 45 } = {}) {
    await this.clicca(locator, { dopo: 150 })
    await locator.pressSequentially(testo, { delay: ritardo })
    await this.pausa(300)
  }

  // Scorre la pagina con la rotella, a piccoli passi (si vede il movimento)
  async scorri(pixel, { passo = 60, ms = 25 } = {}) {
    const n = Math.ceil(Math.abs(pixel) / passo)
    for (let i = 0; i < n; i++) {
      await this.page.mouse.wheel(0, Math.sign(pixel) * passo)
      await this.page.waitForTimeout(ms)
    }
    await this.pausa(400)
  }

  async chiudi() {
    const durata = this.ora()
    const video = this.page.video()
    await this.ctx.close()
    const cartella = this.opzioni.cartella
    const dest = path.join(cartella, `${this.nome}.webm`)
    await video.saveAs(dest)
    fs.rmSync(this.tmp, { recursive: true, force: true })
    fs.writeFileSync(path.join(cartella, `${this.nome}.tagli.json`), JSON.stringify({ durata, tagli: this.tagli, segni: this.segni }, null, 2))
    console.log(`  ✓ ${path.relative(process.cwd(), dest)} (${durata.toFixed(0)} s, ${this.tagli.length} attese da tagliare)`)
  }
}
