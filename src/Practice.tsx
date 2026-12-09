import { useState } from 'react'
import { grade, practiceQueue, type PracticeItem, type Profile, type Session } from './store'
import { scoreSpeech, type SpeechScore } from './gemini'
import { recordOnce } from './mic'
import { useBack } from './back'

type Props = { profile: Profile; sessions: Session[]; geminiKey: string; onClose(): void }

const speak = (t: string) => {
  speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(t)
  u.lang = 'en-US'
  u.rate = 0.9
  speechSynthesis.speak(u)
}
const canSpeak = 'speechSynthesis' in window
const tone = (n: number) => (n >= 80 ? 'text-emerald-400' : n >= 50 ? 'text-amber-300' : 'text-red-400')

/** Daily practice: flip cards for new words + "say it right" for the learner's own corrected sentences. One item at a time. */
export default function Practice({ profile, sessions, geminiKey, onClose }: Props) {
  useBack(true, onClose)
  const [queue, setQueue] = useState(() => practiceQueue(profile.id, sessions))
  const [i, setI] = useState(0)
  const [right, setRight] = useState(0)
  const item = queue[i]

  function next(ok: boolean) {
    grade(profile.id, item.key, ok)
    if (ok) setRight((n) => n + 1)
    else if (!queue.slice(i + 1).some((q) => q.key === item.key)) setQueue((q) => [...q, item]) // "Again": once more at the end
    setI((n) => n + 1)
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-950/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <header className="flex items-center gap-3 px-3 py-3">
        <button onClick={onClose} aria-label="Close practice" className="grid size-10 place-items-center rounded-full text-xl hover:bg-white/10">✕</button>
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(Math.min(i, queue.length) / Math.max(queue.length, 1)) * 100}%` }} />
        </div>
        <span className="w-12 text-right text-xs opacity-60">{Math.min(i + 1, queue.length)}/{queue.length}</span>
      </header>

      <div className="flex flex-1 flex-col justify-center gap-4 overflow-y-auto p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {!item ? (
          <div className="text-center">
            <p className="text-5xl">🎉</p>
            <p className="mt-3 text-xl font-semibold">{queue.length ? 'Practice done!' : 'Nothing to practise yet'}</p>
            <p className="mt-1 text-sm opacity-70">
              {queue.length ? `+${right * 2} XP · come back tomorrow for the next cards.` : 'Have a lesson with Aria first. New words and your corrections show up here.'}
            </p>
            <button onClick={onClose} className="mt-6 rounded-full bg-emerald-600 px-8 py-3 font-semibold">Done</button>
          </div>
        ) : item.kind === 'word' ? (
          <WordCard key={`${item.key}${i}`} item={item} onGrade={next} />
        ) : (
          <SayCard key={`${item.key}${i}`} item={item} geminiKey={geminiKey} onGrade={next} onSkip={() => setI((n) => n + 1)} />
        )}
      </div>
    </div>
  )
}

function WordCard({ item, onGrade }: { item: Extract<PracticeItem, { kind: 'word' }>; onGrade(ok: boolean): void }) {
  const [open, setOpen] = useState(false)
  const w = item.word
  return (
    <>
      <p className="text-center text-xs uppercase tracking-wider opacity-50">Do you know this word?</p>
      <button onClick={() => setOpen(true)} className="min-h-56 rounded-3xl bg-gradient-to-br from-emerald-600/30 to-violet-600/30 p-6 text-center ring-1 ring-white/10">
        <p className="text-3xl font-semibold">{w.word}</p>
        {open ? (
          <div className="mt-4 space-y-2 text-sm">
            <p>{w.meaning || 'Say a sentence with it out loud.'}</p>
            {w.example && <p className="italic opacity-80">“{w.example}”</p>}
          </div>
        ) : (
          <p className="mt-4 text-sm opacity-60">Think of the meaning, then tap to check</p>
        )}
      </button>
      {canSpeak && (
        <button onClick={() => speak(w.example || w.word)} className="mx-auto rounded-full bg-white/10 px-4 py-2 text-sm">🔊 Hear it</button>
      )}
      {open && (
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => onGrade(false)} className="rounded-full bg-white/10 py-3 font-semibold">Not yet</button>
          <button onClick={() => onGrade(true)} className="rounded-full bg-emerald-600 py-3 font-semibold">I knew it ✓</button>
        </div>
      )}
    </>
  )
}

function SayCard({ item, geminiKey, onGrade, onSkip }: { item: Extract<PracticeItem, { kind: 'say' }>; geminiKey: string; onGrade(ok: boolean): void; onSkip(): void }) {
  const [state, setState] = useState<'ready' | 'listening' | 'checking'>('ready')
  const [res, setRes] = useState<SpeechScore | null>(null)
  const [err, setErr] = useState('')

  async function record() {
    setErr('')
    setRes(null)
    try {
      setState('listening')
      const rec = await recordOnce()
      if (rec.seconds < 0.4) throw new Error("I didn't hear anything. Tap the mic and speak.")
      setState('checking')
      setRes(await scoreSpeech(geminiKey, rec.b64, item.text))
    } catch (e) {
      setErr((e as Error).message)
    }
    setState('ready')
  }

  return (
    <>
      <p className="text-center text-xs uppercase tracking-wider opacity-50">Say it right</p>
      <div className="rounded-3xl bg-gradient-to-br from-sky-600/30 to-emerald-600/30 p-6 text-center ring-1 ring-white/10">
        <p className="text-xs opacity-60">
          You said: <s>{item.wrong}</s>
        </p>
        <p className="mt-3 text-2xl font-semibold leading-snug">
          {res
            ? res.words.map((w, k) => (
                <span key={k} className={tone(w.score)}>
                  {w.word}{' '}
                </span>
              ))
            : item.text}
        </p>
        {res && (
          <p className="mt-3 text-sm">
            <b className={tone(res.overall)}>{Math.round(res.overall)}%</b> · {res.tip}
          </p>
        )}
      </div>
      {err && <p className="text-center text-sm text-red-300">{err}</p>}
      <div className="flex items-center justify-center gap-3">
        {canSpeak && <button onClick={() => speak(item.text)} className="rounded-full bg-white/10 px-4 py-3 text-sm">🔊 Hear it</button>}
        {geminiKey && (
          <button
            onClick={record}
            disabled={state !== 'ready'}
            className={`rounded-full px-6 py-3 font-semibold ${state === 'listening' ? 'animate-pulse bg-red-600' : 'bg-violet-600'} disabled:opacity-80`}
          >
            {state === 'listening' ? '🎙️ Listening…' : state === 'checking' ? 'Checking…' : res ? '🎤 Try again' : '🎤 Tap & say it'}
          </button>
        )}
      </div>
      {!geminiKey && <p className="text-center text-xs opacity-60">Say it out loud 3 times. (Add a free Gemini key to get a pronunciation score.)</p>}
      {res || !geminiKey ? (
        <button onClick={() => onGrade(!res || res.overall >= 70)} className="rounded-full bg-emerald-600 py-3 font-semibold">
          Next ›
        </button>
      ) : (
        state === 'ready' && <button onClick={onSkip} className="mx-auto text-xs opacity-60 underline">Can't speak now? Skip</button>
      )}
    </>
  )
}
