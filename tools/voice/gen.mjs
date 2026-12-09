// Builds Aria's fixed voice lines (welcome, setup) once, so the app can play them with no API cost.
// Lines: src/voice-lines.json, id → [spoken text with <short pause>/<laugh> tags, delivery style].
// Usage: node tools/voice/gen.mjs   (reads VITE_GEMINI_API_KEY from .env.development.local, needs ffmpeg)
// Output: public/voice/<id>.ogg (Opus 24 kHz mono). Re-run after editing src/voice-lines.json; existing files are kept.
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const key = /VITE_GEMINI_API_KEY=(.*)/.exec(readFileSync('.env.development.local', 'utf8'))[1].trim()
const lines = JSON.parse(readFileSync('src/voice-lines.json', 'utf8'))
const MODEL = process.env.TTS_MODEL || 'gemini-3.8-flash-tts' // free tier: 100 requests/day; TTS_MODEL=gemini-3.8-flash-lite-tts has its own quota
// TTS pads ~3 s of silence at the end: cut both ends, keep a short tail.
export const TRIM = 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,apad=pad_dur=0.15'
const VOICE = 'Aoede' // = default Gemini Live voice, so Aria sounds the same

for (const [id, [text, style]] of Object.entries(lines)) {
  const out = `public/voice/${id}.ogg`
  if (existsSync(out)) continue
  let r
  for (;;) {
  r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      // Gemini 3.8 TTS speaks the text verbatim: delivery goes in speech_metadata.style, vocal events as <tags> in the text.
      contents: [{ parts: [{ text, speech_metadata: { style } }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } } },
    }),
  })
  if (r.status !== 429) break
  console.log('rate limited, waiting 45 s') // free tier: ~10 requests/minute
  await new Promise((ok) => setTimeout(ok, 45000))
  }
  const j = await r.json()
  if (!r.ok) throw new Error(`${id}: ${j.error?.message}`)
  const d = j.candidates[0].content.parts[0].inlineData
  writeFileSync('tmp.pcm', Buffer.from(d.data, 'base64'))
  // audio/wav comes with a header; raw audio/L16 / pcm doesn't
  const input = d.mimeType.includes('wav') ? [] : ['-f', 's16le', '-ar', /rate=(\d+)/.exec(d.mimeType)?.[1] ?? '24000', '-ac', '1']
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...input, '-i', 'tmp.pcm', '-af', TRIM, '-ar', '24000', '-ac', '1', '-c:a', 'libopus', '-b:a', '40k', out])
  console.log(id, d.mimeType)
}
if (existsSync('tmp.pcm')) unlinkSync('tmp.pcm')
