import { FOCUS, GOALS, INTERESTS, SCENARIOS, toggle, exportBackup, importBackup, prefsOf, streak, type Prefs, type Profile, type Session } from './store'
import { Chips } from './Onboarding'
import UpdateCheck from './Update'

type Props = {
  profile: Profile
  profiles: Profile[]
  sessions: Session[]
  saving: boolean
  onSwitch(id: string): void
  onNew(): void
  onDelete(): void
  onPrefs(p: Prefs): void
  onRestore(): void
  settings: React.ReactNode
}

const STYLE: [keyof Prefs, string, [string, string][]][] = [
  ['speed', 'Speaking speed', [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']]],
  ['accent', 'Accent', [['any', 'Any'], ['US', 'American'], ['UK', 'British'], ['AU', 'Australian'], ['IN', 'Indian']]],
  ['correction', 'Corrections', [['gentle', 'Gentle'], ['instant', 'Every mistake'], ['end', 'At the end']]],
  ['replies', 'Reply length', [['short', 'Short'], ['long', 'Longer']]],
  ['personality', 'Tutor mood', [['friendly', 'Friendly'], ['formal', 'Formal'], ['funny', 'Funny']]],
]

const sel = 'rounded bg-slate-900 px-2 py-1.5'

/** Idle screen over the avatar: who is learning, progress, last lesson notes, settings. */
export default function Home({ profile, profiles, sessions, saving, onSwitch, onNew, onDelete, onPrefs, onRestore, settings }: Props) {
  const prefs = prefsOf(profile)
  const set = (k: keyof Prefs, v: string | boolean | string[]) => onPrefs({ ...prefs, [k]: v })
  const days = streak(sessions)
  const minutes = Math.round(sessions.reduce((n, s) => n + s.minutes, 0))
  const words = new Set(sessions.flatMap((s) => s.newWords.map((w) => w.toLowerCase()))).size
  const today = new Date().toDateString()
  const todayMin = Math.round(sessions.filter((s) => new Date(s.at).toDateString() === today).reduce((n, s) => n + s.minutes, 0))
  const last = sessions[0]

  return (
    <div className="absolute inset-x-3 bottom-24 max-h-[48dvh] space-y-3 overflow-y-auto rounded-2xl bg-black/60 p-4 text-sm backdrop-blur">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-lg font-semibold">Hi, {profile.name} 👋{days > 1 && <span className="ml-2 text-sm text-amber-300">🔥 {days}</span>}</h1>
        <span className="rounded-full bg-emerald-600/80 px-2 py-0.5 text-xs">{profile.level === 'test' ? 'Level: finding out' : profile.level}</span>
        <select
          aria-label="Switch learner"
          value={profile.id}
          onChange={(e) => (e.target.value === '+' ? onNew() : onSwitch(e.target.value))}
          className="rounded bg-slate-900 px-2 py-1 text-xs"
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
          <option value="+">+ New learner</option>
        </select>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        {[
          ['Lessons', sessions.length],
          ['Minutes', minutes],
          ['Words', words],
          ['Today', `${todayMin}/${profile.dailyMin}`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-white/10 py-2">
            <div className="text-base font-semibold">{v}</div>
            <div className="text-[11px] opacity-70">{k}</div>
          </div>
        ))}
      </div>

      <label className="flex items-center gap-2">
        <span className="opacity-70">Today's topic</span>
        <select aria-label="Lesson topic" value={prefs.scenario} onChange={(e) => set('scenario', e.target.value)} className={`${sel} min-w-0 flex-1`}>
          {Object.keys(SCENARIOS).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>

      {saving && <p className="opacity-80">Saving lesson notes…</p>}
      {last && (
        <div className="space-y-1 rounded-lg bg-white/5 p-3">
          <p className="text-xs opacity-60">Last lesson · {new Date(last.at).toLocaleDateString()}</p>
          {last.summary && <p>{last.summary}</p>}
          {last.mistakes.length > 0 && (
            <ul className="space-y-0.5 pt-1">
              {last.mistakes.slice(0, 4).map((m, i) => (
                <li key={i}>
                  <s className="opacity-60">{m.wrong}</s> → <b className="text-emerald-300">{m.right}</b>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {sessions.length > 1 && (
        <details className="rounded-lg bg-white/5 p-3">
          <summary className="cursor-pointer">All lessons ({sessions.length})</summary>
          <ul className="mt-2 space-y-2">
            {sessions.slice(1).map((s) => (
              <li key={s.at}>
                <span className="text-xs opacity-60">{new Date(s.at).toLocaleDateString()} · {Math.round(s.minutes)} min</span>
                <p>{s.summary || '—'}</p>
              </li>
            ))}
          </ul>
        </details>
      )}

      <details className="rounded-lg bg-white/5 p-3">
        <summary className="cursor-pointer">Tutor style</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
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
        <label className="mt-2 flex items-center gap-2 text-xs">
          <input type="checkbox" checked={prefs.nativeHelp} onChange={(e) => set('nativeHelp', e.target.checked)} />
          Hints in {profile.nativeLang} when I'm stuck
        </label>
        <label className="mt-1 flex items-center gap-2 text-xs">
          <input type="checkbox" checked={prefs.subtitles} onChange={(e) => set('subtitles', e.target.checked)} />
          Show subtitles during the call
        </label>
        <label className="mt-1 flex items-center gap-2 text-xs">
          <input type="checkbox" checked={prefs.motion} onChange={(e) => set('motion', e.target.checked)} />
          Motion effects (room moves gently when you tilt)
        </label>
        {([
          ['goals', 'My goals', GOALS],
          ['focus', 'Help me most with', Object.keys(FOCUS)],
          ['interests', 'Topics I enjoy', INTERESTS],
        ] as const).map(([k, label, all]) => (
          <div key={k} className="mt-3 space-y-1.5">
            <p className="text-xs opacity-70">{label} <span className="opacity-60">· pick any</span></p>
            <Chips small all={all} picked={prefs[k]} onToggle={(v) => set(k, toggle(prefs[k], v))} />
          </div>
        ))}
      </details>

      <details className="rounded-lg bg-white/5 p-3">
        <summary className="cursor-pointer">Settings</summary>
        <div className="mt-2 space-y-2">
          {settings}
          <div className="flex gap-3 text-xs">
            <button onClick={() => navigator.clipboard.writeText(exportBackup()).then(() => alert('Backup copied. Paste it somewhere safe (notes, email to yourself).'))} className="underline">
              Copy backup
            </button>
            <button
              onClick={() => {
                const t = prompt('Paste a Bolo AI backup. It replaces learners and lessons on this phone.')
                if (!t) return
                try {
                  importBackup(t)
                  onRestore()
                } catch (e) {
                  alert('Restore failed: ' + (e as Error).message)
                }
              }}
              className="underline"
            >
              Restore backup
            </button>
          </div>
          <button
            onClick={() => confirm(`Delete ${profile.name} and all their lessons from this phone? This cannot be undone.`) && onDelete()}
            className="text-xs text-red-300 underline"
          >
            Delete this learner
          </button>
          <UpdateCheck />
          <p className="text-[11px] opacity-50">
            Bolo AI v{__APP_VERSION__} · free &amp; open source ·{' '}
            <a href="https://github.com/jawadtrader22/bolo-ai" className="underline">GitHub</a>
          </p>
        </div>
      </details>
    </div>
  )
}
