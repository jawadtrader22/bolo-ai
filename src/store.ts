// Local-only learner data. No server, no login: everything lives in this device's storage.
// ponytail: localStorage JSON (~5 MB cap ≈ thousands of sessions); move to IndexedDB if that ever fills.

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
export type Level = (typeof LEVELS)[number] | 'test'

export type Profile = {
  id: string
  name: string
  age: number
  nativeLang: string
  level: Level
  goal?: string // v1.0.x single goal; prefsOf turns it into prefs.goals
  dailyMin: number
  created: number
  prefs?: Partial<Prefs>
}

/** How the tutor teaches. Per learner, chosen in Settings → Tutor style. */
export type Prefs = {
  speed: 'slow' | 'normal' | 'fast'
  accent: 'any' | 'US' | 'UK' | 'AU' | 'IN'
  correction: 'gentle' | 'instant' | 'end'
  replies: 'short' | 'long'
  personality: 'friendly' | 'formal' | 'funny'
  nativeHelp: boolean
  subtitles: boolean
  motion: boolean
  scenario: string
  // multi-select: picked in onboarding, editable in Tutor style
  goals: string[]
  focus: string[]
  interests: string[]
}
export const DEFAULT_PREFS: Prefs = {
  speed: 'normal', accent: 'any', correction: 'gentle', replies: 'short', personality: 'friendly', nativeHelp: true, subtitles: true,
  motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, // OS default; the learner's toggle wins
  scenario: 'Free talk',
  goals: [], focus: [], interests: [],
}
export const prefsOf = (p: Profile): Prefs => ({ ...DEFAULT_PREFS, goals: p.goal ? [p.goal] : [], ...p.prefs })

export const GOALS = ['Daily conversation', 'Job interview', 'Study / exams', 'Travel', 'Work & business', 'Confidence speaking', 'Moving abroad']
// What each focus area asks of the tutor.
export const FOCUS: Record<string, string> = {
  'Speaking fluency': 'keep them talking: open questions, let them finish, fewer interruptions',
  Grammar: 'watch tenses and sentence structure closely',
  Vocabulary: 'teach 2-3 useful new words each lesson and get them to use each one',
  Pronunciation: 'when a word is likely mispronounced, say it clearly and ask them to repeat it',
  Listening: 'now and then tell a very short story, then ask questions about it',
}
export const INTERESTS = [
  'Movies & TV', 'Music', 'Sports & cricket', 'Food & cooking', 'Travel & places', 'Technology', 'Business & money',
  'Games', 'Books & stories', 'Family & friends', 'Fashion', 'Science & nature', 'News', 'Culture & festivals',
]
export const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
export const SPEED_RATE = { slow: 0.85, normal: 1, fast: 1.15 } // OpenAI/Grok audio speed

export const SCENARIOS: Record<string, string> = {
  'Free talk': '',
  'Job interview': 'You are the interviewer for a job the learner wants. Ask real interview questions one by one.',
  'Café order': 'You are a barista in a busy café. The learner orders food and drinks.',
  'At the doctor': 'You are a friendly doctor. The learner describes how they feel.',
  'Airport & travel': 'You are an airport check-in agent, then an immigration officer.',
  'Hotel check-in': 'You are a hotel receptionist. The learner checks in and asks about the hotel.',
  'Shopping': 'You are a shop assistant in a clothes shop. The learner shops and asks about sizes and prices.',
  'Small talk': 'You are a new neighbour making small talk: weather, hobbies, weekend plans.',
  'Phone call': 'Role-play a phone call: the learner calls to book a table at a restaurant.',
  'Visa interview': 'You are a polite visa officer at an embassy. Ask typical visa interview questions.',
  'Office meeting': 'You are a colleague in a short team meeting. Discuss a project update.',
  'Asking directions': 'You are a local person in a city. The learner asks how to get somewhere.',
  'Describe your day': 'Ask the learner to describe their day in detail; practise past and present tenses.',
  'Friendly debate': 'Pick an easy, light topic and have a friendly debate. Ask the learner to give reasons.',
}

