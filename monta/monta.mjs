// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Lorenzo Benfenati
// Motore di montaggio, uguale per tutti i progetti.
// Monta un segmento per battuta del copione (cartello o registrazione, con la voce), poi li unisce
// nelle versioni definite dal progetto, con musica di sottofondo, sottotitoli .srt e una copia leggera.
//
//   node monta/monta.mjs progetti/<nome>                tutte le versioni
//   node monta/monta.mjs progetti/<nome> breve          solo alcune
//
// Il progetto è una cartella con:
//   copione.md          battute in blocchi ```voce ID (ID = NN-nome-scena)
//   progetto.mjs        configurazione (vedi CONFIG_PREDEFINITA qui sotto)
//   voce/wav|piper/     voce di ogni battuta (wav = registrata a mano, ha la precedenza; piper = voce/genera.sh)
//   <registrazioni>/    <nome-scena>.webm e .tagli.json (lib/scena.mjs); la battuta 03-carica usa carica.webm
//   <titoli.pagina>     pagina HTML dei cartelli: window.ID_TITOLI = [id…], ?id=<ID> mostra il cartello
// Risultato in <progetto>/out/: <nome>-<versione>.mp4, -leggera.mp4, .srt, più segmenti/ e titoli/.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { VIDEOMAKER } from '../lib/util.mjs'

const CONFIG_PREDEFINITA = {
  nome: 'video', // prefisso dei file prodotti
  registrazioni: 'registrazioni', // cartella delle scene registrate, relativa al progetto
  titoli: null, // { pagina: 'titoli.html', parametri: { chiave: valore } } aggiunti all'URL
  // regia per scena (nome senza il numero):
  // - pezzi: [{ da, a, velocita }], da/a in secondi o nomi dei segni (Scena.segna), 'fine' = fine registrazione
  // - fineVoce: la scena finisce con la voce anche se la registrazione continua
  regia: {},
  // versioni: { nome: { escludi: [ID battute], intermezzi: true } }
  versioni: { completa: {} },
  intermezzi: null, // file JSON: { crediti: { titolo, nota }, foto: [{ id, foto, dopo, testo, autore, licenza, pagina }] }
  intermezzoSecondi: 3.8,
  creditiSecondi: 5,
  musica: { volume: 0.22 }, // musica generata da monta/musica.py; volume 0 = niente musica
  leggera: true, // copia 720p compressa di ogni versione
}

const PROGETTO = path.resolve(process.argv[2] ?? '')
if (!process.argv[2] || !fs.existsSync(path.join(PROGETTO, 'copione.md'))) {
  console.error('uso: node monta/monta.mjs progetti/<nome> [versioni…]')
  process.exit(1)
}
const fileConfig = path.join(PROGETTO, 'progetto.mjs')
const CONFIG = { ...CONFIG_PREDEFINITA, ...(fs.existsSync(fileConfig) ? (await import(pathToFileURL(fileConfig))).default : {}) }
const VIDEO = path.resolve(PROGETTO, CONFIG.registrazioni)
const OUT = path.join(PROGETTO, 'out')
const SEG = path.join(OUT, 'segmenti')
const TIT = path.join(OUT, 'titoli')
fs.mkdirSync(SEG, { recursive: true })
fs.mkdirSync(TIT, { recursive: true })

const W = 1920, H = 1080, FPS = 30
const ANTICIPO = 0.6 // secondi di immagine prima che parta la voce
const CODA = 0.9 // secondi dopo la fine della voce
const DISSOLVENZA = 0.35
const REGIA = CONFIG.regia
const VERSIONI = CONFIG.versioni

const copione = fs.readFileSync(path.join(PROGETTO, 'copione.md'), 'utf8')
const battute = [...copione.matchAll(/```voce ([\w-]+)\n([\s\S]*?)```/g)].map((m) => ({ id: m[1], testo: m[2].replace(/\s+/g, ' ').trim() }))

const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' })
const durata = (file) => parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString())

function voce(id) {
  for (const dir of ['wav', 'piper']) {
    const f = path.join(PROGETTO, 'voce', dir, `${id}.wav`)
    if (fs.existsSync(f)) return f
  }
  return null
}

// ── cartelli ─────────────────────────────────────────────────────────────────
async function cartelli() {
  if (!CONFIG.titoli) return new Set()
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  const pagina = pathToFileURL(path.resolve(PROGETTO, CONFIG.titoli.pagina)).href
  const extra = new URLSearchParams(CONFIG.titoli.parametri ?? {}).toString()
  await page.goto(pagina)
  const ids = await page.evaluate(() => window.ID_TITOLI ?? [])
  for (const id of ids) {
    await page.goto(`${pagina}?id=${encodeURIComponent(id)}${extra ? '&' + extra : ''}`)
    await page.waitForLoadState('load')
    await page.screenshot({ path: path.join(TIT, `${id}.png`) })
  }
  await browser.close()
  return new Set(ids)
}

