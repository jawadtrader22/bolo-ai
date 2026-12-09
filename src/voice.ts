// Aria's fixed lines (welcome, setup questions): pre-recorded once with tools/voice/gen.mjs, so they cost nothing.
import LINES from './voice-lines.json'

export type LineId = keyof typeof LINES
export const lineText = (id: LineId) => LINES[id]

/** A different welcome each app start: time of day, "missed you" after a break, never the same twice in a row. */
export function greetingId(lastLessonAt?: number): LineId {
  const h = new Date().getHours()
  const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'
  const away = lastLessonAt && Date.now() - lastLessonAt > 4 * 864e5
  const pool = (Object.keys(LINES) as LineId[]).filter((k) => (away ? k.startsWith('back') : /^hi\d/.test(k) || k.startsWith(part)))
  const last = localStorage.getItem('bolo.lastGreet')
  const options = pool.filter((k) => k !== last)
  const id = options[Math.floor(Math.random() * options.length)] ?? pool[0]
  localStorage.setItem('bolo.lastGreet', id)
  return id
}
