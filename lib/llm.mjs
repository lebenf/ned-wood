// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Lorenzo Benfenati
// Minimal client for an OpenAI-compatible endpoint (vLLM, Ollama /v1, hosted providers…),
// for text generated while recording: a simulated user, a chatbot to compare with, and so on.
import { sleep } from './util.mjs'

// createChat({ url, key, name }) → chat(model, messages, { maxTokens, temperature }) → text
export function createChat({ url, key, name = 'LLM' }) {
  return async function chat(model, messages, { maxTokens = 800, temperature = 0.7 } = {}) {
    if (!url || !key) throw new Error(`${name}: missing url or key`)
    const body = { model, messages, max_tokens: maxTokens, temperature, reasoning_effort: 'none' }
    for (let attempt = 0; attempt < 4; attempt++) {
      const res = await fetch(`${url.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (res.status === 400 && 'reasoning_effort' in body) {
        delete body.reasoning_effort // some models always reason and reject "none"
        continue
      }
      if (res.status === 429 || res.status >= 500) {
        await sleep(2000 * 2 ** attempt)
        continue
      }
      if (!res.ok) throw new Error(`${name} ${res.status}: ${(await res.text()).slice(0, 300)}`)
      const data = await res.json()
      const text = data.choices?.[0]?.message?.content ?? ''
      return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
    }
    throw new Error(`${name} is not answering`)
  }
}