// ── un segmento ──────────────────────────────────────────────────────────────
const CODIFICA = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-r', String(FPS),
  '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2']
const AUDIO = `adelay=${ANTICIPO * 1000}|${ANTICIPO * 1000},aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-16:TP=-1.5:LRA=11,apad`

function segmentoCartello(id, png, wav, dest) {
  const d = (wav ? durata(wav) : 3) + ANTICIPO + CODA
  const video = `scale=${W}:${H},fps=${FPS},fade=t=in:d=${DISSOLVENZA},fade=t=out:st=${(d - DISSOLVENZA).toFixed(2)}:d=${DISSOLVENZA}`
  const ingressoAudio = wav ? ['-i', wav] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']
  ff(['-loop', '1', '-framerate', String(FPS), '-i', png, ...ingressoAudio,
    '-filter_complex', `[0:v]${video}[v];[1:a]${wav ? AUDIO : 'anull'}[a]`, '-map', '[v]', '-map', '[a]', '-t', d.toFixed(2), ...CODIFICA, dest])
  return d
}

function segmentoRegistrazione(id, webm, wav, dest) {
  // 1. taglia le attese segnate durante la registrazione e applica la regia (pezzi e velocità)
  const info = JSON.parse(fs.readFileSync(webm.replace(/\.webm$/, '.tagli.json'), 'utf8'))
  const tagli = info.tagli.filter(([a, b]) => b > a)
  const regia = REGIA[id.replace(/^\d+-/, '')] ?? {}
  const momento = (x) => {
    if (typeof x === 'number') return x
    if (x === 'fine') return info.durata
    if (info.segni?.[x] === undefined) throw new Error(`${id}: manca il segno «${x}» in ${path.basename(webm, '.webm')}.tagli.json`)
    return info.segni[x]
  }
  const pezzi = (regia.pezzi ?? [{ da: 0, a: 'fine', velocita: 1 }]).map((p) => ({ da: momento(p.da), a: momento(p.a), v: p.velocita ?? 1 }))
  const scarta = tagli.length ? `select='not(${tagli.map(([a, b]) => `between(t,${a},${b})`).join('+')})',` : ''
  const catene = pezzi.map((p, i) =>
    `[0:v]fps=${FPS},trim=start=${p.da}:end=${p.a},${scarta}setpts=N/${FPS * p.v}/TB,fps=${FPS}[p${i}]`)
  const unione = `${pezzi.map((_, i) => `[p${i}]`).join('')}concat=n=${pezzi.length}:v=1:a=0,` +
    `scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=white[v]`
  const tmp = path.join(SEG, `.${id}.mp4`)
  ff(['-i', webm, '-filter_complex', [...catene, unione].join(';'), '-map', '[v]',
    '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', tmp])
  const dv = durata(tmp)
  // 2. adatta la durata alla voce: allunga l'ultima immagine, o taglia se la regia lo chiede
  const dVoce = (wav ? durata(wav) : 0) + ANTICIPO + CODA
  const d = regia.fineVoce && wav ? Math.min(dv, dVoce) : Math.max(dv, dVoce)
  const video = `tpad=stop_mode=clone:stop_duration=${Math.max(0, d - dv + 0.1).toFixed(2)},fade=t=in:d=${DISSOLVENZA},fade=t=out:st=${(d - DISSOLVENZA).toFixed(2)}:d=${DISSOLVENZA}`
  const ingressoAudio = wav ? ['-i', wav] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']
  ff(['-i', tmp, ...ingressoAudio, '-filter_complex', `[0:v]${video}[v];[1:a]${wav ? AUDIO : 'anull'}[a]`,
    '-map', '[v]', '-map', '[a]', '-t', d.toFixed(2), ...CODIFICA, dest])
  fs.rmSync(tmp)
  if (dv > d + 0.5) console.log(`    registrazione tagliata a fine voce (${dv.toFixed(0)} → ${d.toFixed(0)} s)`)
  else if (dv > dVoce + 3) console.log(`    nota: la registrazione dura ${dv.toFixed(0)} s, la voce ${(dVoce - ANTICIPO - CODA).toFixed(0)} s`)
  return d
}

