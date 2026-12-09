import { GoogleGenAI, Modality, Type, type LiveServerMessage, type UsageMetadata } from '@google/genai'

// USD per 1M tokens, from ai.google.dev/gemini-api/docs/pricing (Live audio, Dec 2026).
// ponytail: hardcoded; Phase 5 moves prices to editable settings.
const PRICE = { textIn: 0.75, audioIn: 3, out: 12 }

export function usageCost(u: UsageMetadata) {
  // Each message bills the whole context for that turn. promptTokensDetails don't always add up to
  // promptTokenCount; price the unlabeled rest at the audio rate so the estimate errs high, not low.
  const audioIn = u.promptTokensDetails?.find((d) => d.modality === 'AUDIO')?.tokenCount ?? 0
  const textIn = u.promptTokensDetails?.find((d) => d.modality === 'TEXT')?.tokenCount ?? 0
  const otherIn = Math.max(0, (u.promptTokenCount ?? 0) - audioIn - textIn)
  const out = (u.responseTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)
  return (textIn * PRICE.textIn + (audioIn + otherIn) * PRICE.audioIn + out * PRICE.out) / 1e6
}

// The SDK's models.list() omits Live models, so read the REST list directly.
export async function listLiveModels(apiKey: string) {
  const out: string[] = []
  let page = ''
  do {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&pageToken=${page}`, {
      headers: { 'x-goog-api-key': apiKey },
    })
    const j = await r.json()
    if (!r.ok) throw new Error(j.error?.message ?? r.statusText)
    for (const m of j.models ?? []) {
      const id = m.name.replace('models/', '')
      // live models that aren't for conversation
      if (m.supportedGenerationMethods?.includes('bidiGenerateContent') && !/transcribe|translate|robotics/.test(id)) out.push(id)
    }
    page = j.nextPageToken ?? ''
  } while (page)
  return out
}

/** Newest plain "gemini-X-live" model, e.g. gemini-4-live over gemini-3.8-live. */
export function defaultLiveModel(ids: string[]) {
  const v = (id: string) => Number(/^gemini-([\d.]+)-live$/.exec(id)?.[1] ?? 0)
  return [...ids].sort((a, b) => v(b) - v(a))[0] ?? ''
}

export type CallEvents = {
  onAudio(pcm: ArrayBuffer, sampleRate: number): void
  onInterrupted(): void
  onTurnComplete(): void
  onUserText(t: string): void
  onModelText(t: string): void
  onCost(usd: number): void // cost of this turn
  onError(msg: string): void
  onClose(reason: string): void
  onTool?(name: string): Record<string, unknown> // the model called a tool; return its result
}

// Course calls: lets the tutor move to the next lesson without the learner hanging up.
export const NEXT_LESSON = {
  name: 'next_lesson',
  description: 'Move on to the next course lesson in this same call. Call it as soon as the learner agrees to go on. Returns the new lesson plan to start right away.',
}
export const toolResult = (ev: CallEvents, name: string) => ev.onTool?.(name) ?? { error: `unknown tool ${name}` }

const toB64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)))
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer

export const GEMINI_VOICES = ['Aoede', 'Kore', 'Leda', 'Zephyr', 'Puck', 'Charon']
export const GEMINI_RATE = 16000 // mic PCM rate Gemini expects

export async function connectGemini(opt: { apiKey: string; model: string; voice: string; system: string; lessonTool?: boolean; langs?: string[] }, ev: CallEvents) {
  // SDK 3.8 defaults Live to v1, which the server rejects; v1beta works.
  const ai = new GoogleGenAI({ apiKey: opt.apiKey, httpOptions: { apiVersion: 'v1beta' } })
  const session = await ai.live.connect({
    model: opt.model,
    config: {
      responseModalities: [Modality.AUDIO],
      systemInstruction: opt.system,
      // Hint the learner's languages so e.g. Urdu speech is written in Urdu script, not Hindi
      inputAudioTranscription: opt.langs?.length ? { languageCodes: opt.langs } : {},
      outputAudioTranscription: {},
      // Every turn re-bills the whole context; cap it so long calls don't get pricier each turn.
      contextWindowCompression: { triggerTokens: '16000', slidingWindow: { targetTokens: '8000' } },
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: opt.voice } } },
      ...(opt.lessonTool && { tools: [{ functionDeclarations: [NEXT_LESSON] }] }),
    },
    callbacks: {
      onmessage(m: LiveServerMessage) {
        const c = m.serverContent
        if (c?.interrupted) ev.onInterrupted()
        for (const p of c?.modelTurn?.parts ?? []) {
          const d = p.inlineData
          if (d?.data && d.mimeType?.startsWith('audio/pcm')) {
            ev.onAudio(fromB64(d.data), Number(/rate=(\d+)/.exec(d.mimeType)?.[1] ?? 24000))
          }
        }
        if (c?.inputTranscription?.text) ev.onUserText(c.inputTranscription.text)
        if (c?.outputTranscription?.text) ev.onModelText(c.outputTranscription.text)
        if (c?.turnComplete) ev.onTurnComplete()
        if (m.usageMetadata) ev.onCost(usageCost(m.usageMetadata))
        if (m.toolCall?.functionCalls?.length)
          session.sendToolResponse({ functionResponses: m.toolCall.functionCalls.map((f) => ({ id: f.id, name: f.name, response: toolResult(ev, f.name ?? '') })) })
      },
      onerror: (e: ErrorEvent) => ev.onClose(e.message || 'error'),
      onclose: (e: CloseEvent) => ev.onClose(e.reason || 'closed'),
    },
  })
  return {
    sendAudio: (pcm: ArrayBuffer) => session.sendRealtimeInput({ audio: { data: toB64(pcm), mimeType: 'audio/pcm;rate=16000' } }),
    sendText: (text: string) => session.sendRealtimeInput({ text }),
    micOff: () => session.sendRealtimeInput({ audioStreamEnd: true }),
    close: () => session.close(),
  }
}

// Cheap text model for the end-of-call summary (not the live voice model).
// ponytail: fixed model id, not in the cost meter (fractions of a cent); make it a setting if it disappears.
const SUMMARY_MODEL = 'gemini-3.5-flash-lite'

export type SessionNotes = {
  summary: string
  words: { word: string; meaning: string; example: string }[]
  mistakes: { wrong: string; right: string }[]
  level: string
  scores: { fluency: number; grammar: number; vocabulary: number }
  tip: string
  band: number
}

export const notesPrompt = (transcript: string, nativeLang: string, exam: boolean, teach = false) =>
  `Transcript of an English speaking lesson (Tutor = AI tutor, Learner = student):

${transcript}

Write notes for the tutor's memory and the learner's lesson report:
- summary: 1 sentence, what was talked about and how the learner did.
- words: useful English words or phrases the learner met or should learn (max 8). meaning: a very short simple-English meaning, then the ${nativeLang} translation (in ${nativeLang}'s own script) in brackets. example: one short natural sentence using it.
- mistakes: the learner's real grammar/word mistakes with the corrected form (max 5; empty if none).
- level: the learner's CEFR level judged from their own sentences (A1..C2).
- scores: 0-100 each, judged only from the learner's own sentences: fluency (length and flow of answers), grammar (accuracy), vocabulary (range).
- tip: one short, specific tip for next time${teach ? `, written in simple ${nativeLang} (in ${nativeLang}'s own script) with any English examples kept in English` : ''}.
- band: ${exam ? 'estimated IELTS speaking band 1-9 in steps of 0.5.' : '0 (not an exam).'}`

// Same shape for both schema dialects (Gemini Type enum vs JSON Schema strings).
export const notesSchema = (T: { obj: string; str: string; arr: string; num: string }, strict: boolean) => {
  const o = (properties: Record<string, unknown>) => ({ type: T.obj, properties, required: Object.keys(properties), ...(strict && { additionalProperties: false }) })
  return o({
    summary: { type: T.str },
    words: { type: T.arr, items: o({ word: { type: T.str }, meaning: { type: T.str }, example: { type: T.str } }) },
    mistakes: { type: T.arr, items: o({ wrong: { type: T.str }, right: { type: T.str } }) },
    level: { type: T.str, enum: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] },
    scores: o({ fluency: { type: T.num }, grammar: { type: T.num }, vocabulary: { type: T.num } }),
    tip: { type: T.str },
    band: { type: T.num },
  })
}

/** Turns the call transcript into short notes the tutor reads next time. */
export async function summarizeCall(apiKey: string, prompt: string): Promise<SessionNotes> {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta' } })
  const r = await ai.models.generateContent({
    model: SUMMARY_MODEL,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: notesSchema({ obj: Type.OBJECT, str: Type.STRING, arr: Type.ARRAY, num: Type.NUMBER }, false),
    },
  })
  return JSON.parse(r.text ?? '{}')
}

/** One-shot plain text answer from the cheap model (subtitle clean-up). */
export async function quickText(apiKey: string, prompt: string) {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta' } })
  return (await ai.models.generateContent({ model: SUMMARY_MODEL, contents: prompt })).text?.trim() ?? ''
}

// Speech-to-text writes Hindustani as Hindi or Roman letters; rewrite the learner's own words in their script.
export const SCRIPT_LANGS = ['Urdu', 'Hindi', 'Punjabi', 'Bengali', 'Arabic', 'Persian']
export const scriptPrompt = (text: string, lang: string) =>
  `A learner of English said this, mixing English and ${lang}. Speech-to-text wrote the ${lang} words in Latin letters (like "meri", "hai", "kya") or in another script. ` +
  `Rewrite it with every ${lang} word in ${lang} script${lang === 'Urdu' ? ' (Urdu Nastaliq letters as used in Pakistan, never Hindi/Devanagari)' : lang === 'Punjabi' ? ' (Shahmukhi if it sounds Pakistani, else Gurmukhi)' : ''}, ` +
  `and keep real English words (like "English", "market") in English letters. Do not translate, correct or add anything. If it is all English, return it unchanged. Output only the text.\n\n${text}`

export type SpeechScore = { overall: number; words: { word: string; score: number }[]; tip: string }

/** Pronunciation check: the learner's recording of one target sentence, scored word by word. Gemini key only. */
export async function scoreSpeech(apiKey: string, wavB64: string, target: string): Promise<SpeechScore> {
  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1beta' } })
  const r = await ai.models.generateContent({
    model: SUMMARY_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'audio/wav', data: wavB64 } },
          {
            text:
              `An English learner tried to say: "${target}". Listen to the recording and judge their pronunciation. ` +
              `words: every word of the target sentence in order, score 0-100 for how clearly and correctly it was said (0 if missing). ` +
              `overall: 0-100. tip: one short, friendly tip about the weakest sound or word. If the recording is silent or unrelated, give low scores and say so in the tip.`,
          },
        ],
      },
    ],
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          overall: { type: Type.NUMBER },
          words: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { word: { type: Type.STRING }, score: { type: Type.NUMBER } }, required: ['word', 'score'] } },
          tip: { type: Type.STRING },
        },
        required: ['overall', 'words', 'tip'],
      },
    },
  })
  return JSON.parse(r.text ?? '{}')
}
