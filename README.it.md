# Ned Wood

[English](README.md) · **Italiano**

*Il nipote di Ed Wood. Lo zio girava B-movie con dischi volanti appesi a un filo; Ned gira video dimostrativi di applicazioni web con un browser telecomandato, una voce sintetica e un pianoforte che non esiste. Il budget è lo stesso: zero.*

Ned Wood trasforma un **copione** in un **video**:

- **Scene vere** registrate con [Playwright]: l'applicazione funziona davvero mentre la si riprende. Cursore visibile, clic e digitazione realistici, video nitido a 1920×1080.
- **Voce fuori campo** con [Piper], in locale: italiano, inglese e le altre lingue di Piper, con tono e velocità regolabili.
- **Musica di sottofondo** originale, generata da uno script: nessuna licenza da gestire. Si abbassa da sola quando c'è la voce.
- **Montaggio** con ffmpeg: cartelli, avanti veloce, tagli dei tempi morti, versioni diverse dello stesso video, intermezzi con foto, sottotitoli `.srt` e una copia leggera a 720p.

Gira tutto su un PC normale, senza GPU, senza servizi a pagamento e senza mandare niente fuori. Un modello linguistico serve solo se una scena ha bisogno di un testo generato al momento, per esempio un utente simulato che risponde a un chatbot: c'è un piccolo client per qualsiasi endpoint compatibile con OpenAI.

[Playwright]: https://playwright.dev
[Piper]: https://github.com/OHF-Voice/piper1-gpl

I nomi di file, cartelle e opzioni sono in inglese; il copione e la voce possono essere in qualsiasi lingua di Piper.

## Requisiti

- Node.js ≥ 18
- ffmpeg, con il filtro `rubberband` per cambiare il tono della voce
- Python ≥ 3.10

```bash
npm install                        # Playwright
npx playwright install chromium    # il browser che registra
```

La prima volta `voice/generate.sh` crea `voice/.venv` con Piper e scarica la voce scelta in `voice/models/` (60–115 MB per voce).

## In tre comandi

```bash
cp -r projects/_template projects/mio-video   # un nuovo progetto
# scrivi script.md, titles.html e record.mjs; regola project.mjs e voice.env

node projects/mio-video/record.mjs            # 1. registra le scene   → projects/mio-video/recordings/
voice/generate.sh projects/mio-video          # 2. genera la voce      → projects/mio-video/voice/piper/
node edit/edit.mjs projects/mio-video         # 3. monta il video      → projects/mio-video/out/
```

Il risultato, per ogni versione definita nel progetto, è in `out/`:

| File | Cosa |
|---|---|
| `<nome>-<versione>.mp4` | 1920×1080, 30 fps, voce a -16 LUFS e musica sotto la voce |
| `<nome>-<versione>-light.mp4` | 720p, circa un terzo del peso, da mandare in chat o per email |
| `<nome>-<versione>.srt` | sottotitoli, con tempi stimati frase per frase |
| `segments/` | un mp4 per scena, da rifinire in Kdenlive o in un altro editor |

## Il progetto

Ogni video è una cartella in `projects/`. Il modello vuoto `projects/_template/` contiene:

| File | Cosa |
|---|---|
| `script.md` | il copione: le battute, una per scena, in blocchi ```` ```voice NN-nome ````; un blocco ```` ```pronunciation ```` per le parole straniere |
| `titles.html` | i cartelli (titolo, elenchi, chiusura), uno per ID di battuta |
| `record.mjs` | lo script che registra le scene con `lib/scene.mjs` |
| `project.mjs` | regia, versioni, intermezzi, musica |
| `voice.env` | voce, tono, lentezza |

### Copione

````markdown
## 01 · La demo

```voice 01-demo
Qui si vede l'applicazione in funzione.
```
````

L'ID della battuta (`01-demo`) decide che cosa si vede:
1. se `titles.html` ha un cartello con lo stesso ID, il cartello;
2. altrimenti la registrazione `<recordings>/demo.webm`, cioè l'ID senza il numero.

La voce non si sovrappone mai alla scena successiva. Se la voce dura più della registrazione, l'ultima immagine resta ferma; se dura meno, la scena continua senza voce, a meno che la regia non dica `endWithVoice`.

**Pronuncia.** Piper legge tutto con la pronuncia della sua lingua. Per le parole straniere si scrive come si devono leggere:

```pronunciation
chatbot = ciàt bòt
Gemini = gèminai
```

La sostituzione vale solo per la voce: nei sottotitoli resta «chatbot».

### Registrazione delle scene