// ── sottotitoli ──────────────────────────────────────────────────────────────
function srt(segmenti) {
  const ts = (s) => {
    const ms = Math.round(s * 1000)
    const p = (n, l = 2) => String(n).padStart(l, '0')
    return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`
  }
  let n = 0, t = 0, out = ''
  for (const s of segmenti) {
    if (s.wav) {
      const frasi = s.testo.match(/[^.!?]+[.!?]+/g) ?? [s.testo]
      const tot = frasi.reduce((a, f) => a + f.length, 0)
      let inizio = t + ANTICIPO
      const parlato = durata(s.wav)
      for (const f of frasi) {
        const fine = inizio + (parlato * f.length) / tot
        out += `${++n}\n${ts(inizio)} --> ${ts(fine)}\n${f.trim()}\n\n`
        inizio = fine
      }
    }
    t += s.durata
  }
  return out
}

// ── intermezzi (foto con didascalia, senza voce) e crediti delle foto ────────
const fileIntermezzi = CONFIG.intermezzi ? path.resolve(PROGETTO, CONFIG.intermezzi) : null
const datiIntermezzi = fileIntermezzi ? JSON.parse(fs.readFileSync(fileIntermezzi, 'utf8')) : { foto: [] }
const intermezzi = datiIntermezzi.foto
const CARTELLA_FOTO = fileIntermezzi ? path.dirname(fileIntermezzi) : PROGETTO
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;')

async function cartelliCuccioli() {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: W, height: H } })
  for (const i of intermezzi) {
    const foto = `data:image/${i.foto.endsWith('.png') ? 'png' : 'jpeg'};base64,${fs.readFileSync(path.join(CARTELLA_FOTO, i.foto)).toString('base64')}`
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      body{margin:0;width:${W}px;height:${H}px;overflow:hidden;font-family:system-ui,sans-serif}
      img{width:100%;height:100%;object-fit:cover;display:block}
      .t{position:absolute;left:0;right:0;bottom:0;padding:90px 140px 70px;background:linear-gradient(transparent,rgba(0,0,0,.75));
        color:#fff;font-size:58px;font-weight:700;line-height:1.2;text-align:center;text-shadow:0 2px 12px rgba(0,0,0,.6)}
      .c{position:absolute;right:16px;top:12px;color:rgba(255,255,255,.85);font-size:20px;text-shadow:0 1px 4px #000}
    </style><img src="${foto}"><div class="c">Foto: ${esc(i.autore)} · ${esc(i.licenza)}</div><div class="t">${esc(i.testo)}</div>`)
    await page.waitForLoadState('load')
    await page.screenshot({ path: path.join(TIT, `intermezzo-${i.id}.png`) })
  }
  const righe = intermezzi.map((i) => `<li><b>${esc(i.autore)}</b> · ${esc(i.licenza)}<br><span>${esc(i.pagina.replace('https://', ''))}</span></li>`).join('')
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    body{margin:0;width:${W}px;height:${H}px;background:#f4ecdc;color:#2b2440;font-family:system-ui,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:0 200px;box-sizing:border-box}
    h2{font-size:56px;margin:0 0 30px;color:#5b4bc4} ul{list-style:none;padding:0;margin:0} li{font-size:32px;margin:0 0 22px}
    span{font-size:22px;color:#6b6380} p{font-size:26px;color:#6b6380;margin-top:20px}
  </style><h2>${esc(datiIntermezzi.crediti?.titolo ?? 'Foto')}</h2><ul>${righe}</ul><p>${esc(datiIntermezzi.crediti?.nota ?? '')}</p>`)
  await page.screenshot({ path: path.join(TIT, 'crediti-foto.png') })
  await browser.close()
}

function segmentoMuto(png, d, dest) {
  // leggero zoom lento sulla foto, senza voce
  const n = Math.round(d * FPS)
  ff(['-loop', '1', '-framerate', String(FPS), '-i', png, '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
    '-filter_complex', `[0:v]scale=${W * 2}:${H * 2},zoompan=z='1+0.05*on/${n}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${n}:s=${W}x${H}:fps=${FPS},` +
      `fade=t=in:d=${DISSOLVENZA},fade=t=out:st=${(d - DISSOLVENZA).toFixed(2)}:d=${DISSOLVENZA}[v]`,
    '-map', '[v]', '-map', '1:a', '-t', d.toFixed(2), ...CODIFICA, dest])
}

// ── montaggio ────────────────────────────────────────────────────────────────
const scelte = process.argv.slice(3)
for (const v of scelte) if (!VERSIONI[v]) throw new Error(`versione sconosciuta: ${v} (${Object.keys(VERSIONI).join(', ')})`)
const daFare = Object.keys(VERSIONI).filter((v) => !scelte.length || scelte.includes(v))