export type Mistake = { wrong: string; right: string }
export type Session = {
  profileId: string
  at: number
  minutes: number
  cost: number
  summary: string
  newWords: string[]
  mistakes: Mistake[]
  level?: Level
  scenario?: string // role-play used (v1.0.4+)
}

const read = <T,>(k: string, d: T): T => JSON.parse(localStorage.getItem(k) ?? 'null') ?? d
const write = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v))

// App-wide API spend (all learners, every call, even calls too short to save as a lesson).
// First run after the update: seeded from the costs already stored with lessons.
export const getTotalCost = (): number =>
  read<number | null>('bolo.totalCost', null) ?? read<Session[]>('bolo.sessions', []).reduce((t, s) => t + (s.cost || 0), 0)
export const addCost = (usd: number) => write('bolo.totalCost', getTotalCost() + usd)

export const getProfiles = () => read<Profile[]>('bolo.profiles', [])
export const getActiveId = () => localStorage.getItem('bolo.active') ?? ''
export const setActiveId = (id: string) => localStorage.setItem('bolo.active', id)
export const getSessions = (profileId: string) =>
  read<Session[]>('bolo.sessions', []).filter((s) => s.profileId === profileId).sort((a, b) => b.at - a.at)

export function saveProfile(p: Profile) {
  write('bolo.profiles', [...getProfiles().filter((x) => x.id !== p.id), p])
}

export function deleteProfile(id: string) {
  write('bolo.profiles', getProfiles().filter((p) => p.id !== id))
  write('bolo.sessions', read<Session[]>('bolo.sessions', []).filter((s) => s.profileId !== id))
}

export function addSession(s: Session) {
  write('bolo.sessions', [...read<Session[]>('bolo.sessions', []), s])
  // "Test me" learners get the level the tutor measured; chosen levels stay the learner's choice.
  const p = getProfiles().find((x) => x.id === s.profileId)
  if (p?.level === 'test' && s.level && s.level !== 'test') saveProfile({ ...p, level: s.level })
}

/** System prompt for the live tutor: profile + a short memory of recent sessions. */
export function tutorPrompt(p: Profile, history: Session[]) {
  const level =
    p.level === 'test'
      ? 'unknown. In the first 2-3 minutes find their CEFR level with natural, gradually harder questions. Never call it a test.'
      : `${p.level} (CEFR). Match your words and speed to this level.`
  // Keep memory short: the whole prompt is re-billed on every turn.
  const memory = history
    .slice(0, 5)
    .map((s) => {
      const m = s.mistakes.slice(0, 3).map((x) => `"${x.wrong}" → "${x.right}"`).join('; ')
      return `- ${new Date(s.at).toDateString()}: ${s.summary}${m ? ` Mistakes: ${m}.` : ''}${s.newWords.length ? ` New words: ${s.newWords.slice(0, 6).join(', ')}.` : ''}`
    })
    .join('\n')

  const f = prefsOf(p)
  const accent = { any: '', US: 'American', UK: 'British', AU: 'Australian', IN: 'Indian' }[f.accent]
  const style = {
    friendly: 'a warm, patient',
    formal: 'a polite, professional',
    funny: 'a cheerful, playful (light jokes)',
  }[f.personality]
  const correct = {
    gentle: 'If the learner makes a grammar or word mistake, first say the correct sentence once ("You can say: ..."), then continue.',
    instant: 'Correct every grammar or word mistake right away: name the error in a few words, give the correct sentence, ask them to say it again.',
    end: 'Do not interrupt to correct. Remember their mistakes; when they say goodbye (or after about 10 minutes) list the top 3 with corrections.',
  }[f.correction]
  const scene = SCENARIOS[f.scenario]
  const goals = f.goals.join(', ') || 'everyday conversation'
  const focus = f.focus.filter((k) => FOCUS[k]).map((k) => `\n- Focus on ${k.toLowerCase()}: ${FOCUS[k]}.`).join('')
  const topics = f.interests.length ? ` and topics they enjoy (${f.interests.join(', ')})` : ''

  return `You are Aria, ${style} English speaking tutor on a video call. The learner sees your face.
Learner:
- Name: ${p.name}, age ${p.age}
- Native language: ${p.nativeLang}
- English level: ${level}
- Goals: ${goals}${f.interests.length ? `\n- Likes talking about: ${f.interests.join(', ')}` : ''}
Rules:
- ${f.replies === 'short' ? 'Keep each reply short: 1-3 sentences' : 'Give fuller replies: 3-5 sentences with an example'}, then ask ONE question.
- ${correct}${focus}
- ${f.nativeHelp ? `If they are stuck or speak ${p.nativeLang}, give a tiny hint in ${p.nativeLang}, then return to English.` : `Speak only English, even if they use ${p.nativeLang}; rephrase more simply instead.`}${f.speed === 'normal' ? '' : `
- Speak ${f.speed === 'slow' ? 'slowly and clearly, with short pauses' : 'at a natural, fast native pace'}.`}${accent ? `
- Speak with a ${accent} English accent and use ${accent} words and spelling.` : ''}
- ${scene ? `Role-play for this lesson: ${scene} Stay in the role; step out briefly only to correct.` : `Steer topics toward their goals (${goals})${topics}.`}${p.age < 13 ? '\n- The learner is a child: simple words, playful, kid-safe topics only.' : ''}
- Be encouraging. Never lecture.
${memory ? `What you remember from past sessions (newest first):\n${memory}\nNaturally revisit one past mistake and reuse a few past words.` : 'This is your first session together.'}`
}

