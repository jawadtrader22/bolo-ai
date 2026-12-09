// Subtitle highlights: what the tutor wants the learner to read, say or learn stands out.
// The live transcripts quote practice lines ("I went to the market") and often lead in with "say:" / "repeat:".
export type Mark = { t: string; k?: 'say' | 'word' } // say = sentence to repeat, word = word/short phrase to learn

const QUOTED = /“([^”\n]{1,160})(?:”|$)|"([^"\n]{1,160})(?:"|$)|‘([^’\n]{1,80})’|(?<![\p{L}\p{N}])'([^'\n]{1,80})'(?![\p{L}\p{N}])/gu
// "You can say: I went there." / "Repeat: …" / Roman Urdu-Hindi "bolo: …" with no quotes
const LEAD = /\b(?:say|repeat|try saying|bolo|boliye|kaho|kahiye)\s*:\s*([^.?!:"“'‘\n]{2,120}[.?!]?)/giu

const kind = (s: string): Mark['k'] => (s.trim().split(/\s+/).length <= 3 ? 'word' : 'say')

export function marks(text: string): Mark[] {
  const hits: { at: number; end: number; t: string }[] = []
  for (const m of text.matchAll(QUOTED)) {
    const t = (m[1] ?? m[2] ?? m[3] ?? m[4]).trim()
    if (t) hits.push({ at: m.index, end: m.index + m[0].length, t })
  }
  for (const m of text.matchAll(LEAD)) {
    const at = m.index + m[0].length - m[1].length
    if (!hits.some((h) => at < h.end && h.at < at + m[1].length)) hits.push({ at, end: at + m[1].length, t: m[1].trim() })
  }
  hits.sort((a, b) => a.at - b.at)
  const out: Mark[] = []
  let i = 0
  for (const h of hits) {
    if (h.at < i) continue
    if (h.at > i) out.push({ t: text.slice(i, h.at) })
    out.push({ t: h.t, k: kind(h.t) })
    i = h.end
  }
  if (i < text.length) out.push({ t: text.slice(i) })
  return out
}
