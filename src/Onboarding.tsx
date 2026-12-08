import { useState } from 'react'
import { LEVELS, type Level, type Profile } from './store'

const LANGS = ['Urdu', 'Hindi', 'Punjabi', 'Bengali', 'Arabic', 'Persian', 'Turkish', 'Spanish', 'Portuguese', 'Indonesian']
const LEVEL_HINT: Record<Level, string> = {
  A1: 'Beginner: a few words',
  A2: 'Basic: simple sentences',
  B1: 'Intermediate: everyday talk',
  B2: 'Upper-intermediate: most topics',
  C1: 'Advanced: fluent, some mistakes',
  C2: 'Near native',
  test: "Not sure: Aria will find out",
}
const GOALS = ['Daily conversation', 'Job interview', 'Study / exams', 'Travel', 'Work & business', 'Confidence speaking']
const MINUTES = [5, 10, 20]

const chip = (on: boolean) => `rounded-full px-4 py-2 text-sm ${on ? 'bg-emerald-600 text-white' : 'bg-white/10 hover:bg-white/20'}`

/** One question per screen. Returns a new profile; nothing leaves the device. */
export default function Onboarding({ onDone, onCancel }: { onDone(p: Profile): void; onCancel?: () => void }) {
  const [step, setStep] = useState(0)
  const [p, setP] = useState({ name: '', age: '', nativeLang: '', level: '' as Level | '', goal: '', dailyMin: 10 })
  const set = (k: keyof typeof p) => (v: string | number) => setP((x) => ({ ...x, [k]: v }))

  const steps = [
    {
      q: "What's your name?",
      ok: p.name.trim().length > 0,
      body: <input autoFocus value={p.name} onChange={(e) => set('name')(e.target.value)} placeholder="Your name" aria-label="Your name" className="w-full rounded-lg bg-white/10 px-4 py-3 text-lg outline-none focus:ring-2 ring-emerald-500" />,
    },
    {
      q: `How old are you, ${p.name.trim() || 'friend'}?`,
      ok: Number(p.age) >= 4 && Number(p.age) <= 100,
      body: <input autoFocus type="number" inputMode="numeric" min={4} max={100} value={p.age} onChange={(e) => set('age')(e.target.value)} placeholder="Age" aria-label="Age" className="w-full rounded-lg bg-white/10 px-4 py-3 text-lg outline-none focus:ring-2 ring-emerald-500" />,
    },
    {
      q: 'What is your native language?',
      ok: p.nativeLang.trim().length > 0,
      body: (
        <div className="flex flex-wrap gap-2">
          {LANGS.map((l) => (
            <button type="button" key={l} onClick={() => set('nativeLang')(l)} className={chip(p.nativeLang === l)}>{l}</button>
          ))}
          <input value={LANGS.includes(p.nativeLang) ? '' : p.nativeLang} onChange={(e) => set('nativeLang')(e.target.value)} placeholder="Other…" aria-label="Other native language" className="w-32 rounded-full bg-white/10 px-4 py-2 text-sm outline-none" />
        </div>
      ),
    },
    {
      q: 'How good is your English now?',
      ok: p.level !== '',
      body: (
        <div className="grid gap-2">
          {([...LEVELS, 'test'] as Level[]).map((l) => (
            <button type="button" key={l} onClick={() => set('level')(l)} className={`${chip(p.level === l)} flex justify-between rounded-lg text-left`}>
              <b>{l === 'test' ? 'Test me' : l}</b>
              <span className="opacity-80">{LEVEL_HINT[l]}</span>
            </button>
          ))}
        </div>
      ),
    },
    {
      q: 'Why do you want to learn English?',
      ok: p.goal !== '',
      body: (
        <div className="flex flex-wrap gap-2">
          {GOALS.map((g) => (
            <button type="button" key={g} onClick={() => set('goal')(g)} className={chip(p.goal === g)}>{g}</button>
          ))}
        </div>
      ),
    },
    {
      q: 'How many minutes a day?',
      ok: true,
      body: (
        <div className="flex gap-2">
          {MINUTES.map((m) => (
            <button type="button" key={m} onClick={() => set('dailyMin')(m)} className={chip(p.dailyMin === m)}>{m} min</button>
          ))}
        </div>
      ),
    },
  ]
  const s = steps[step]
  const last = step === steps.length - 1

  function next() {
    if (!s.ok) return
    if (!last) return setStep(step + 1)
    onDone({
      id: crypto.randomUUID(),
      name: p.name.trim(),
      age: Number(p.age),
      nativeLang: p.nativeLang.trim(),
      level: p.level as Level,
      goal: p.goal,
      dailyMin: p.dailyMin,
      created: Date.now(),
    })
  }

  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end bg-black/50 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm">
      <form onSubmit={(e) => (e.preventDefault(), next())} className="space-y-5 rounded-2xl bg-slate-900/90 p-5">
        <div className="flex items-center justify-between text-xs opacity-70">
          <span>Bolo AI · step {step + 1} of {steps.length}</span>
          {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
        </div>
        <div className="h-1 overflow-hidden rounded bg-white/10">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
        </div>
        <h2 className="text-xl font-semibold">{s.q}</h2>
        {s.body}
        <div className="flex gap-3">
          {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="rounded-full bg-white/10 px-5 py-3">Back</button>}
          <button type="submit" disabled={!s.ok} className="flex-1 rounded-full bg-emerald-600 py-3 font-semibold disabled:opacity-40">
            {last ? "Let's start" : 'Next'}
          </button>
        </div>
      </form>
    </div>
  )
}
