// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Lorenzo Benfenati
// Client minimo per un endpoint OpenAI-compatible (HostYourAI, vLLM, Ollama /v1…):
// serve per far scrivere testi durante le registrazioni (un utente simulato, un chatbot di confronto).
import { sleep } from './util.mjs'

// creaChat({ url, chiave, nome }) → chat(modello, messaggi, { maxTokens, temperatura }) → testo
export function creaChat({ url, chiave, nome = 'LLM' }) {
  return async function chat(modello, messaggi, { maxTokens = 800, temperatura = 0.7 } = {}) {
    if (!url || !chiave) throw new Error(`${nome}: url o chiave mancanti`)
    const corpo = { model: modello, messages: messaggi, max_tokens: maxTokens, temperature: temperatura, reasoning_effort: 'none' }
    for (let tentativo = 0; tentativo < 4; tentativo++) {
      const res = await fetch(`${url.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${chiave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      })
      if (res.status === 400 && 'reasoning_effort' in corpo) {
        delete corpo.reasoning_effort // alcuni modelli ragionano sempre e rifiutano "none"
        continue
      }
      if (res.status === 429 || res.status >= 500) {
        await sleep(2000 * 2 ** tentativo)
        continue
      }
      if (!res.ok) throw new Error(`${nome} ${res.status}: ${(await res.text()).slice(0, 300)}`)
      const dati = await res.json()
      const testo = dati.choices?.[0]?.message?.content ?? ''
      return testo.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
    }
    throw new Error(`${nome} non risponde`)
  }
}
