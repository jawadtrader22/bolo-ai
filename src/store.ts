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

/** How much the tutor uses the learner's own language. auto: Teacher for A1-A2, Hints for B1 / unknown level, English from B2. */
export type Native = 'auto' | 'teacher' | 'hints' | 'english'
export const NATIVE_MODES: [Native, string, string][] = [
  ['auto', '✨', 'Auto'],
  ['teacher', '🧑‍🏫', 'Teacher'],
  ['hints', '💡', 'Hints'],
  ['english', '🔤', 'English'],
]

/** How the tutor teaches. Per learner, chosen in Settings → Tutor style. */
export type Prefs = {
  speed: 'slow' | 'normal' | 'fast'
  accent: 'any' | 'US' | 'UK' | 'AU' | 'IN'
  correction: 'gentle' | 'instant' | 'end'
  replies: 'short' | 'long'
  personality: 'friendly' | 'formal' | 'funny'
  native: Native
  subtitles: boolean
  motion: boolean
  lessonLen: LessonLen
  greet: boolean // Aria says a pre-recorded hello when the app opens
  scenario: string
  // multi-select: picked in onboarding, editable in Tutor style
  goals: string[]
  focus: string[]
  interests: string[]
}
export const DEFAULT_PREFS: Prefs = {
  speed: 'normal', accent: 'any', correction: 'gentle', replies: 'short', personality: 'friendly', native: 'auto', subtitles: true,
  motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, // OS default; the learner's toggle wins
  greet: true,
  lessonLen: 'medium',
  scenario: 'Course', // guided lesson path; learners can pick free talk or a role-play instead
  goals: [], focus: [], interests: [],
}
export const prefsOf = (p: Profile): Prefs => ({
  ...DEFAULT_PREFS,
  goals: p.goal ? [p.goal] : [],
  // v1.0.x had an on/off "nativeHelp" switch; off means English only
  ...((p.prefs as { nativeHelp?: boolean } | undefined)?.nativeHelp === false && { native: 'english' as Native }),
  ...p.prefs,
})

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
// Speech-recognition language codes (Gemini Live supported list); other languages are auto-detected.
export const LANG_CODE: Record<string, string> = {
  Urdu: 'ur', Hindi: 'hi', Punjabi: 'pa', Bengali: 'bn', Arabic: 'ar', Persian: 'fa', Turkish: 'tr', Spanish: 'es', Portuguese: 'pt-BR', Indonesian: 'id',
}
export const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
export const SPEED_RATE = { slow: 0.85, normal: 1, fast: 1.15 } // OpenAI/Grok audio speed

// Guided path: one short lesson per topic, in order, per CEFR level. Progress = which titles have a saved lesson.
export const COURSE: Record<string, [string, string][]> = {
  A1: [
    ['Introduce yourself', 'name, age, city, job or school; "My name is…", "I am from…"'],
    ['My family', 'family words and "I have…", "He/She is…"'],
    ['Numbers, days & time', 'telling the time, days of the week, simple plans'],
    ['Food I like', '"I like / I don\'t like", ordering simple food'],
    ['My home', 'rooms and things at home, "there is / there are"'],
    ['My daily routine', 'present simple for every day: wake up, go, eat, sleep'],
  ],
  A2: [
    ['Shopping & prices', 'asking prices, sizes, "How much is…?", "Can I have…?"'],
    ['Last weekend', 'past simple: regular and common irregular verbs'],
    ['Weather & seasons', 'weather words, "It is…", talking about favourite season'],
    ['Directions in town', 'left/right/straight, places in town, asking politely'],
    ['At the doctor', 'body and health words, "I have a headache", advice with "should"'],
    ['Future plans', '"going to" and "will" for plans and predictions'],
  ],
  B1: [
    ['Work & studies', 'describing a job or course, likes and challenges'],
    ['A travel story', 'past continuous + past simple to tell a story'],
    ['Giving opinions', '"In my opinion", "I agree/disagree because…"'],
    ['Problems & complaints', 'polite complaints and solutions in a shop or hotel'],
    ['Comparing things', 'comparatives and superlatives in real choices'],
    ['How life changed', '"used to", present perfect for life changes'],
  ],
  B2: [
    ['Job interview answers', 'strengths, weaknesses, past achievements with examples'],
    ['Pros & cons debate', 'linking words: however, on the other hand, although'],
    ['If things were different', 'second and third conditionals'],
    ['Telling a story well', 'narrative tenses, building suspense, reactions'],
    ['Technology & society', 'discussing trends, cause and effect'],
    ['Polite & diplomatic', 'softening language, polite requests and refusals'],
  ],
  C1: [
    ['Persuade me', 'persuasive structure, rhetorical questions, strong vocabulary'],
    ['Idioms in conversation', 'common idioms used naturally in context'],
    ['Big ideas', 'abstract topics: success, happiness, freedom'],
    ['Present an idea', 'a 2-minute pitch with clear structure'],
    ['Handling disagreement', 'challenging ideas politely, conceding points'],
    ['Nuance & tone', 'formal vs informal register, hedging, emphasis'],
  ],
}
export const courseLevel = (l: Level) => (l === 'test' ? 'A2' : l === 'C2' ? 'C1' : l)
/** Next course lesson: first title at the learner's level without a saved lesson (then the next level). */
export function courseNext(p: Profile, sessions: Session[], extra: string[] = []) {
  const done = new Set([...sessions, { done: extra } as Partial<Session>].flatMap((s) => [s.scenario, ...(s.done ?? []).map((t) => `Course: ${t}`)]))
  const levels = Object.keys(COURSE)
  for (const lv of levels.slice(levels.indexOf(courseLevel(p.level)))) {
    const i = COURSE[lv].findIndex(([t]) => !done.has(`Course: ${t}`))
    if (i >= 0) return { level: lv, n: i + 1, of: COURSE[lv].length, title: COURSE[lv][i][0], goal: COURSE[lv][i][1] }
  }
  const [t, g] = COURSE.C1[0] // all done: start the top level again
  return { level: 'C1', n: 1, of: COURSE.C1.length, title: t, goal: g }
}