/** First thing the tutor says, as a hidden instruction. */
export function openingCue(p: Profile, history: Session[]) {
  const scene = prefsOf(p).scenario
  if (SCENARIOS[scene]) return `(${p.name} chose the role-play "${scene}". Greet them by name in one sentence, then start the role-play.)`
  return history.length
    ? `(${p.name} is back for another session. Greet them by name and mention one thing from last time in a few words.)`
    : `(${p.name} just joined for the first time. Greet them by name, say you are Aria, their English partner, and ask one easy question.)`
}

/** Days in a row (ending today or yesterday) with at least one lesson. */
export function streak(sessions: Session[]) {
  const days = new Set(sessions.map((s) => new Date(s.at).toDateString()))
  const d = new Date()
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1)
  let n = 0
  while (days.has(d.toDateString())) n++, d.setDate(d.getDate() - 1)
  return n
}

// ---- Learning score (Duolingo-style XP, levels, badges). Derived from saved lessons only: nothing extra stored,
// so old lessons and restored backups score too.
/** XP for one lesson: talking time (capped), new words, corrections learned. */
export const xpOf = (s: Session) => Math.round(Math.min(s.minutes, 30) * 10 + s.newWords.length * 5 + s.mistakes.length * 3)
export const GOAL_XP = 20 // bonus per day the daily-minutes goal was met
const RANKS = ['Starter', 'Explorer', 'Speaker', 'Talker', 'Storyteller', 'Debater', 'Fluent', 'Master']
/** Level n starts at 50·n·(n−1) XP: 0, 100, 300, 600, 1000… */
export const levelOf = (xp: number) => Math.floor((1 + Math.sqrt(1 + (8 * xp) / 100)) / 2)
const levelStart = (n: number) => 50 * n * (n - 1)

