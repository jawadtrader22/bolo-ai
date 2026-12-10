import { useState } from 'react'
import { xpOf, type Session } from './store'
import { getRemind } from './native'
import { SharePreview, type Card } from './ShareCard'
import { useBack } from './back'

type Props = { s: Session; name: string; onClose(): void; onPractice(): void; onRemind(): Promise<boolean> }

/** Shown once after each saved lesson: what went well, what to fix, words learned. */
export default function Report({ s, name, onClose, onPractice, onRemind }: Props) {
  useBack(true, onClose)
  const [askRemind, setAskRemind] = useState(() => !getRemind() && !localStorage.getItem('bolo.remindAsked'))
  const noRemind = () => (localStorage.setItem('bolo.remindAsked', '1'), setAskRemind(false))
  const scores = s.scores && Object.entries(s.scores)
  const title = s.scenario?.startsWith('Course: ') ? [...(s.done ?? []), s.scenario.slice(8)].join(' → ') : s.scenario
  const [card, setCard] = useState<Card | null>(null)
  const lessonCard = (): Card => ({
    kicker: 'LESSON COMPLETE',
    title: title && title !== 'Free talk' ? title : 'English speaking practice',
    sub: `${name}${s.level && s.level !== 'test' ? ` · English ${s.level}` : ''}`,
    hero: { value: `+${xpOf(s)}`, label: 'XP earned' },
    hero2: s.band ? { value: s.band.toFixed(1), label: 'IELTS speaking band (est.)' } : undefined,
    stats: [
      ['⏱️', String(Math.max(1, Math.round(s.minutes))), 'Minutes spoken'],
      ['🧠', String(s.newWords.length), 'New words'],
      ['✅', String(s.mistakes.length), 'Mistakes fixed'],
    ],
    bars: s.scores && Object.entries(s.scores).map(([k, v]) => [k[0].toUpperCase() + k.slice(1), v]),
  })

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-40 flex items-end bg-black/60 backdrop-blur-sm sm:items-center sm:justify-center">
      <div className="max-h-[92dvh] w-full space-y-4 overflow-y-auto rounded-t-3xl bg-slate-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm shadow-2xl ring-1 ring-white/10 sm:max-w-md sm:rounded-3xl">
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <p className="text-xl font-semibold">Lesson complete 🎉</p>
            <p className="text-xs opacity-60">
              {title && title !== 'Free talk' ? `${title} · ` : ''}
              {Math.max(1, Math.round(s.minutes))} min
            </p>
          </div>
          <span className="rounded-full bg-amber-400/20 px-3 py-1 font-semibold text-amber-200">+{xpOf(s)} XP</span>
        </div>

        {!!s.band && (
          <div className="rounded-2xl bg-gradient-to-br from-violet-600/40 to-sky-600/40 p-4 text-center">
            <p className="text-xs uppercase tracking-wider opacity-70">Estimated IELTS speaking band</p>
            <p className="text-4xl font-bold">{s.band.toFixed(1)}</p>
          </div>
        )}

        {scores && (
          <div className="space-y-2">
            {scores.map(([k, v]) => (
              <div key={k} className="flex items-center gap-3">
                <span className="w-20 capitalize opacity-80">{k}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                  <div className={`h-full ${v >= 70 ? 'bg-emerald-500' : v >= 45 ? 'bg-amber-400' : 'bg-red-500'}`} style={{ width: `${Math.max(4, Math.min(100, v))}%` }} />
                </div>
                <span className="w-8 text-right font-mono text-xs">{Math.round(v)}</span>
              </div>
            ))}
          </div>
        )}

        {s.tip && <p className="rounded-xl bg-emerald-500/10 p-3 text-emerald-100">💡 {s.tip}</p>}

        {s.mistakes.length > 0 && (
          <div>
            <p className="mb-1 text-xs uppercase tracking-wider opacity-50">Fix these</p>
            <ul className="space-y-1">
              {s.mistakes.map((m, i) => (
                <li key={i}>
                  <s className="opacity-60">{m.wrong}</s> → <b className="text-emerald-300">{m.right}</b>
                </li>
              ))}
            </ul>
          </div>
        )}

        {s.newWords.length > 0 && (
          <div>
            <p className="mb-1 text-xs uppercase tracking-wider opacity-50">New words</p>
            <ul className="space-y-1">
              {(s.words ?? s.newWords.map((word) => ({ word, meaning: '' }))).map((w) => (
                <li key={w.word}>
                  <b>{w.word}</b>
                  {w.meaning && <span className="opacity-70"> — {w.meaning}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {askRemind && (
          <div className="flex items-center gap-2 rounded-xl bg-white/5 p-3">
            <span className="flex-1">🔔 Remind me to practise every day?</span>
            <button onClick={noRemind} className="px-2 text-xs opacity-60">No</button>
            <button onClick={async () => (await onRemind()) && noRemind()} className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold">Yes, 8 PM</button>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={() => setCard(lessonCard())}
            className="rounded-full bg-white/10 py-2.5"
          >
            Share
          </button>
          {s.newWords.length + s.mistakes.length > 0 ? (
            <button onClick={onPractice} className="rounded-full bg-violet-600 py-2.5 font-semibold">Practise</button>
          ) : (
            <span />
          )}
          <button onClick={onClose} className="rounded-full bg-emerald-600 py-2.5 font-semibold">Done</button>
        </div>
        {card && <SharePreview card={card} onClose={() => setCard(null)} />}
      </div>
    </div>
  )
}
