// OpenAI Realtime + xAI Grok Voice: same event protocol over a browser WebSocket, BYOK.
import { Capacitor, CapacitorHttp } from '@capacitor/core'
import { NEXT_LESSON, notesSchema, toolResult, type CallEvents, type SessionNotes } from './gemini'

export type RtProvider = 'openai' | 'grok'

// USD per 1M tokens, from developers.openai.com model pages (Dec 2026).
const OPENAI_PRICE = {
  full: { textIn: 4, textCached: 0.4, audioIn: 32, audioCached: 0.4, textOut: 24, audioOut: 64 },
  mini: { textIn: 0.6, textCached: 0.06, audioIn: 10, audioCached: 0.3, textOut: 2.4, audioOut: 20 },
}
// ponytail: Grok voice is billed per connected minute; flat estimate, check docs.x.ai pricing if it changes.
const GROK_PER_MIN = 0.05

type RtUsage = {
  input_token_details?: { text_tokens?: number; audio_tokens?: number; cached_tokens_details?: { text_tokens?: number; audio_tokens?: number } }
  output_token_details?: { text_tokens?: number; audio_tokens?: number }
}

export function openaiCost(model: string, u: RtUsage) {
  const p = /mini/.test(model) ? OPENAI_PRICE.mini : OPENAI_PRICE.full
  const i = u.input_token_details ?? {}
  const c = i.cached_tokens_details ?? {}
  const o = u.output_token_details ?? {}
  const textC = c.text_tokens ?? 0
  const audioC = c.audio_tokens ?? 0
  return (
    ((i.text_tokens ?? 0) - textC) * p.textIn + textC * p.textCached +
    ((i.audio_tokens ?? 0) - audioC) * p.audioIn + audioC * p.audioCached +
    (o.text_tokens ?? 0) * p.textOut + (o.audio_tokens ?? 0) * p.audioOut
  ) / 1e6
}

export const RT_VOICES: Record<RtProvider, string[]> = {
  openai: ['marin', 'cedar', 'coral', 'shimmer', 'sage', 'alloy', 'ash', 'ballad', 'echo', 'verse'],
  grok: ['eve', 'ara', 'sal', 'rex', 'leo'],
}

