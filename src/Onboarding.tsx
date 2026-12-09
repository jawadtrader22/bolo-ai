import { useEffect, useRef, useState } from 'react'
import { useBack } from './back'
import { FOCUS, GOALS, INTERESTS, LEVELS, importBackup, toggle, type Level, type Profile } from './store'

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
const MINUTES = [5, 10, 20]

const chip = (on: boolean) => `rounded-full px-4 py-2 text-sm ${on ? 'bg-emerald-600 text-white' : 'bg-white/10 hover:bg-white/20'}`

/** Multi-select chips (✓ on picked ones). Shared with Tutor style. */
export function Chips({ all, picked, onToggle, small }: { all: string[]; picked: string[]; onToggle(v: string): void; small?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {all.map((v) => {
        const on = picked.includes(v)
        return (
          <button
            type="button"
            key={v}
            aria-pressed={on}
            onClick={() => onToggle(v)}
            className={`${chip(on)} ${small ? '!px-3 !py-1 text-xs' : ''} transition-colors`}
          >
            {on && '✓ '}
            {v}
          </button>
        )
      })}
    </div>
  )
}

/** One question per screen. Returns a new profile; nothing leaves the device. */
// onSay events: "q:<step>" question, "lang:<name>" / "level:<A1..test>" / "min:<n>" a choice, "pick" a multi-select chip.
type Props = { onDone(p: Profile): void; onCancel?: () => void; onRestore?: () => void; onSay?: (ev: string) => void }
export default function Onboarding({ onDone, onCancel, onRestore, onSay }: Props) {
  const [step, setStep] = useState(0)
  const picks = useRef(0) // chip reactions this step: only the first two, so she doesn't chatter
  useEffect(() => {
    picks.current = 0
    onSay?.(`q:${step}`) // Aria asks each question out loud
  }, [step])
  const react = (ev: string) => onSay?.(ev)
  const chipPicked = (list: string[], v: string) => !list.includes(v) && picks.current++ < 2 && react('pick')
  useBack(step > 0, () => setStep((n) => n - 1)) // phone back = previous question
  const [p, setP] = useState({ name: '', age: '', nativeLang: '', level: '' as Level | '', dailyMin: 10 })
  const [goals, setGoals] = useState<string[]>([])
  const [focus, setFocus] = useState<string[]>([])
  const [interests, setInterests] = useState<string[]>([])
  const set = (k: keyof typeof p) => (v: string | number) => setP((x) => ({ ...x, [k]: v }))
  const hint = <p className="-mt-3 text-xs opacity-60">Pick all that apply</p>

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
            <button type="button" key={l} onClick={() => (p.nativeLang !== l && react(`lang:${l}`), set('nativeLang')(l))} className={chip(p.nativeLang === l)}>{l}</button>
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
            <button type="button" key={l} onClick={() => (p.level !== l && react(`level:${l}`), set('level')(l))} className={`${chip(p.level === l)} flex justify-between rounded-lg text-left`}>
              <b>{l === 'test' ? 'Test me' : l}</b>
              <span className="opacity-80">{LEVEL_HINT[l]}</span>
            </button>
          ))}
        </div>
      ),
    },
    {
      q: 'Why do you want to learn English?',
      ok: goals.length > 0,
      body: <>{hint}<Chips all={GOALS} picked={goals} onToggle={(v) => (chipPicked(goals, v), setGoals((x) => toggle(x, v)))} /></>,
    },
    {
      q: 'What should Aria help you with most?',
      ok: true,
      optional: focus.length === 0,
      body: <>{hint}<Chips all={Object.keys(FOCUS)} picked={focus} onToggle={(v) => (chipPicked(focus, v), setFocus((x) => toggle(x, v)))} /></>,
    },
    {
      q: 'What do you like talking about?',
      ok: true,
      optional: interests.length === 0,
      body: <>{hint}<Chips all={INTERESTS} picked={interests} onToggle={(v) => (chipPicked(interests, v), setInterests((x) => toggle(x, v)))} /></>,
    },
    {
      q: 'How many minutes a day?',
      ok: true,
      body: (
        <div className="flex gap-2">
          {MINUTES.map((m) => (
            <button type="button" key={m} onClick={() => (p.dailyMin !== m && react(`min:${m}`), set('dailyMin')(m))} className={chip(p.dailyMin === m)}>{m} min</button>
          ))}
        </div>
      ),
    },
  ] as { q: string; ok: boolean; optional?: boolean; body: React.ReactNode }[]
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
      dailyMin: p.dailyMin,
      created: Date.now(),
      prefs: { goals, focus, interests },
    })
  }

  return (
    <div className="absolute inset-0 z-10 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/40 to-transparent p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <form onSubmit={(e) => (e.preventDefault(), next())} className="space-y-5 rounded-2xl bg-slate-900/90 p-5">
        <div className="flex items-center justify-between text-xs opacity-70">
          <span>Bolo AI · step {step + 1} of {steps.length}</span>
          {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
          {/* first run: bring learners + lessons over from another phone or the old app id */}
          {!onCancel && onRestore && step === 0 && (
            <button
              type="button"
              className="underline"
              onClick={() => {
                const t = prompt('Paste your Bolo AI backup (old app: ⋮ → Backup & restore → Copy backup).')
                if (!t) return
                try {
                  importBackup(t)
                  onRestore()
                } catch (e) {
                  alert('Restore failed: ' + (e as Error).message)
                }
              }}
            >
              Have a backup? Restore
            </button>
          )}
        </div>
        <div className="h-1 overflow-hidden rounded bg-white/10">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
        </div>
        <h2 className="text-xl font-semibold">{s.q}</h2>
        {s.body}
        <div className="flex gap-3">
          {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="rounded-full bg-white/10 px-5 py-3">Back</button>}
          <button type="submit" disabled={!s.ok} className="flex-1 rounded-full bg-emerald-600 py-3 font-semibold disabled:opacity-40">
            {last ? "Let's start" : s.optional ? 'Skip' : 'Next'}
          </button>
        </div>
      </form>
    </div>
  )
}
