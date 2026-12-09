import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBack } from './back'

// In-app update check against the public GitHub releases (no server of our own, no auth: 60 checks/hour/IP).
// Download = open the APK URL: on Android the WebView hands it to the browser, which downloads it;
// tapping the finished download installs it over the current app (same signing key).
// ponytail: no in-app installer (would need REQUEST_INSTALL_PACKAGES + file plugins); the browser does it.
const REPO = 'jawadtrader22/bolo-ai'

type Release = { tag_name: string; body: string; published_at: string; assets: { name: string; size: number; browser_download_url: string }[] }
type State = { kind: 'idle' | 'checking' | 'latest' } | { kind: 'update'; rel: Release } | { kind: 'error'; msg: string }

/** a > b for "1.2.3" style versions */
export function newer(a: string, b: string) {
  const x = a.replace(/^v/, '').split('.').map(Number)
  const y = b.replace(/^v/, '').split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  return false
}

const latest = async (): Promise<Release> => {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
  if (!r.ok) throw new Error(`GitHub answered ${r.status}`)
  return r.json()
}

/** Quiet check on app start: a popup only when a newer version exists and the learner hasn't ignored it. */
export function AutoUpdate() {
  const [rel, setRel] = useState<Release | null>(null)
  useEffect(() => {
    const t = setTimeout(
      () =>
        latest()
          .then((r) => newer(r.tag_name, __APP_VERSION__) && localStorage.getItem('bolo.skipVersion') !== r.tag_name && setRel(r))
          .catch(() => {}), // offline / rate limited: stay silent
      4000, // let the app (and Aria's hello) start first
    )
    return () => clearTimeout(t)
  }, [])
  const close = () => setRel(null)
  useBack(!!rel, close)
  if (!rel) return null
  const ignore = () => (localStorage.setItem('bolo.skipVersion', rel.tag_name), close())
  return createPortal(<Popup s={{ kind: 'update', rel }} onClose={close} onRetry={close} onIgnore={ignore} />, document.body)
}

export default function UpdateCheck() {
  const [s, setS] = useState<State>({ kind: 'idle' })

  async function check() {
    setS({ kind: 'checking' })
    try {
      const rel = await latest()
      setS(newer(rel.tag_name, __APP_VERSION__) ? { kind: 'update', rel } : { kind: 'latest' })
    } catch (e) {
      setS({ kind: 'error', msg: navigator.onLine ? (e as Error).message : 'No internet connection' })
    }
  }

  const close = () => setS({ kind: 'idle' })
  useBack(s.kind === 'latest' || s.kind === 'update' || s.kind === 'error', close)
  return (
    <>
      <button onClick={check} disabled={s.kind === 'checking'} className="w-full rounded-lg bg-white/10 py-2 text-sm hover:bg-white/15 disabled:opacity-60">
        {s.kind === 'checking' ? 'Checking for updates…' : '⟳ Check for updates'}
      </button>
      {(s.kind === 'latest' || s.kind === 'update' || s.kind === 'error') && createPortal(<Popup s={s} onClose={close} onRetry={check} />, document.body)}
    </>
  )
}

function Popup({ s, onClose, onRetry, onIgnore }: { s: State; onClose(): void; onRetry(): void; onIgnore?: () => void }) {
  const apk = s.kind === 'update' ? s.rel.assets.find((a) => a.name.endsWith('.apk')) : undefined
  const notes =
    s.kind === 'update'
      ? s.rel.body
          .split('\n')
          .map((l) => l.trim())
          .filter((l) => l.startsWith('- '))
          .map((l) => l.slice(2).replace(/\*\*|`/g, ''))
          .slice(0, 5)
      : []
  const tone = s.kind === 'update' ? 'from-sky-400 to-violet-500' : s.kind === 'latest' ? 'from-emerald-400 to-teal-500' : 'from-amber-400 to-orange-500'
  const icon = s.kind === 'update' ? '↓' : s.kind === 'latest' ? '✓' : '!'

  return (
    <div role="dialog" aria-modal="true" onClick={onClose} className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6 backdrop-blur-md animate-[fade_.2s_ease-out]">
      <style>{'@keyframes fade{from{opacity:0}}@keyframes pop{from{opacity:0;transform:translateY(16px) scale(.96)}}'}</style>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm rounded-3xl bg-gradient-to-br ${tone} p-px shadow-2xl animate-[pop_.3s_cubic-bezier(.2,.9,.3,1.2)]`}
      >
        <div className="rounded-3xl bg-slate-950/95 px-6 pb-6 pt-8 text-center">
          <div className="relative mx-auto mb-5 size-20">
            <span className={`absolute inset-0 rounded-full bg-gradient-to-br ${tone} opacity-40 animate-ping`} />
            <span className={`relative grid size-20 place-items-center rounded-full bg-gradient-to-br ${tone} text-4xl font-bold text-white shadow-lg`}>{icon}</span>
          </div>

          {s.kind === 'latest' && (
            <>
              <h2 className="text-xl font-semibold">You're up to date</h2>
              <p className="mt-2 text-sm opacity-75">You are already using the latest version of Bolo AI.</p>
              <span className="mt-4 inline-block rounded-full bg-emerald-500/15 px-3 py-1 font-mono text-xs text-emerald-300">v{__APP_VERSION__} · latest</span>
            </>
          )}

          {s.kind === 'update' && (
            <>
              <h2 className="text-xl font-semibold">New version available</h2>
              <p className="mt-3 flex items-center justify-center gap-2 font-mono text-xs">
                <span className="rounded-full bg-white/10 px-2.5 py-1 opacity-70">v{__APP_VERSION__}</span>→
                <span className="rounded-full bg-sky-500/20 px-2.5 py-1 text-sky-300">{s.rel.tag_name}</span>
              </p>
              {notes.length > 0 && (
                <ul className="mt-4 space-y-1.5 rounded-xl bg-white/5 p-3 text-left text-sm">
                  {notes.map((n, i) => (
                    <li key={i} className="flex gap-2"><span className="text-sky-300">✦</span><span className="opacity-90">{n}</span></li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-[11px] opacity-50">
                {new Date(s.rel.published_at).toLocaleDateString()}
                {apk && ` · ${(apk.size / 1e6).toFixed(1)} MB`}
              </p>
            </>
          )}

          {s.kind === 'error' && (
            <>
              <h2 className="text-xl font-semibold">Couldn't check</h2>
              <p className="mt-2 text-sm opacity-75">{s.msg}. Try again in a moment.</p>
            </>
          )}

          <div className="mt-6 space-y-2">
            {s.kind === 'update' && apk && (
              <>
                <a
                  href={apk.browser_download_url}
                  onClick={() => setTimeout(onClose, 300)}
                  className={`block w-full rounded-full bg-gradient-to-r ${tone} py-3 font-semibold text-white shadow-lg active:scale-[.98]`}
                >
                  Download update
                </a>
                <p className="text-[11px] opacity-50">When the download finishes, tap it to install. Your learners and lessons stay.</p>
              </>
            )}
            {s.kind === 'error' && (
              <button onClick={onRetry} className={`w-full rounded-full bg-gradient-to-r ${tone} py-3 font-semibold text-white`}>Try again</button>
            )}
            <button onClick={onIgnore ?? onClose} className="w-full rounded-full bg-white/10 py-3 text-sm">
              {onIgnore ? 'Ignore this version' : s.kind === 'update' ? 'Later' : 'OK'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
