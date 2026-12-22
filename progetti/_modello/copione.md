# Titolo del video — copione

Una sezione per scena. Il testo nei blocchi `voce` viene letto da `voce/genera.sh`, usato per i sottotitoli e,
con il suo ID, collega la battuta alle immagini:
- se `titoli.html` ha un cartello con lo stesso ID, si vede il cartello;
- altrimenti si usa la registrazione `<registrazioni>/<ID senza numero>.webm` (es. `01-demo` → `demo.webm`).

### Pronuncia

```pronuncia
Playwright = plèirait
```

## 00 · Titolo

```voce 00-titolo
Titolo del video.
```

## 01 · Demo

```voce 01-demo
Qui si vede l'applicazione in funzione.
```
