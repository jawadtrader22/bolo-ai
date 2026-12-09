import { NATIVE_MODES, SCENARIOS, courseNext, nativeMode, practiceQueue, prefsOf, progress, type Prefs, type Profile, type Session } from './store'

type Props = {
  profile: Profile
  sessions: Session[]
  saving: boolean
  onPrefs(p: Prefs): void
  onPractice(): void
  setup?: React.ReactNode // first-run API key guide
}

/** Idle screen over the avatar: who is learning, score, today's topic, last lesson. Everything else is in the ⋮ menu. */
export default function Home({ profile, sessions, saving, onPrefs, onPractice, setup }: Props) {
  const prefs = prefsOf(profile)
  const pr = progress(profile, sessions)
  const today = new Date().toDateString()
  const todayMin = Math.round(sessions.filter((s) => new Date(s.at).toDateString() === today).reduce((n, s) => n + s.minutes, 0))
  const last = sessions[0]
  const course = courseNext(profile, sessions)
  const due = practiceQueue(profile.id, sessions).length
  const mode = nativeMode(profile, sessions)
  const L = profile.nativeLang
  const modeInfo = {
    teacher: `Aria explains in ${L}, you practise in English`,
    hints: `English, with a quick ${L} hint when you're stuck`,
    english: 'Aria speaks only English',
  }[mode]
  const roleplays = Object.keys(SCENARIOS).filter((k) => k !== 'Free talk' && k !== 'IELTS speaking test')

  return (
    <div className="absolute inset-x-3 bottom-24 max-h-[48dvh] space-y-3 overflow-y-auto rounded-2xl bg-black/60 p-4 text-sm backdrop-blur">
      <div className="flex items-center gap-2">
        <h1 className="flex-1 text-lg font-semibold">
          Hi, {profile.name} 👋{pr.streak > 1 && <span className="ml-2 text-sm text-amber-300">🔥 {pr.streak}</span>}
        </h1>
        <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-xs text-amber-200" title={`${pr.xp} XP`}>⭐ Lv {pr.level}</span>
        <span className="rounded-full bg-emerald-600/80 px-2 py-0.5 text-xs">{profile.level === 'test' ? 'Level: finding out' : profile.level}</span>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        {[
          ['XP', pr.xp],
          ['Minutes', pr.minutes],
          ['Words', pr.words],
          ['Today', `${todayMin}/${profile.dailyMin}`],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-white/10 py-2">
            <div className="text-base font-semibold">{v}</div>
            <div className="text-[11px] opacity-70">{k}</div>
          </div>
        ))}
      </div>

      {setup}

      <div className="space-y-1">
        <div role="radiogroup" aria-label="Teaching mode" className="grid grid-cols-4 gap-1 rounded-xl bg-white/10 p-1">
          {NATIVE_MODES.map(([v, icon, label]) => (
            <button key={v} role="radio" aria-checked={prefs.native === v} onClick={() => onPrefs({ ...prefs, native: v })}
              className={`rounded-lg py-1.5 text-xs ${prefs.native === v ? 'bg-emerald-600 font-semibold' : 'opacity-75'}`}>
              {icon} {label}
            </button>
          ))}
        </div>
        <p className="text-[11px] opacity-70">
          {prefs.native === 'auto' && `Auto → ${NATIVE_MODES.find(([v]) => v === mode)![2]} for your level · `}
          {modeInfo}
        </p>
      </div>

      <label className="flex items-center gap-2">
        <span className="opacity-70">Lesson</span>
        <select aria-label="Lesson topic" value={prefs.scenario} onChange={(e) => onPrefs({ ...prefs, scenario: e.target.value })} className="min-w-0 flex-1 rounded bg-slate-900 px-2 py-1.5">
          <option value="Course">📘 Course {course.level}.{course.n}: {course.title}</option>
          <option value="Free talk">💬 Free talk</option>
          <option value="IELTS speaking test">🎓 IELTS speaking mock test</option>
          <optgroup label="🎭 Role-play">
            {roleplays.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </optgroup>
        </select>
      </label>

      {sessions.length > 0 && (
        <button onClick={onPractice} className={`flex w-full items-center gap-3 rounded-xl p-3 text-left ${due ? 'bg-violet-600/80' : 'bg-white/5'}`}>
          <span className="text-xl">🧠</span>
          <span className="flex-1">
            <b className="block">{due ? `Practice · ${due} cards` : 'Practice done for today ✓'}</b>
            <span className="text-xs opacity-70">{due ? 'Your new words and corrections · 3 min' : 'New cards come after your next lesson'}</span>
          </span>
          {due > 0 && <span>›</span>}
        </button>
      )}

      {saving && <p className="opacity-80">Saving lesson notes…</p>}
      {last && (
        <div className="space-y-1 rounded-lg bg-white/5 p-3">
          <p className="text-xs opacity-60">Last lesson · {new Date(last.at).toLocaleDateString()}</p>
          {last.summary && <p>{last.summary}</p>}
          {last.scores && (
            <p className="text-xs opacity-70">
              Fluency {Math.round(last.scores.fluency)} · Grammar {Math.round(last.scores.grammar)} · Vocabulary {Math.round(last.scores.vocabulary)}
              {last.band ? ` · IELTS ≈ ${last.band}` : ''}
            </p>
          )}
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
    </div>
  )
}