export async function listRtModels(provider: RtProvider, apiKey: string) {
  if (provider === 'grok') return ['grok-voice-latest', 'grok-voice-3.0', 'grok-voice-2.0'] // voice models aren't in /v1/models
  const r = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${apiKey}` } })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error?.message ?? r.statusText)
  const ids: string[] = j.data.map((m: { id: string }) => m.id).filter((id: string) => /^gpt-realtime(-[\d.]+)?(-mini)?$/.test(id))
  // cheapest good default first: newest mini, then newest full
  const v = (id: string) => Number(/realtime-([\d.]+)/.exec(id)?.[1] ?? 1) + (/mini/.test(id) ? 100 : 0)
  return ids.sort((a, b) => v(b) - v(a))
}

const toB64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer

export const RT_RATE = 24000 // mic + speaker PCM rate for both providers

export async function connectRealtime(
  opt: { provider: RtProvider; apiKey: string; model: string; voice: string; system: string; speed: number; lessonTool?: boolean; native?: string },
  ev: CallEvents,
) {
  let ws: WebSocket
  if (opt.provider === 'openai') {
    // Browser WebSockets can't set headers; OpenAI accepts the key as a subprotocol (fine for BYOK on the user's own device).
    ws = new WebSocket(`wss://api.openai.com/v1/realtime?model=${encodeURIComponent(opt.model)}`, [
      'realtime',
      `openai-insecure-api-key.${opt.apiKey}`,
    ])
  } else {
    // xAI: trade the key for a short-lived client secret, pass it as a subprotocol.
    // In the APK use native HTTP (no CORS); in a browser plain fetch.
    const req = { url: 'https://api.x.ai/v1/realtime/client_secrets', headers: { Authorization: `Bearer ${opt.apiKey}`, 'Content-Type': 'application/json' } }
    const body = { expires_after: { seconds: 300 } }
    const { status, data: j } = Capacitor.isNativePlatform()
      ? await CapacitorHttp.post({ ...req, data: body })
      : await fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, data: await r.json() }))
    if (status !== 200) throw new Error(j.error?.message ?? j.error ?? `HTTP ${status}`)
    ws = new WebSocket(`wss://api.x.ai/v1/realtime?model=${encodeURIComponent(opt.model)}`, [`xai-client-secret.${j.value}`])
  }

  const send = (o: object) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(o))
  const pcm = { type: 'audio/pcm', rate: RT_RATE }
  const vad = { type: 'server_vad', silence_duration_ms: 600 }
  let billedAt = Date.now()
  let toolAnswered = false // a tool result was added; ask for the spoken reply once the current response is done
  const tools = opt.lessonTool ? { tools: [{ type: 'function', ...NEXT_LESSON, parameters: { type: 'object', properties: {} } }], tool_choice: 'auto' } : {}

  await new Promise<void>((ok, fail) => {
    ws.onopen = () => {
      send({
        type: 'session.update',
        session:
          opt.provider === 'openai'
            ? {
                type: 'realtime',
                instructions: opt.system,
                ...tools,
                output_modalities: ['audio'],
                audio: {
                  input: { format: pcm, turn_detection: vad, transcription: { model: 'gpt-live-transcribe', ...(opt.native && { prompt: `English learner who sometimes speaks ${opt.native}. Write English in English and ${opt.native} in ${opt.native}'s own script (e.g. Urdu in Urdu script, never Hindi).` }) } },
                  output: { format: pcm, voice: opt.voice, speed: opt.speed },
                },
              }
            : {
                instructions: opt.system,
                ...tools,
                voice: opt.voice,
                turn_detection: vad,
                audio: { input: { format: pcm }, output: { format: pcm, speed: Math.max(0.7, opt.speed) } },
              },
      })
      ok()
    }
    ws.onerror = () => fail(new Error('Could not connect (check key / model)'))
  })

  ws.onmessage = (e) => {
    const m = JSON.parse(e.data)
    switch (m.type) {
      case 'response.output_audio.delta':
      case 'response.audio.delta':
        ev.onAudio(fromB64(m.delta), RT_RATE)
        break
      case 'response.output_audio_transcript.delta':
      case 'response.audio_transcript.delta':
        ev.onModelText(m.delta)
        break
      case 'conversation.item.input_audio_transcription.completed':
        if (m.transcript?.trim()) ev.onUserText(m.transcript.trim() + ' ')
        break
      case 'input_audio_buffer.speech_started':
        ev.onInterrupted() // server already cancels the response; stop local playback too
        break
      case 'response.function_call_arguments.done':
        send({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: m.call_id, output: JSON.stringify(toolResult(ev, m.name)) } })
        toolAnswered = true
        break
      case 'response.done':
        if (toolAnswered) (toolAnswered = false), send({ type: 'response.create' })
        ev.onTurnComplete()
        if (opt.provider === 'openai') ev.onCost(m.response?.usage ? openaiCost(opt.model, m.response.usage) : 0)
        else ev.onCost(((Date.now() - billedAt) / 60000) * GROK_PER_MIN), (billedAt = Date.now())
        break
      case 'error':
        ev.onError(m.error?.message ?? 'error')
        break
    }
  }
  ws.onclose = (e) => ev.onClose(e.reason || `closed (${e.code})`)

  return {
    sendAudio: (b: ArrayBuffer) => send({ type: 'input_audio_buffer.append', audio: toB64(b) }),
    sendText: (text: string) => {
      send({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } })
      send({ type: 'response.create' })
    },
    micOff: () => {}, // server VAD ends the turn on silence
    close: () => {
      ws.onclose = null
      ws.close()
    },
  }
}

const SUMMARY_MODEL: Record<RtProvider, string> = { openai: 'gpt-5.4-nano', grok: 'grok-4.3' }

/** One-shot plain text answer from the cheap chat model (subtitle clean-up). */
export async function quickTextRt(provider: RtProvider, apiKey: string, prompt: string) {
  const base = provider === 'openai' ? 'https://api.openai.com/v1' : 'https://api.x.ai/v1'
  const r = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: SUMMARY_MODEL[provider], messages: [{ role: 'user', content: prompt }] }),
  })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error?.message ?? r.statusText)
  return (j.choices[0].message.content as string).trim()
}

/** End-of-call notes via the provider's chat endpoint (OpenAI-compatible on both). */
export async function summarizeRt(provider: RtProvider, apiKey: string, prompt: string): Promise<SessionNotes> {
  const base = provider === 'openai' ? 'https://api.openai.com/v1' : 'https://api.x.ai/v1'
  const r = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: SUMMARY_MODEL[provider],
      messages: [{ role: 'user', content: prompt }],
      response_format: {
        type: 'json_schema',
        json_schema: {
          name: 'notes',
          strict: true,
          schema: notesSchema({ obj: 'object', str: 'string', arr: 'array', num: 'number' }, true),
        },
      },
    }),
  })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error?.message ?? r.statusText)
  return JSON.parse(j.choices[0].message.content)
}
