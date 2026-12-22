# Ned Wood

*Il nipote di Ed Wood. Lo zio girava B-movie con dischi volanti appesi a un filo; Ned gira video dimostrativi di applicazioni web con un browser telecomandato, una voce sintetica e un pianoforte che non esiste. Il budget è lo stesso: zero.*

Ned Wood trasforma un **copione** in un **video**:

- **Scene vere** registrate con [Playwright]: l'applicazione funziona davvero mentre la si riprende. Cursore visibile, clic e digitazione realistici, video nitido a 1920×1080.
- **Voce fuori campo** con [Piper], in locale: italiano, inglese e le altre lingue di Piper, con tono e velocità regolabili.
- **Musica di sottofondo** originale, generata da uno script: nessuna licenza da gestire. Si abbassa da sola quando c'è la voce.
- **Montaggio** con ffmpeg: cartelli, avanti veloce, tagli dei tempi morti, versioni diverse dello stesso video, intermezzi con foto, sottotitoli `.srt` e una copia leggera a 720p.

Gira tutto su un PC normale, senza GPU, senza servizi a pagamento e senza mandare niente fuori. Un modello linguistico serve solo se una scena ha bisogno di un testo generato al momento, per esempio un utente simulato che risponde a un chatbot: c'è un piccolo client per qualsiasi endpoint compatibile con OpenAI.

[Playwright]: https://playwright.dev
[Piper]: https://github.com/OHF-Voice/piper1-gpl

## Requisiti

- Node.js ≥ 18
- ffmpeg, con il filtro `rubberband` per cambiare il tono della voce
- Python ≥ 3.10

```bash
npm install                        # Playwright
npx playwright install chromium    # il browser che registra
```

La prima volta `voce/genera.sh` crea `voce/.venv` con Piper e scarica la voce scelta in `voce/modello/` (60–115 MB per voce).

## In tre comandi

```bash
cp -r progetti/_modello progetti/mio-video   # un nuovo progetto
# scrivi copione.md, titoli.html e registra.mjs; regola progetto.mjs e voce.env

node progetti/mio-video/registra.mjs         # 1. registra le scene   → progetti/mio-video/registrazioni/
./voce/genera.sh progetti/mio-video          # 2. genera la voce      → progetti/mio-video/voce/piper/
node monta/monta.mjs progetti/mio-video      # 3. monta il video      → progetti/mio-video/out/
```

Il risultato, per ogni versione definita nel progetto, è in `out/`:

| File | Cosa |
|---|---|
| `<nome>-<versione>.mp4` | 1920×1080, 30 fps, voce a -16 LUFS e musica sotto la voce |
| `<nome>-<versione>-leggera.mp4` | 720p, circa un terzo del peso, da mandare in chat o per email |
| `<nome>-<versione>.srt` | sottotitoli, con tempi stimati frase per frase |
| `segmenti/` | un mp4 per scena, da rifinire in Kdenlive o in un altro editor |

## Il progetto

Ogni video è una cartella in `progetti/`. Il modello vuoto `progetti/_modello/` contiene:

| File | Cosa |
|---|---|
| `copione.md` | le battute, una per scena, in blocchi ```` ```voce NN-nome ````; un blocco ```` ```pronuncia ```` per le parole straniere |
| `titoli.html` | i cartelli (titolo, elenchi, chiusura), uno per ID di battuta |
| `registra.mjs` | lo script che registra le scene con `lib/scena.mjs` |
| `progetto.mjs` | regia, versioni, intermezzi, musica |
| `voce.env` | voce, tono, lentezza |

### Copione

````markdown
## 01 · La demo

```voce 01-demo
Qui si vede l'applicazione in funzione.
```
````

L'ID della battuta (`01-demo`) decide che cosa si vede:
1. se `titoli.html` ha un cartello con lo stesso ID, il cartello;
2. altrimenti la registrazione `<registrazioni>/demo.webm`, cioè l'ID senza il numero.

La voce non si sovrappone mai alla scena successiva. Se la voce dura più della registrazione, l'ultima immagine resta ferma; se dura meno, la scena continua senza voce, a meno che la regia non dica `fineVoce`.

**Pronuncia.** Piper legge tutto con la pronuncia della sua lingua. Per le parole straniere si scrive come si devono leggere:

```pronuncia
chatbot = ciàt bòt
Gemini = gèminai
```

La sostituzione vale solo per la voce: nei sottotitoli resta «chatbot».

### Registrazione delle scene