const conCartello = await cartelli()
const segmenti = new Map()
for (const { id, testo } of battute) {
  const wav = voce(id)
  const dest = path.join(SEG, `${id}.mp4`)
  const scena = id.replace(/^\d+-/, '')
  const webm = path.join(VIDEO, `${scena}.webm`)
  let d
  if (conCartello.has(id)) d = segmentoCartello(id, path.join(TIT, `${id}.png`), wav, dest)
  else if (fs.existsSync(webm)) d = segmentoRegistrazione(id, webm, wav, dest)
  else {
    console.log(`  ! ${id}: manca la registrazione ${path.relative(process.cwd(), webm)}, salto`)
    continue
  }
  console.log(`  ✓ ${id}: ${d.toFixed(1)} s${wav ? '' : ' (senza voce)'}`)
  segmenti.set(id, { id, testo, wav, durata: durata(dest), file: dest })
}

if (daFare.some((v) => VERSIONI[v].intermezzi) && intermezzi.length) {
  await cartelliCuccioli()
  for (const i of intermezzi) {
    const dest = path.join(SEG, `intermezzo-${i.id}.mp4`)
    segmentoMuto(path.join(TIT, `intermezzo-${i.id}.png`), CONFIG.intermezzoSecondi, dest)
    segmenti.set(`intermezzo-${i.id}`, { id: i.id, durata: durata(dest), file: dest })
  }
  const dest = path.join(SEG, 'crediti-foto.mp4')
  segmentoMuto(path.join(TIT, 'crediti-foto.png'), CONFIG.creditiSecondi, dest)
  segmenti.set('crediti-foto', { id: 'crediti-foto', durata: durata(dest), file: dest })
  console.log(`  ✓ ${intermezzi.length} intermezzi e crediti delle foto`)
}

const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`
console.log('')
for (const nome of daFare) {
  const v = VERSIONI[nome]
  const lista = []
  for (const { id } of battute) {
    if (v.escludi?.includes(id) || !segmenti.has(id)) continue
    lista.push(segmenti.get(id))
    if (v.intermezzi) for (const i of intermezzi.filter((x) => x.dopo === id)) lista.push(segmenti.get(`intermezzo-${i.id}`))
  }
  if (v.intermezzi && segmenti.has('crediti-foto')) lista.push(segmenti.get('crediti-foto'))
  const fileLista = path.join(SEG, `lista-${nome}.txt`)
  fs.writeFileSync(fileLista, lista.map((s) => `file '${s.file}'`).join('\n'))
  const finale = path.join(OUT, `${CONFIG.nome}-${nome}.mp4`)
  const volume = CONFIG.musica?.volume ?? 0
  if (volume > 0) {
    const unito = path.join(SEG, `.unito-${nome}.mp4`)
    ff(['-f', 'concat', '-safe', '0', '-i', fileLista, '-c', 'copy', unito])
    const d = durata(unito)
    const musica = path.join(SEG, `.musica-${nome}.wav`)
    execFileSync(path.join(VIDEOMAKER, 'voce', '.venv', 'bin', 'python'), ['-I', path.join(VIDEOMAKER, 'monta', 'musica.py'), musica, String(Math.ceil(d) + 1)], { stdio: 'ignore' })
    ff(['-i', unito, '-i', musica, '-filter_complex',
      `[1:a]aresample=48000,volume=${volume},afade=t=out:st=${(d - 3).toFixed(2)}:d=3[m];` +
      '[0:a]asplit[voce][chiave];' +
      '[m][chiave]sidechaincompress=threshold=0.02:ratio=8:attack=30:release=600:makeup=1[md];' +
      '[voce][md]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]',
      '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-t', d.toFixed(2), finale])
    fs.rmSync(unito)
    fs.rmSync(musica)
  } else {
    ff(['-f', 'concat', '-safe', '0', '-i', fileLista, '-c', 'copy', '-movflags', '+faststart', finale])
  }
  fs.writeFileSync(finale.replace(/\.mp4$/, '.srt'), srt(lista))
  // versione leggera: 720p, compressione più spinta (da mandare via chat o email)
  const leggera = finale.replace(/\.mp4$/, '-leggera.mp4')
  if (CONFIG.leggera) ff(['-i', finale, '-vf', 'scale=1280:720:flags=lanczos', '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-tune', 'stillimage',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', leggera])
  const mb = (f) => (fs.statSync(f).size / 1e6).toFixed(0)
  console.log(`Video ${nome}: ${path.relative(process.cwd(), finale)} (${mmss(lista.reduce((a, s) => a + s.durata, 0))}, ${mb(finale)} MB; ${CONFIG.leggera ? `leggera ${mb(leggera)} MB` : ''}) + .srt`)
}
