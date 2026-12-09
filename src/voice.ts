// Aria's fixed lines (welcome, setup questions, reactions): pre-recorded once with tools/voice/gen.mjs, so they cost nothing.
import LINES from './voice-lines.json'

export type LineId = keyof typeof LINES
const IDS = Object.keys(LINES) as LineId[]
/** Caption text: the spoken line without its <short pause>/<laugh> tags. */
export const lineText = (id: LineId) => LINES[id][0].replace(/\s*<[^>]+>\s*/g, ' ').trim()
export const hasLine = (id: string): id is LineId => id in LINES

/** Random line among ids matching `test`, never the one played last time for this group (so she doesn't repeat herself). */
export function pick(group: string, test: (id: LineId) => boolean): LineId {
  const pool = IDS.filter(test)
  const k = `bolo.last.${group}`
  const options = pool.filter((id) => id !== localStorage.getItem(k))
  const id = options[Math.floor(Math.random() * options.length)] ?? pool[0]
  localStorage.setItem(k, id)
  return id
}

/** A different welcome each app start: time of day, "missed you" after a break. */
export function greetingId(lastLessonAt?: number): LineId {
  const h = new Date().getHours()
  const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'
  const away = lastLessonAt && Date.now() - lastLessonAt > 4 * 864e5
  return pick('greet', (k) => (away ? k.startsWith('back') : /^hi\d/.test(k) || k.startsWith(part)))
}

/** Setup events from Onboarding → which line to say. */
export function setupLine(ev: string): LineId | null {
  const [kind, v] = ev.split(':')
  if (kind === 'q') return pick(`q${v}`, (k) => new RegExp(`^q${v}[ab]$`).test(k))
  if (kind === 'pick') return pick('pick', (k) => k.startsWith('pick'))
  const id = `${kind}_${v}`
  return hasLine(id) ? id : null
}
