import { useState } from 'react'
import { FOCUS, GOALS, INTERESTS, GOAL_XP, exportBackup, importBackup, prefsOf, progress, toggle, xpOf, type Prefs, type Profile, type Session } from './store'
import { Chips } from './Onboarding'
import UpdateCheck from './Update'
import { useBack } from './back'
import { getRemind, setRemind } from './native'
import { SharePreview, type Card } from './ShareCard'

type Props = {
  profile: Profile
  profiles: Profile[]
  sessions: Session[]
  ai: React.ReactNode // provider, keys, model, voice (state lives in App)
  avatar: React.ReactNode
  onClose(): void
  onPrefs(p: Prefs): void
  onSwitch(id: string): void
  onNew(): void
  onDelete(): void
  onRestore(): void
  remindCtx(): Parameters<typeof setRemind>[1]
  start?: Section // open straight at a section
}

const STYLE: [keyof Prefs, string, [string, string][]][] = [
  ['native', 'Teaching mode', [['auto', 'Auto (by level)'], ['teacher', 'Teacher: explains in my language'], ['hints', 'Hints when stuck'], ['english', 'English only']]],
  ['lessonLen', 'Lesson length', [['short', 'Short · ~5 min'], ['medium', 'Medium · ~12 min'], ['long', 'Long · ~20 min']]],
  ['speed', 'Speaking speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]],
  ['accent', 'Accent', [['any', 'Any'], ['US', 'American'], ['UK', 'British'], ['AU', 'Australian'], ['IN', 'Indian']]],
  ['correction', 'Corrections', [['gentle', 'Gentle'], ['instant', 'Every mistake'], ['end', 'At the end']]],
  ['replies', 'Reply length', [['short', 'Short'], ['long', 'Longer']]],
  ['personality', 'Tutor mood', [['friendly', 'Friendly'], ['formal', 'Formal'], ['funny', 'Funny']]],
]
const SECTIONS = [
  ['progress', '📊', 'Progress & rewards', 'Score, level, streak, badges'],
  ['history', '📜', 'Lesson history', 'Every lesson with notes'],
  ['style', '🎨', 'Tutor style', 'Speed, accent, goals, topics'],
  ['remind', '🔔', 'Daily reminder', 'Never lose your streak'],
  ['ai', '🔑', 'AI & API keys', 'Gemini, OpenAI, Grok'],
  ['avatar', '🧑', 'Tutor avatar', 'Pick or upload your own'],
  ['learners', '👥', 'Learners', 'Switch, add or remove'],
  ['backup', '💾', 'Backup & restore', 'Keep your lessons safe'],
  ['about', '⟳', 'Updates & about', `Version ${__APP_VERSION__}`],
] as const
type Section = (typeof SECTIONS)[number][0]

const card = 'rounded-2xl bg-white/5 p-4'
const sel = 'w-full rounded-lg bg-slate-900 px-2 py-2'

/** The ⋮ menu: everything that isn't "talk now" lives here. Full screen, one section at a time. */
export default function Menu(props: Props) {
  const [sec, setSec] = useState<Section | null>(props.start ?? null)
  useBack(true, props.onClose) // phone back: section → menu list → closed
  useBack(!!sec, () => setSec(null))
  const meta = SECTIONS.find((s) => s[0] === sec)
  const pr = progress(props.profile, props.sessions)

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-950/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl animate-[slide_.25s_ease-out]">
      <style>{'@keyframes slide{from{opacity:0;transform:translateX(24px)}}'}</style>
      <header className="flex items-center gap-2 border-b border-white/10 px-3 py-3">
        <button onClick={() => (sec ? setSec(null) : props.onClose())} aria-label={sec ? 'Back' : 'Close menu'} className="grid size-10 place-items-center rounded-full text-xl hover:bg-white/10">
          {sec ? '‹' : '✕'}
        </button>
        <h2 className="flex-1 text-lg font-semibold">{meta ? meta[2] : 'Menu'}</h2>
      </header>

      <div key={sec ?? 'list'} className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-sm animate-[slide_.2s_ease-out]">
        {!sec && (
          <>
            <button onClick={() => setSec('progress')} className="flex w-full items-center gap-3 rounded-2xl bg-gradient-to-br from-emerald-600/40 to-violet-600/40 p-4 text-left">
              <span className="grid size-12 place-items-center rounded-full bg-white/15 text-lg font-bold">{pr.level}</span>
              <span className="flex-1">
                <b className="block">{props.profile.name} · {pr.rank}</b>
                <span className="text-xs opacity-80">{pr.xp} XP · 🔥 {pr.streak} day streak · {pr.badges.filter((b) => b.got).length}/{pr.badges.length} badges</span>
              </span>
              <span className="opacity-60">›</span>
            </button>
            <nav className="overflow-hidden rounded-2xl bg-white/5">
              {SECTIONS.map(([id, icon, title, sub]) => (
                <button key={id} onClick={() => setSec(id)} className="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3 text-left last:border-0 hover:bg-white/5">
                  <span className="grid size-9 place-items-center rounded-xl bg-white/10 text-lg">{icon}</span>
                  <span className="flex-1">
                    <span className="block">{title}</span>
                    <span className="text-xs opacity-60">{sub}</span>
                  </span>
                  <span className="opacity-40">›</span>
                </button>
              ))}
            </nav>
          </>
        )}
        {sec === 'progress' && <Progress pr={pr} profile={props.profile} />}
        {sec === 'history' && <History sessions={props.sessions} />}
        {sec === 'style' && <Style {...props} />}
        {sec === 'remind' && <Remind ctx={props.remindCtx} />}
        {sec === 'ai' && <div className={`${card} space-y-3`}>{props.ai}</div>}
        {sec === 'avatar' && <div className={`${card} space-y-3`}>{props.avatar}</div>}
        {sec === 'learners' && <Learners {...props} />}
        {sec === 'backup' && <Backup onRestore={props.onRestore} />}
        {sec === 'about' && (
          <>
            <div className={`${card} space-y-3`}>
              <UpdateCheck />
              <p className="text-xs opacity-60">Bolo AI v{__APP_VERSION__} · free &amp; open source (MIT) · no account, no ads, no tracking.</p>
            </div>
            <div className={card}>
              <p className="text-xs uppercase tracking-wider opacity-50">Developer</p>
              <div className="mt-2 flex items-center gap-3">
                <div className="grid size-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 text-lg font-bold">MJ</div>
                <div className="min-w-0">
                  <p className="font-semibold">Muhammad Jawad</p>
                  <p className="text-xs opacity-60">Designed &amp; built Bolo AI</p>
                </div>
              </div>
              <div className="mt-3 grid gap-2">
                {[
                  ['GitHub profile', '@jawadtrader22', 'https://github.com/jawadtrader22'],
                  ['Source code', 'jawadtrader22/bolo-ai', 'https://github.com/jawadtrader22/bolo-ai'],
                  ['Like the app?', '⭐ Star it on GitHub', 'https://github.com/jawadtrader22/bolo-ai/stargazers'],
                  ['Found a bug or have an idea?', 'Open an issue', 'https://github.com/jawadtrader22/bolo-ai/issues/new'],
                ].map(([k, v, href]) => (
                  <a key={href} href={href} target="_blank" rel="noopener" className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2">
                    <span className="text-xs opacity-60">{k}</span>
                    <span className="font-medium text-emerald-400">{v} ↗</span>
                  </a>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function Progress({ pr, profile }: { pr: ReturnType<typeof progress>; profile: Profile }) {
  const max = Math.max(profile.dailyMin, ...pr.week.map((d) => d.minutes))
  const [shareCard, setShareCard] = useState<Card | null>(null)
  const got = pr.badges.filter((b) => b.got)
  const progressCard = (): Card => ({
    kicker: 'MY ENGLISH PROGRESS',
    title: `Level ${pr.level} · ${pr.rank}`,
    sub: `${profile.name}${profile.level !== 'test' ? ` · English ${profile.level}` : ''}`,
    hero: { value: pr.xp.toLocaleString('en'), label: `XP · ${pr.levelSpan - pr.levelXp} to level ${pr.level + 1}`, progress: pr.levelXp / pr.levelSpan },
    stats: [
      ['🔥', String(pr.best), 'Best streak (days)'],
      ['🧠', String(pr.words), 'New words'],
      ['⏱️', String(pr.minutes), 'Minutes spoken'],
    ],
    chips: pr.badges.map((b) => [b.icon, b.got]),
    chipsLabel: `${got.length} of ${pr.badges.length} badges earned`,
  })
  return (
    <>
      {shareCard && <SharePreview card={shareCard} onClose={() => setShareCard(null)} />}
      <div className="rounded-2xl bg-gradient-to-br from-emerald-600/50 via-sky-600/40 to-violet-600/50 p-5">
        <div className="flex items-center gap-4">
          <div className="grid size-16 place-items-center rounded-full bg-white/15 text-2xl font-bold">{pr.level}</div>
          <div className="flex-1">
            <p className="text-xs uppercase tracking-wider opacity-80">Bolo level</p>
            <p className="text-xl font-semibold">{pr.rank}</p>
            <p className="text-xs opacity-80">{pr.xp} XP total</p>
          </div>
          <span className="rounded-full bg-black/30 px-3 py-1 text-xs">English {profile.level === 'test' ? '…' : profile.level}</span>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-black/30">
          <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500" style={{ width: `${(pr.levelXp / pr.levelSpan) * 100}%` }} />
        </div>
        <p className="mt-1 text-right text-[11px] opacity-80">{pr.levelSpan - pr.levelXp} XP to level {pr.level + 1}</p>
      </div>

      <button
        onClick={() => setShareCard(progressCard())}
        className="w-full rounded-full bg-white/10 py-2.5 font-semibold"
      >
        📤 Share my progress
      </button>

      <div className="grid grid-cols-3 gap-2 text-center">
        {[
          ['🔥', pr.streak, 'Day streak'],
          ['🏅', pr.best, 'Best streak'],
          ['⏱️', pr.minutes, 'Minutes'],
          ['🧠', pr.words, 'New words'],
          ['✍️', pr.fixes, 'Corrections'],
          ['🎯', pr.goalDays, 'Goal days'],
        ].map(([i, v, k]) => (
          <div key={k} className="rounded-xl bg-white/5 py-3">
            <div className="text-lg font-semibold">{i} {v}</div>
            <div className="text-[11px] opacity-60">{k}</div>
          </div>
        ))}
      </div>

      <div className={card}>
        <p className="mb-3 text-xs opacity-70">This week · minutes (goal {profile.dailyMin})</p>
        <div className="flex h-28 items-end gap-2">
          {pr.week.map((d, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-[10px] opacity-70">{d.minutes || ''}</span>
              <div
                className={`w-full rounded-md ${d.minutes >= profile.dailyMin ? 'bg-emerald-500' : 'bg-white/25'}`}
                style={{ height: `${Math.max(4, (d.minutes / max) * 80)}px` }}
              />
              <span className="text-[11px] opacity-60">{d.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className={card}>
        <p className="mb-3 text-xs opacity-70">Badges · {pr.badges.filter((b) => b.got).length} of {pr.badges.length}</p>
        <div className="grid grid-cols-3 gap-2">
          {pr.badges.map((b) => (
            <div key={b.name} title={b.desc} className={`rounded-xl p-2 text-center ${b.got ? 'bg-amber-400/15' : 'bg-white/5 opacity-40 grayscale'}`}>
              <div className="text-2xl">{b.icon}</div>
              <div className="text-[11px] font-medium leading-tight">{b.name}</div>
              <div className="text-[10px] leading-tight opacity-60">{b.desc}</div>
            </div>
          ))}
        </div>
      </div>

      <p className="px-1 text-[11px] opacity-50">
        How XP works: 10 per minute of talking (up to 30 min a lesson), 5 per new word, 3 per correction, +{GOAL_XP} on days you reach your goal.
      </p>
    </>
  )
}

function History({ sessions }: { sessions: Session[] }) {
  if (!sessions.length) return <p className="opacity-70">No lessons yet. Talk with Aria and your notes will appear here.</p>
  return (
    <>
      {sessions.map((s) => (
        <details key={s.at} className={card}>
          <summary className="flex cursor-pointer items-center gap-2">
            <span className="flex-1">
              <span className="block text-xs opacity-60">
                {new Date(s.at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · {Math.max(1, Math.round(s.minutes))} min
                {s.scenario && s.scenario !== 'Free talk' ? ` · ${s.scenario}` : ''}
              </span>
              <span className="line-clamp-2">{s.summary || 'Short lesson'}</span>
            </span>
            <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-xs text-amber-200">+{xpOf(s)} XP</span>
          </summary>
          {s.mistakes.length > 0 && (
            <ul className="mt-3 space-y-1">
              {s.mistakes.map((m, i) => (
                <li key={i}><s className="opacity-60">{m.wrong}</s> → <b className="text-emerald-300">{m.right}</b></li>
              ))}
            </ul>
          )}
          {s.newWords.length > 0 && <p className="mt-2 text-xs opacity-80">New words: {s.newWords.join(', ')}</p>}
        </details>
      ))}
    </>
  )
}

function Style({ profile, onPrefs }: Props) {
  const prefs = prefsOf(profile)
  const set = (k: keyof Prefs, v: string | boolean | string[]) => onPrefs({ ...prefs, [k]: v })
  return (
    <>
      <div className={`${card} grid grid-cols-2 gap-3`}>
        {STYLE.map(([k, label, opts]) => (
          <label key={k} className="flex flex-col gap-1 text-xs">
            <span className="opacity-70">{label}</span>
            <select value={String(prefs[k])} onChange={(e) => set(k, e.target.value)} className={sel}>
              {opts.map(([v, t]) => (
                <option key={v} value={v}>{t}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className={`${card} space-y-2 text-xs`}>
        {([
          ['subtitles', 'Show subtitles during the call'],
          ['motion', 'Motion effects (room moves gently when you tilt)'],
          ['greet', 'Aria says hello when I open the app'],
        ] as const).map(([k, label]) => (
          <label key={k} className="flex items-center gap-2">
            <input type="checkbox" checked={prefs[k]} onChange={(e) => set(k, e.target.checked)} />
            {label}
          </label>
        ))}
      </div>
      {([
        ['goals', 'My goals', GOALS],
        ['focus', 'Help me most with', Object.keys(FOCUS)],
        ['interests', 'Topics I enjoy', INTERESTS],
      ] as const).map(([k, label, all]) => (
        <div key={k} className={`${card} space-y-2`}>
          <p className="text-xs opacity-70">{label} <span className="opacity-60">· pick any</span></p>
          <Chips small all={all} picked={prefs[k]} onToggle={(v) => set(k, toggle(prefs[k], v))} />
        </div>
      ))}
    </>
  )
}

function Learners({ profile, profiles, onSwitch, onNew, onDelete, onClose }: Props) {
  return (
    <>
      <div className="overflow-hidden rounded-2xl bg-white/5">
        {profiles.map((p) => (
          <button key={p.id} onClick={() => (onSwitch(p.id), onClose())} className="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3 text-left last:border-0">
            <span className="grid size-9 place-items-center rounded-full bg-emerald-600/60 font-semibold">{p.name[0]?.toUpperCase()}</span>
            <span className="flex-1">{p.name} <span className="text-xs opacity-60">· {p.level === 'test' ? 'level pending' : p.level}</span></span>
            {p.id === profile.id && <span className="text-xs text-emerald-300">● Active</span>}
          </button>
        ))}
      </div>
      <button onClick={() => (onNew(), onClose())} className="w-full rounded-full bg-emerald-600 py-3 font-semibold">+ Add a learner</button>
      <button
        onClick={() => confirm(`Delete ${profile.name} and all their lessons from this phone? This cannot be undone.`) && (onDelete(), onClose())}
        className="w-full rounded-full bg-red-600/20 py-3 text-red-300"
      >
        Delete {profile.name}
      </button>
    </>
  )
}

function Backup({ onRestore }: { onRestore(): void }) {
  const [msg, setMsg] = useState('')
  return (
    <div className={`${card} space-y-3`}>
      <p className="text-xs opacity-70">One text backup of all learners and lessons. API keys are never included.</p>
      <button
        onClick={() => navigator.clipboard.writeText(exportBackup()).then(() => setMsg('Backup copied. Paste it somewhere safe (notes, email to yourself).'))}
        className="w-full rounded-full bg-white/10 py-3"
      >
        Copy backup
      </button>
      <button
        onClick={() => {
          const t = prompt('Paste a Bolo AI backup. It replaces learners and lessons on this phone.')
          if (!t) return
          try {
            importBackup(t)
            onRestore()
            setMsg('Restored ✓')
          } catch (e) {
            setMsg('Restore failed: ' + (e as Error).message)
          }
        }}
        className="w-full rounded-full bg-white/10 py-3"
      >
        Restore backup
      </button>
      {msg && <p className="text-xs text-emerald-300">{msg}</p>}
    </div>
  )
}

function Remind({ ctx }: { ctx: Props['remindCtx'] }) {
  const [time, setTime] = useState(getRemind)
  const [on, setOn] = useState(!!time)
  const apply = async (t: string) => (await setRemind(t, ctx())) && (setOn(!!t), t && setTime(t))
  return (
    <div className={`${card} space-y-3`}>
      <label className="flex items-center gap-3">
        <span className="flex-1">
          <b className="block">Remind me to practise</b>
          <span className="text-xs opacity-60">One gentle notification a day. Skipped on days you already had a lesson.</span>
        </span>
        <input type="checkbox" checked={on} onChange={(e) => apply(e.target.checked ? time || '20:00' : '')} className="size-5" />
      </label>
      {on && (
        <label className="flex items-center justify-between">
          At
          <input type="time" value={time} onChange={(e) => e.target.value && apply(e.target.value)} className="rounded-lg bg-slate-900 px-3 py-2" />
        </label>
      )}
    </div>
  )
}
