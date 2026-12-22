# Video title — script

One section per scene. The text in the `voice` blocks is read by `voice/generate.sh`, used for the subtitles
and, through its ID, tied to the pictures:
- if `titles.html` has a card with the same ID, the card is shown;
- otherwise the recording `<recordings>/<ID without the number>.webm` (e.g. `01-demo` → `demo.webm`).

### Pronunciation

Piper reads every word with the pronunciation of its language. Spell foreign words the way they
must sound: the replacement applies only to the voice, subtitles keep the normal spelling.

```pronunciation
Playwright = Play-wright
```

## 00 · Title

```voice 00-title
Video title.
```

## 01 · Demo

```voice 01-demo
Here the application is shown in action.
```