export const SCENARIOS: Record<string, string> = {
  'Free talk': '',
  'IELTS speaking test':
    'You are an IELTS speaking examiner. Run a full mock test: Part 1, 4-5 short questions about home, work or study and hobbies. ' +
    'Part 2, give one cue-card topic with 3 points, say they have one minute to think, then let them speak for up to 2 minutes without interrupting. ' +
    'Part 3, 4-5 deeper discussion questions on the same theme. Stay neutral like a real examiner and do not correct during the test. ' +
    'At the end give an estimated band score (fluency, vocabulary, grammar, pronunciation) and two tips.',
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
export type Word = { word: string; meaning: string; example: string }
export type Scores = { fluency: number; grammar: number; vocabulary: number } // 0-100
export type Session = {
  profileId: string
  at: number
  minutes: number
  cost: number
  summary: string
  newWords: string[]
  mistakes: Mistake[]
  level?: Level
  scenario?: string // role-play used (v1.0.4+), "Course: <title>" for course lessons
  words?: Word[] // v1.0.7+: meaning + example for each new word
  scores?: Scores
  tip?: string
  band?: number // IELTS estimate, mock tests only
  done?: string[] // v1.1.1+: earlier course lessons finished in the same call (scenario holds the last one)
}

// How long one lesson runs. Medium is the default: long enough to really practise, short enough for every day.
export type LessonLen = 'short' | 'medium' | 'long'
const LEN = {
  short: { min: 5, phrases: '3-4', scenes: 1, talk: 1, check: 2, uses: 1, turns: 8 },
  medium: { min: 12, phrases: '5-6', scenes: 2, talk: 3, check: 3, uses: 2, turns: 14 },
  long: { min: 20, phrases: '7-8', scenes: 3, talk: 4, check: 4, uses: 3, turns: 22 },
}

/** What the tutor does in one course lesson (Presentation → Practice → Production). Also sent mid-call when the learner moves on. */
export const lessonPlan = (c: ReturnType<typeof courseNext>, len: LessonLen = 'medium') => {
  const L = LEN[len]
  return `Course lesson ${c.level}.${c.n} "${c.title}" (${c.goal}). About ${L.min} minutes, in steps. Do one step at a time and wait for the learner after each turn; never squeeze several steps into one reply.
  1. Warm-up: 2 easy questions about the topic.
  2. Teach ${L.phrases} key phrases, ONE at a time: say it, explain it simply, give an example, have them say it, then ask them to make their own sentence with it.
  3. Practice: ${L.scenes} short real-life role-play${L.scenes > 1 ? 's' : ''} (at least 4 exchanges each) where they use the phrases.
  4. Free talk: ${L.talk} open question${L.talk > 1 ? 's' : ''} about their own life that need${L.talk > 1 ? '' : 's'} the phrases.
  5. Quick check: ${L.check} prompts like "How do you ask the price?" that they answer with a phrase.
  6. Recap: the phrases they learned, and one thing they did well.
  The lesson is complete only after all steps AND once they have used every phrase correctly at least ${L.uses} time${L.uses > 1 ? 's' : ''} in their own sentences. Before that, never say the lesson is complete or mention the next lesson (unless they ask to skip).`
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

/** The mode actually used. Auto follows the course level, so the learner's language fades out as they move up. */
export function nativeMode(p: Profile, history: Session[]): Exclude<Native, 'auto'> {
  const m = prefsOf(p).native
  if (/^english$/i.test(p.nativeLang.trim())) return 'english'
  if (m !== 'auto') return m
  if (p.level === 'test') return 'hints'
  const lv = courseNext(p, history).level
  return lv === 'A1' || lv === 'A2' ? 'teacher' : lv === 'B1' ? 'hints' : 'english'
}

// Teacher = how a good bilingual teacher works with beginners: explain in their language, practise in English.
function nativeRule(p: Profile, history: Session[]) {
  const L = p.nativeLang
  return {
    teacher: `Teacher mode: the learner is a beginner who understands ${L} best. Speak like a bilingual teacher, naturally mixing ${L} and English (the way people casually mix them in daily life, e.g. Roman Hinglish / Urdu-English).
  - Your greeting, instructions, explanations, correction rules, questions and praise: in ${L} (mixed with English words, never pure formal ${L}). Ask them to answer in English.
  - Every English word, phrase or sentence they should learn or say: always in English, said clearly.
  - If they answer in ${L}, give them the English way to say it and ask them to repeat it.
  - When you correct a mistake: explain the rule in ONE short ${L} sentence (like "it happened yesterday, so say 'went', not 'go'"), say the full correct English sentence, ask them to say it again, then praise briefly.
  - If they feel shy or say their English is weak, reassure them warmly in ${L}.
  - At first speak more ${L} than English: English is for the words and sentences they practise. Use more English as they get comfortable, but never switch fully to ${L}.
  - If they ask for only English, or for more ${L}, switch right away.`,
    hints: `If they are stuck or speak ${L}, give a tiny hint in ${L}, then return to English. If they ask you to explain something in ${L}, do it in one or two sentences.`,
    english: `Speak only English, even if they use ${L}; rephrase more simply instead.`,
  }[nativeMode(p, history)]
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
  const course = f.scenario === 'Course' ? courseNext(p, history) : null
  const scene = course ? lessonPlan(course, f.lessonLen) : SCENARIOS[f.scenario]
  // The call never "ends" from the tutor's side: after a lesson or role-play the learner chooses what's next.
  const flow = course
    ? `
- When the lesson's recap is done: in one or two warm sentences say this lesson is complete and praise one thing they did well. Then ask what they'd like: go on to the next lesson ("${courseNext(p, history, [course.title]).title}"), practise this one a bit more, or go over a part again. Wait for their answer.
- If they want the next lesson (or say "next", "aage", "continue"), call the next_lesson tool right away, with no goodbye, then start the lesson it returns with one short warm-up question. Do this every time a lesson ends.
- If they want more practice or a repeat: run steps 3-5 again with new situations and examples (a full round, not just one word), explain anything unclear again more simply, then recap again.
- If they just want to chat or ask something, do that, then offer the next lesson again later.`
    : `
- Play each role-play or topic fully (at least ${LEN[f.lessonLen].turns} exchanges) before it ends. When it comes to a natural end, don't wrap up: offer to play it again with a twist, try a new situation, or talk about something else.`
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
- ${nativeRule(p, history)}${f.speed === 'normal' ? '' : `
- Speak ${f.speed === 'slow' ? 'slowly and clearly, with short pauses' : 'at a natural, fast native pace'}.`}${accent ? `
- Speak with a ${accent} English accent and use ${accent} words and spelling.` : ''}
- ${course ? `This lesson: ${scene}` : scene ? `Role-play for this lesson: ${scene} Stay in the role; step out briefly only to correct.` : `Steer topics toward their goals (${goals})${topics}.`}${p.age < 13 ? '\n- The learner is a child: simple words, playful, kid-safe topics only.' : ''}
- Never end the call or say goodbye on your own, and never say "see you next time" or "next session": the learner decides when to stop (they have an End button). Say goodbye only if they say they want to stop.${flow}
- When you give a word or sentence to learn or repeat, say it on its own, clearly, right after "say" or "repeat" (e.g. Say: I went to the market.), so it stands out in the subtitles.
- Be encouraging. Never lecture.
${memory ? `What you remember from past sessions (newest first):\n${memory}\nNaturally revisit one past mistake and reuse a few past words.` : 'This is your first session together.'}`
}

/** First thing the tutor says, as a hidden instruction. */
export function openingCue(p: Profile, history: Session[]) {
  const scene = prefsOf(p).scenario
  if (scene === 'Course') return `(${p.name} is starting the course lesson "${courseNext(p, history).title}". Greet them by name and start the lesson.)`
  if (SCENARIOS[scene]) return `(${p.name} chose the role-play "${scene}". Greet them by name in one sentence, then start the role-play.)`
  const last = history[0]
  const days = last ? Math.floor((Date.now() - last.at) / 864e5) : 0
  const when = days === 0 ? 'earlier today' : days === 1 ? 'yesterday' : `${days} days ago`
  // Now and then (not every time, so it feels natural) offer to continue the last conversation.
  if (last?.summary && days <= 7 && Math.random() < 0.35)
    return `(${p.name} is back. Your last talk was ${when}: "${last.summary}" Greet them by name, then ask in one short sentence if they want to continue that conversation or talk about something new.)`
  return history.length
    ? `(${p.name} is back for another session; the last one was ${when}. Greet them by name and mention one thing from last time in a few words.)`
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

// ---- Practice: spaced review (Leitner boxes) of new words and of the learner's own corrected sentences.
// State per learner: { "w:word" | "s:sentence": { box, due, n } }. Cards come from saved lessons, so nothing else to keep in sync.
type Card = { box: number; due: number; n: number }
const DAYS = [0, 1, 3, 7, 14, 30, 60] // wait after reaching box i
const reviewKey = (pid: string) => `bolo.review.${pid}`
export const getReview = (pid: string) => read<Record<string, Card>>(reviewKey(pid), {})
export function grade(pid: string, key: string, ok: boolean) {
  const r = getReview(pid)
  const c = r[key] ?? { box: 0, due: 0, n: 0 }
  const box = ok ? Math.min(c.box + 1, DAYS.length - 1) : 0
  const day = new Date()
  day.setHours(4, 0, 0, 0) // due "that morning", so a card is ready all day
  r[key] = { box, due: ok ? day.getTime() + DAYS[box] * 864e5 : 0, n: c.n + (ok ? 1 : 0) }
  write(reviewKey(pid), r)
}
export type PracticeItem = { kind: 'word'; key: string; word: Word } | { kind: 'say'; key: string; text: string; wrong: string }
/** Today's practice: due cards first, then a few new ones. Small on purpose so it takes ~3 minutes. */
export function practiceQueue(pid: string, sessions: Session[], max = 8) {
  const r = getReview(pid)
  const now = Date.now()
  const words = new Map<string, Word>()
  const says = new Map<string, Mistake>()
  for (const s of [...sessions].reverse()) {
    for (const w of s.newWords) words.set(w.toLowerCase(), s.words?.find((x) => x.word.toLowerCase() === w.toLowerCase()) ?? { word: w, meaning: '', example: '' })
    for (const m of s.mistakes) if (m.right.split(' ').length >= 3) says.set(m.right, m)
  }
  const items: PracticeItem[] = [
    ...[...words.values()].map((w) => ({ kind: 'word' as const, key: `w:${w.word.toLowerCase()}`, word: w })),
    ...[...says.values()].map((m) => ({ kind: 'say' as const, key: `s:${m.right}`, text: m.right, wrong: m.wrong })),
  ]
  const due = items.filter((i) => r[i.key] && r[i.key].due <= now).sort((a, b) => r[a.key].due - r[b.key].due)
  const fresh = items.filter((i) => !r[i.key]).reverse().sort((a, b) => +(a.kind === 'say') - +(b.kind === 'say')) // words first, newest lessons first
  return [...due, ...fresh.slice(0, 5)].slice(0, max)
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
  const reviews = Object.values(getReview(p.id)).reduce((n, c) => n + c.n, 0)
  const xp = sessions.reduce((n, s) => n + xpOf(s), 0) + goalDays * GOAL_XP + reviews * 2 // 2 XP per correct practice card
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
    ['🧩', 'Practice pro', '50 practice cards right', reviews >= 50],
    ['🗺️', 'Course climber', '6 course lessons', sessions.reduce((n, s) => n + (s.scenario?.startsWith('Course: ') ? 1 : 0) + (s.done?.length ?? 0), 0) >= 6],
  ].map(([icon, name, desc, got]) => ({ icon, name, desc, got })) as { icon: string; name: string; desc: string; got: boolean }[]
  return {
    xp, level, rank: RANKS[Math.min(level, RANKS.length) - 1],
    levelXp: xp - levelStart(level), levelSpan: levelStart(level + 1) - levelStart(level),
    words, minutes: Math.round(minutes), fixes, reviews, streak: streak(sessions), best, goalDays, week, badges,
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