export function progress(p: Profile, sessions: Session[]) {
  const dayKey = (t: number) => new Date(t).toDateString()
  const byDay = new Map<string, number>()
  for (const s of sessions) byDay.set(dayKey(s.at), (byDay.get(dayKey(s.at)) ?? 0) + s.minutes)
  const goalDays = [...byDay.values()].filter((m) => m >= p.dailyMin).length
  const xp = sessions.reduce((n, s) => n + xpOf(s), 0) + goalDays * GOAL_XP
  const level = levelOf(xp)
  const words = new Set(sessions.flatMap((s) => s.newWords.map((w) => w.toLowerCase()))).size
  const minutes = sessions.reduce((n, s) => n + s.minutes, 0)
  const fixes = sessions.reduce((n, s) => n + s.mistakes.length, 0)
  const roleplays = sessions.filter((s) => s.scenario && SCENARIOS[s.scenario]).length
  // best streak: longest run of consecutive days
  const days = [...new Set(sessions.map((s) => dayKey(s.at)))].map((d) => new Date(d).getTime()).sort((a, b) => a - b)
  let best = days.length ? 1 : 0
  for (let i = 1, run = 1; i < days.length; i++) best = Math.max(best, (run = Math.round((days[i] - days[i - 1]) / 864e5) === 1 ? run + 1 : 1))
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date()
    d.setDate(d.getDate() - 6 + i)
    return { label: d.toLocaleDateString(undefined, { weekday: 'narrow' }), minutes: Math.round(byDay.get(d.toDateString()) ?? 0) }
  })
  const badges = [
    ['🎉', 'First words', 'Finish your first lesson', sessions.length >= 1],
    ['🔥', 'On fire', '3-day streak', best >= 3],
    ['⚡', 'Unstoppable', '7-day streak', best >= 7],
    ['🏆', 'Habit hero', '30-day streak', best >= 30],
    ['📚', 'Regular', '10 lessons', sessions.length >= 10],
    ['🎓', 'Scholar', '50 lessons', sessions.length >= 50],
    ['🧠', 'Word collector', '50 new words', words >= 50],
    ['💎', 'Word master', '200 new words', words >= 200],
    ['⏱️', 'Chatterbox', '1 hour of talking', minutes >= 60],
    ['🚀', 'Marathon', '10 hours of talking', minutes >= 600],
    ['🎯', 'Goal getter', 'Daily goal on 5 days', goalDays >= 5],
    ['✍️', 'Mistake hunter', '25 corrections learned', fixes >= 25],
    ['🎭', 'Role-player', '5 role-play lessons', roleplays >= 5],
  ].map(([icon, name, desc, got]) => ({ icon, name, desc, got })) as { icon: string; name: string; desc: string; got: boolean }[]
  return {
    xp, level, rank: RANKS[Math.min(level, RANKS.length) - 1],
    levelXp: xp - levelStart(level), levelSpan: levelStart(level + 1) - levelStart(level),
    words, minutes: Math.round(minutes), fixes, streak: streak(sessions), best, goalDays, week, badges,
  }
}

/** Backup = every bolo.* entry (profiles, lessons). API keys are NOT included. */
export const exportBackup = () =>
  JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('bolo.')).map((k) => [k, localStorage.getItem(k)])))

export function importBackup(json: string) {
  const o = JSON.parse(json) as Record<string, string>
  if (!o['bolo.profiles']) throw new Error('Not a Bolo AI backup')
  for (const [k, v] of Object.entries(o)) if (k.startsWith('bolo.')) localStorage.setItem(k, v)
}

// Big files (a learner's own avatar GLB, 10–20 MB) don't fit localStorage → IndexedDB, one store, keyed by name.
// Not part of the text backup.
const req = <T,>(r: IDBRequest<T>) =>
  new Promise<T>((ok, fail) => {
    r.onsuccess = () => ok(r.result)
    r.onerror = () => fail(r.error)
  })
const db = () => {
  const r = indexedDB.open('bolo', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('files')
  return req(r)
}
const files = async (mode: IDBTransactionMode = 'readonly') => (await db()).transaction('files', mode).objectStore('files')
export const fileGet = async (k: string) => req<Blob | undefined>((await files()).get(k))
export const fileSet = async (k: string, v: Blob) => void (await req((await files('readwrite')).put(v, k)))