```js
import { Scena } from '../../lib/scena.mjs'

const s = new Scena(browser, 'demo', { cartella: 'progetti/mio-video/registrazioni' })
const p = await s.apri()                        // pagina Playwright, già pronta per la registrazione
await p.goto('http://localhost:3000')
await s.scrivi(p.getByLabel('Nome'), 'Giulia')  // clic, poi digitazione lettera per lettera
await s.clicca(p.getByRole('button', { name: 'Invia' }))
await s.attesa(() => p.getByText('Fatto').waitFor())   // tempo morto: il montaggio lo taglia
s.segna('risultato')                            // momento da usare nella regia
await s.scorri(600)
await s.chiudi()                                // → demo.webm + demo.tagli.json
```

`Scena` registra a 1920×1080 con la pagina ingrandita (`zoom: 1.5`, regolabile): l'interfaccia ha le proporzioni di uno schermo da 1280, ma il testo resta nitido. Il cursore è disegnato nella pagina, perché quello vero non viene ripreso.

Se una scena deve far scrivere qualcosa a un modello, per esempio un utente simulato, `lib/llm.mjs` ha un client per endpoint compatibili con OpenAI:

```js
import { creaChat } from '../../lib/llm.mjs'
const chat = creaChat({ url: process.env.LLM_BASE_URL, chiave: process.env.LLM_API_KEY })
const risposta = await chat('nome-modello', [{ role: 'user', content: 'Ciao' }])
```

### Regia e versioni

`progetto.mjs`; i valori omessi prendono quelli di `CONFIG_PREDEFINITA` in `monta/monta.mjs`:

```js
export default {
  nome: 'mio-video',
  registrazioni: 'registrazioni',
  titoli: { pagina: 'titoli.html', parametri: { logo: 'file:///percorso/logo.svg' } },
  regia: {
    demo: {
      fineVoce: true,                                     // la scena finisce con la voce
      pezzi: [
        { da: 0, a: 'risultato', velocita: 4 },           // avanti veloce fino al segno
        { da: 'risultato', a: 'fine', velocita: 1 },
      ],
    },
  },
  versioni: {
    completa: {},
    breve: { escludi: ['03-dettagli'] },
    simpatica: { intermezzi: true },
  },
  intermezzi: 'foto/intermezzi.json',
  musica: { volume: 0.22 },                               // 0 = niente musica
}
```

**Intermezzi.** Sono foto a tutto schermo con una didascalia e uno zoom lento, inserite dopo una battuta; alla fine c'è un cartello con i crediti delle foto. Si descrivono in un JSON:

```json
{
  "crediti": { "titolo": "Foto", "nota": "Da Wikimedia Commons; ritagliate, con didascalie aggiunte." },
  "foto": [
    { "id": "gattino", "foto": "gattino.jpg", "dopo": "00-titolo",
      "testo": "I gattini servono esclusivamente allo scopo di non farvi chiudere il video.",
      "autore": "Nome Cognome", "licenza": "CC BY 2.5", "pagina": "https://commons.wikimedia.org/wiki/File:…" }
  ]
}
```

Conviene usare foto con licenza CC0 o CC BY, che chiedono solo l'attribuzione: autore e licenza finiscono in piccolo sulla foto e nei crediti. Le CC BY-SA obbligherebbero a distribuire il video con la stessa licenza.

### Voce

`voce.env`:

```bash
VOCE=serena      # alias: paola, serena, riccardo; oppure una voce Piper qualsiasi, es. en_US-lessac-medium
TONO=0           # semitoni: -2 = un po' più bassa (stessa velocità, stesso timbro)
LENTEZZA=1.08    # >1 = più lenta
```

L'elenco delle voci è su [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices). `genera.sh` rigenera solo le battute cambiate. Per usare la propria voce, basta mettere un file per battuta in `<progetto>/voce/wav/<ID>.wav`: ha la precedenza su Piper.

## Struttura

```
lib/scena.mjs       registrazione di una scena
lib/llm.mjs         client per endpoint OpenAI-compatible
lib/util.mjs        utilità (file .env, attese, percorsi)
voce/genera.sh      voce con Piper (+ genera.py)
monta/monta.mjs     motore di montaggio
monta/musica.py     musica di sottofondo generata
progetti/_modello/  progetto vuoto da copiare
progetti/<nome>/    i tuoi video (fuori dal repository)
```

I progetti in `progetti/`, tranne `_modello`, sono esclusi da git: hanno registrazioni, dati e video pesanti, e spesso informazioni da non pubblicare. Ognuno può avere il suo repository.

## Licenza

[GPL-3.0-or-later](LICENSE). I video prodotti sono tuoi: la licenza riguarda il codice di Ned Wood, non quello che ci giri. Fai attenzione alle licenze di ciò che ci metti dentro (foto, loghi, voci registrate). Le voci di Piper hanno ciascuna la sua licenza, indicata nella sua scheda.
