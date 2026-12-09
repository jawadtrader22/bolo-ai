// Checks every recorded line: transcribes public/voice/<id>.ogg and compares it with the text in src/voice-lines.json,
// so a clip that says extra words (e.g. a style instruction read aloud) or drops some gets caught before release.
// Usage: node tools/voice/check.mjs   (reads VITE_GEMINI_API_KEY from .env.development.local)
import { readFileSync } from 'node:fs'

const key = /VITE_GEMINI_API_KEY=(.*)/.exec(readFileSync('.env.development.local', 'utf8'))[1].trim()
const lines = JSON.parse(readFileSync('src/voice-lines.json', 'utf8'))
const words = (t) => t.replace(/<[^>]+>/g, ' ').toLowerCase().replace(/[^a-z' ]/g, ' ').split(/\s+/).filter(Boolean)

let bad = 0
for (const [id, [text]] of Object.entries(lines)) {
  const audio = readFileSync(`public/voice/${id}.ogg`).toString('base64')
  let j
  for (;;) {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ inlineData: { mimeType: 'audio/ogg', data: audio } }, { text: 'Transcribe this speech exactly. Output only the spoken words.' }] }],
      }),
    })
    j = await r.json()
    if (r.status !== 429) break
    await new Promise((ok) => setTimeout(ok, 20000))
  }
  const heard = words(j.candidates?.[0]?.content?.parts?.[0]?.text ?? '')
  const want = words(text)
  const extra = heard.filter((w) => !want.includes(w))
  const missing = want.filter((w) => !heard.includes(w))
  // ponytail: bag-of-words compare; spelling variants (practise/practice) count as 1 extra + 1 missing, hence the slack
  if (extra.length > 2 || missing.length > 2) {
    bad++
    console.log(`✗ ${id}\n  want:  ${want.join(' ')}\n  heard: ${heard.join(' ')}`)
  } else console.log(`✓ ${id}`)
}
console.log(bad ? `${bad} clip(s) to regenerate (delete them and re-run gen.mjs)` : 'all clips match')
process.exit(bad ? 1 : 0)