```js
import { Scene } from '../../lib/scene.mjs'

const s = new Scene(browser, 'demo', { dir: 'projects/mio-video/recordings', locale: 'it-IT' })
const p = await s.open()                          // pagina Playwright, già in registrazione
await p.goto('http://localhost:3000')
await s.type(p.getByLabel('Nome'), 'Giulia')      // clic, poi digitazione lettera per lettera
await s.click(p.getByRole('button', { name: 'Invia' }))
await s.idle(() => p.getByText('Fatto').waitFor()) // tempo morto: il montaggio lo taglia
s.mark('risultato')                               // momento da usare nella regia
await s.scroll(600)
await s.close()                                   // → demo.webm + demo.cuts.json
```

`Scene` registra a 1920×1080 con la pagina ingrandita (`zoom: 1.5`, regolabile): l'interfaccia ha le proporzioni di uno schermo da 1280, ma il testo resta nitido. Il cursore è disegnato nella pagina, perché quello vero non viene ripreso. La lingua del browser si sceglie con `locale` (predefinita `en-US`).

Se una scena deve far scrivere qualcosa a un modello, per esempio un utente simulato, `lib/llm.mjs` ha un client per endpoint compatibili con OpenAI:

```js
import { createChat } from '../../lib/llm.mjs'
const chat = createChat({ url: process.env.LLM_BASE_URL, key: process.env.LLM_API_KEY })
const risposta = await chat('nome-modello', [{ role: 'user', content: 'Ciao' }])
```

### Regia e versioni

`project.mjs`; i valori omessi prendono quelli di `DEFAULTS` in `edit/edit.mjs`:

```js
export default {
  name: 'mio-video',
  recordings: 'recordings',
  titles: { page: 'titles.html', params: { logo: 'file:///percorso/logo.svg' } },
  direction: {
    demo: {
      endWithVoice: true,                                 // la scena finisce con la voce
      pieces: [
        { from: 0, to: 'risultato', speed: 4 },           // avanti veloce fino al segno
        { from: 'risultato', to: 'end', speed: 1 },
      ],
    },
  },
  versions: {
    completa: {},
    breve: { exclude: ['03-dettagli'] },
    simpatica: { interludes: true },
  },
  interludes: 'foto/interludes.json',
  music: { volume: 0.22 },                                // 0 = niente musica
}
```

`titles.params` viene aggiunto all'URL della pagina dei cartelli, per esempio per passarle un logo.

**Intermezzi.** Sono foto a tutto schermo con una didascalia e uno zoom lento, inserite dopo una battuta; alla fine c'è un cartello con i crediti delle foto. Si descrivono in un JSON:

```json
{
  "credits": { "title": "Foto", "note": "Da Wikimedia Commons; ritagliate, con didascalie aggiunte." },
  "photos": [
    { "id": "gattino", "file": "gattino.jpg", "after": "00-titolo",
      "caption": "I gattini servono esclusivamente allo scopo di non farvi chiudere il video.",
      "author": "Nome Cognome", "license": "CC BY 2.5", "page": "https://commons.wikimedia.org/wiki/File:…" }
  ]
}
```

Conviene usare foto con licenza CC0 o CC BY, che chiedono solo l'attribuzione: autore e licenza finiscono in piccolo sulla foto e nei crediti. Le CC BY-SA obbligherebbero a distribuire il video con la stessa licenza.

### Voce

`voice.env`:

```bash
VOICE=serena        # alias italiani: paola, serena, riccardo; oppure una voce Piper qualsiasi, es. en_US-lessac-medium
PITCH=0             # semitoni: -2 = un po' più bassa (stessa velocità, stesso timbro)
LENGTH_SCALE=1.08   # >1 = più lenta
```

L'elenco delle voci è su [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices). `generate.sh` rigenera solo le battute cambiate. Per usare la propria voce, basta mettere un file per battuta in `<progetto>/voice/recorded/<ID>.wav`: ha la precedenza su Piper.

## Struttura

```
lib/scene.mjs        registrazione di una scena
lib/llm.mjs          client per endpoint compatibili con OpenAI
lib/util.mjs         utilità (file .env, attese, percorsi)
voice/generate.sh    voce con Piper (+ generate.py)
edit/edit.mjs        motore di montaggio
edit/music.py        musica di sottofondo generata
projects/_template/  progetto vuoto da copiare
projects/<nome>/     i tuoi video (fuori dal repository)
```

I progetti in `projects/`, tranne `_template`, sono esclusi da git: hanno registrazioni, dati e video pesanti, e spesso informazioni da non pubblicare. Ognuno può avere il suo repository.

## Licenza

[GPL-3.0-or-later](LICENSE). I video prodotti sono tuoi: la licenza riguarda il codice di Ned Wood, non quello che ci giri. Fai attenzione alle licenze di ciò che ci metti dentro (foto, loghi, voci registrate). Le voci di Piper hanno ciascuna la sua licenza, indicata nella sua scheda.
