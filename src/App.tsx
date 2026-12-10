import { useEffect, useRef, useState } from 'react'
import { marks } from './marks'
import { registerPlugin } from '@capacitor/core'
import { createAvatar, type Avatar } from './avatar'
import { createPuppet } from './puppet'
import { startMic } from './mic'
import { GEMINI_RATE, GEMINI_VOICES, SCRIPT_LANGS, connectGemini, defaultLiveModel, listLiveModels, notesPrompt, quickText, scriptPrompt, summarizeCall } from './gemini'
import { RT_RATE, RT_VOICES, connectRealtime, listRtModels, quickTextRt, summarizeRt } from './realtime'
import Onboarding from './Onboarding'
import Home from './Home'
import Menu from './Menu'
import Practice from './Practice'
import Report from './Report'
import { reschedule, setRemind } from './native'
import { AutoUpdate } from './Update'
import { greetingId, lineText, setupLine, type LineId } from './voice'
import { exitApp, setRootBack, useBack } from './back'
import * as store from './store'

type Provider = 'gemini' | 'openai' | 'grok'
const PROVIDERS: Record<Provider, { name: string; keyUrl: string; voices: string[] }> = {
  gemini: { name: 'Gemini Live (Google)', keyUrl: 'aistudio.google.com/apikey', voices: GEMINI_VOICES },
  openai: { name: 'OpenAI Realtime', keyUrl: 'platform.openai.com/api-keys', voices: RT_VOICES.openai },
  grok: { name: 'Grok Voice (xAI)', keyUrl: 'console.x.ai', voices: RT_VOICES.grok },
}
// Dev-only key prefill from .env.development.local (never loaded by production builds).
const env = import.meta.env
const DEV_KEYS: Record<Provider, string> = import.meta.env.DEV
  ? { gemini: env.VITE_GEMINI_API_KEY ?? '', openai: env.VITE_OPENAI_API_KEY ?? '', grok: env.VITE_GROK_API_KEY ?? '' }
  : { gemini: '', openai: '', grok: '' }
const ls = (k: string) => localStorage.getItem(k) ?? ''
const TEST = new URLSearchParams(location.search).has('test') // feed test clips instead of the mic
// avaturn: TalkingHead repo sample, free for NON-commercial use only. Default.
// simple: our own MPFB build (CC0 assets, 1.5 MB), recipe in tools/avatar.
// custom: the learner's own GLB (e.g. from a selfie at avaturn.me), kept in IndexedDB.
// 2d: painted portrait + mouth/blink patches (src/puppet.ts), no WebGL.
type AvatarCfg = { label: string; baseline: Record<string, number>; happy?: Record<string, number> }
const AVATARS: Record<string, AvatarCfg> = {
  avaturn: { label: 'Realistic 3D', baseline: { headRotateX: -0.05, eyeBlinkLeft: 0.15, eyeBlinkRight: 0.15 } },
  simple: {
    label: 'Simple 3D (light)',
    baseline: { headRotateX: -0.05 },
    // MPFB smile shape is weaker and closed-lipped: more smile/upper lip, less eye squint.
    happy: {
      mouthSmile: 0.8, mouthSmileLeft: 0.15, mouthSmileRight: 0.15, mouthUpperUpLeft: 0.25, mouthUpperUpRight: 0.25,
      mouthDimpleLeft: 0.25, mouthDimpleRight: 0.25, mouthStretchLeft: 0.1, mouthStretchRight: 0.1,
      cheekSquintLeft: 0.35, cheekSquintRight: 0.35, eyeSquintLeft: 0.05, eyeSquintRight: 0.05, browInnerUp: 0.15,
    },
  },
  custom: { label: 'My own avatar (.glb)', baseline: { headRotateX: -0.05 } },
  '2d': { label: 'Painted 2D (lightest)', baseline: {} },
}
// No saved choice: phones with ≤4 GB RAM start with the light 2D Aria, others with 3D.
const DEFAULT_AV = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4 ? '2d' : 'avaturn'
const CUSTOM_FILE = 'avatar.glb'

const Screen = registerPlugin<{ keepOn(o: { on: boolean }): Promise<void> }>('Screen') // android-app/.../ScreenPlugin.java

type Line = { who: 'you' | 'tutor'; text: string }
type Call = { sendAudio(p: ArrayBuffer): void; sendText(t: string): void; micOff(): void; close(): void }
type Mic = Awaited<ReturnType<typeof startMic>>

export default function App() {
  const stageRef = useRef<HTMLDivElement>(null)
  const avatar = useRef<Avatar | null>(null)
  const call = useRef<Call | null>(null)
  const mic = useRef<Mic | null>(null)
  const lastSpeech = useRef(0) // last time the learner spoke
  const warned = useRef(false)
  const transcript = useRef<Line[]>([]) // whole call, for the end-of-call notes
  const callStart = useRef(0)
  const costRef = useRef(0)
  const subsRef = useRef<HTMLDivElement>(null)
  const bgRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true) // subtitles follow the newest line unless the learner scrolled up
  const touchedAt = useRef(0) // last time the learner touched/wheeled the subtitles (our own smooth scroll must not count)
  const [behind, setBehind] = useState(false) // learner is reading older lines: show "Latest" button
  const callProvider = useRef<Provider>('gemini') // provider + key used for this call's notes
  const callKey = useRef('')

  const [profiles, setProfiles] = useState(store.getProfiles)
  const [activeId, setActiveId] = useState(store.getActiveId)
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [sessionsVer, setSessionsVer] = useState(0)
  const profile = profiles.find((p) => p.id === activeId) ?? profiles[0]
  const sessions = profile ? store.getSessions(profile.id) : []
  void sessionsVer // re-read sessions after a save

  const [provider, setProvider] = useState<Provider>(() => (ls('bolo.provider') as Provider) || 'gemini')
  const [apiKey, setApiKey] = useState(() => ls(`key.${provider}`) || (provider === 'gemini' ? ls('geminiKey') : '') || DEV_KEYS[provider])
  const [models, setModels] = useState<string[]>([])
  const [model, setModel] = useState(() => ls(`model.${provider}`))
  const [voice, setVoice] = useState(() => ls(`voice.${provider}`) || PROVIDERS[provider].voices[0])
  const [status, setStatus] = useState<'loading' | 'idle' | 'connecting' | 'live'>('loading')
  const [error, setError] = useState('')
  const [muted, setMuted] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [lines, setLines] = useState<Line[]>([])
  const [cost, setCost] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const [ask, setAsk] = useState<'exit' | 'end' | null>(null) // phone back with nothing open
  const [practice, setPractice] = useState(false)
  const [report, setReport] = useState<store.Session | null>(null)
  const [typing, setTyping] = useState(false) // type instead of talk (noisy or quiet places)
  const [msg, setMsg] = useState('')
  const [keyPopup, setKeyPopup] = useState(false)
  const [keyBad, setKeyBad] = useState(false) // saved key was rejected by the provider
  const [menuStart, setMenuStart] = useState<'ai' | undefined>()
  const [caption, setCaption] = useState('') // what Aria is saying in a pre-recorded line
  const [lesson, setLesson] = useState('') // course lesson running in the call
  const lessonsDone = useRef<string[]>([]) // course lessons finished earlier in this call
  const greeted = useRef(false)
  const [total, setTotal] = useState(store.getTotalCost)
  const [showCost, setShowCost] = useState(() => ({ session: ls('bolo.costSession') !== 'off', total: ls('bolo.costTotal') !== 'off' }))
  const toggleCost = (k: 'session' | 'total') =>
    setShowCost((c) => {
      localStorage.setItem(k === 'session' ? 'bolo.costSession' : 'bolo.costTotal', c[k] ? 'off' : 'on')
      return { ...c, [k]: !c[k] }
    })
  // One saved key per provider, so the learner can switch provider later without re-pasting.
  const keyOf = (p: Provider) => ls(`key.${p}`) || (p === 'gemini' ? ls('geminiKey') : '') || DEV_KEYS[p]
  const [savedKeys, setSavedKeys] = useState(() => ({ gemini: keyOf('gemini'), openai: keyOf('openai'), grok: keyOf('grok') }))
  const [drafts, setDrafts] = useState(savedKeys)

  const [avId, setAvId] = useState(() => (ls('bolo.avatar') in AVATARS ? ls('bolo.avatar') : DEFAULT_AV))
  const [avVer, setAvVer] = useState(0) // bump = reload (new custom file)
  const fileRef = useRef<HTMLInputElement>(null)

  function pickAvatar(id: string) {
    localStorage.setItem('bolo.avatar', id)
    setAvId(id)
    setAvVer((v) => v + 1)
  }

  useEffect(() => {
    let a: Avatar | null = null
    let dead = false
    let url = ''
    setStatus('loading')
    ;(async () => {
      if (avId === '2d') {
        const x = await createPuppet(stageRef.current!, setSpeaking)
        if (dead) return x.dispose()
        avatar.current = a = x
        x.view(false)
        return setStatus('idle')
      }
      const file = avId === 'custom' ? await store.fileGet(CUSTOM_FILE) : null
      if (avId === 'custom' && !file) throw new Error('no file uploaded yet')
      url = file ? URL.createObjectURL(file) : `./avatars/${avId}.glb`
      const cfg = AVATARS[avId]
      const x = await createAvatar(stageRef.current!, url, setSpeaking, cfg.baseline, cfg.happy)
      if (dead) return x.dispose()
      avatar.current = a = x
      setStatus('idle')
    })()
      .catch((e) => {
        if (dead) return
        if (avId === 'avaturn') return setError('Avatar failed: ' + e.message)
        // A custom GLB must be TalkingHead-ready (Mixamo-style bones + ARKit/Oculus blend shapes); fall back.
        console.warn('avatar load failed', e)
        setError(avId === 'custom' ? "That avatar file didn't work (it must be a TalkingHead-ready .glb). Back to the default." : 'Avatar failed: ' + e.message)
        pickAvatar('avaturn')
      })
      .finally(() => url.startsWith('blob:') && URL.revokeObjectURL(url))
    return () => {
      dead = true
      a?.dispose()
      avatar.current = null
    }
  }, [avId, avVer])

  async function uploadAvatar(f: File | undefined) {
    if (!f) return
    if (!/\.glb$/i.test(f.name)) return setError('Please choose a .glb file')
    await store.fileSet(CUSTOM_FILE, f)
    setError('')
    pickAvatar('custom')
  }

  function saveKey(p: Provider, k: string) {
    if (k) localStorage.setItem(`key.${p}`, k)
    else localStorage.removeItem(`key.${p}`)
    setSavedKeys((s) => ({ ...s, [p]: k }))
    setDrafts((d) => ({ ...d, [p]: k }))
    if (p === provider) (setApiKey(k), setModels([]))
  }

  function pickProvider(p: Provider, key = savedKeys[p]) {
    localStorage.setItem('bolo.provider', p)
    setProvider(p)
    setApiKey(key)
    setModel(ls(`model.${p}`))
    setVoice(ls(`voice.${p}`) || PROVIDERS[p].voices[0])
    setModels([])
    setError('')
  }

  useEffect(() => {
    if (!apiKey) return
    let stale = false
    ;(provider === 'gemini' ? listLiveModels(apiKey).then((ms) => [ms, defaultLiveModel(ms)] as const) : listRtModels(provider, apiKey).then((ms) => [ms, ms[0]] as const))
      .then(([ms, def]) => {
        if (stale) return
        setKeyBad(false)
        setModels(ms)
        setModel((m) => (ms.includes(m) ? m : def))
      })
      .catch((e) => {
        if (stale) return
        if (e instanceof TypeError) return setError('No internet connection') // fetch failed: not the key's fault
        console.warn('key check failed', e.message) // the key popup explains it
        setKeyBad(true)
      })
    return () => void (stale = true)
  }, [provider, apiKey])

  // Keep the screen on while a lesson runs (native flag on Android; Wake Lock API in browsers).
  useEffect(() => {
    if (status !== 'live' && status !== 'connecting') return
    let lock: WakeLockSentinel | null = null
    Screen.keepOn({ on: true }).catch(() => navigator.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {}))
    return () => {
      Screen.keepOn({ on: false }).catch(() => {})
      lock?.release()
    }
  }, [status])

  // Pre-recorded lines (welcome, setup questions): played through the avatar with lip-sync, no API call.
  function talk(id: LineId) {
    const a = avatar.current
    if (!a) return
    a.interrupt()
    const text = lineText(id)
    setCaption(text)
    a.say(`./voice/${id}.ogg`)
      .then((sec) => setTimeout(() => setCaption((c) => (c === text ? '' : c)), sec * 1000 + 500))
      .catch(() => setCaption(''))
  }
  const hasKey = !!(savedKeys.gemini || savedKeys.openai || savedKeys.grok)
  // When the home screen is ready: no key / rejected key → key popup (once), else hello once per app start.
  // The key check may finish before or after the avatar loads, so this re-runs on both.
  const keyAsked = useRef(false)
  useEffect(() => {
    if (status !== 'idle' || !profile || adding) return
    if ((!hasKey || keyBad) && !keyAsked.current) {
      keyAsked.current = greeted.current = true
      setKeyPopup(true)
      if (keyBad) setDrafts((d) => ({ ...d, gemini: '' })) // empty box for the new key
      talk(keyBad ? 'keyBad' : 'key')
    } else if (!greeted.current) {
      greeted.current = true
      if (store.prefsOf(profile).greet) talk(greetingId(sessions[0]?.at))
    }
  }, [status, profile?.id, adding, keyBad])
  useBack(keyPopup, () => setKeyPopup(false))

  function saveFirstKey() {
    const k = drafts.gemini
    saveKey('gemini', k)
    pickProvider('gemini', k)
    setKeyBad(false)
    keyAsked.current = false // ask again if this key fails too
    setKeyPopup(false)
    setError('')
    talk('keyOk')
  }

  // Re-plan the next 7 daily reminders (skips today once the learner has practised).
  const remindCtx = () => {
    const today = new Date().toDateString()
    return {
      name: profile?.name ?? '',
      streak: store.streak(sessions),
      due: profile ? store.practiceQueue(profile.id, sessions).length : 0,
      doneToday: sessions.some((s) => new Date(s.at).toDateString() === today),
    }
  }
  useEffect(() => void (profile && reschedule(remindCtx())), [profile?.id, sessionsVer])

  // Move the camera so the face stays clear of the panel shown in each state.
  useEffect(() => {
    avatar.current?.view(status === 'live' || status === 'connecting')
  }, [status])

  // Tilt parallax: only the room photo slides against the tilt, for depth. Gyro only, no permission on Android.
  // Aria's head/eyes are NOT driven by the gyro: on a call she must keep eye contact with the learner
  // (tested on a phone: even a ~10° glance read as "looking away").
  const motion = profile ? store.prefsOf(profile).motion : false
  useEffect(() => {
    const bg = bgRef.current
    if (!motion || !bg) return
    const clamp = (v: number) => Math.max(-1, Math.min(1, v))
    const on = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return
      const x = clamp(e.gamma / 25) // left/right tilt
      const y = clamp((e.beta - 50) / 25) // forward/back around a usual holding angle
      bg.style.transform = `translate3d(${-x * 12}px, ${-y * 9}px, 0)`
    }
    addEventListener('deviceorientation', on)
    return () => {
      removeEventListener('deviceorientation', on)
      bg.style.transform = ''
    }
  }, [motion])

  useEffect(() => {
    const d = subsRef.current
    if (d && stick.current) d.scrollTo({ top: d.scrollHeight, behavior: 'smooth' })
  }, [lines])
  // Box resized (typing bar, phone keyboard): stay on the newest line
  useEffect(() => {
    const d = subsRef.current
    if (!d) return
    const ro = new ResizeObserver(() => stick.current && d.scrollTo({ top: d.scrollHeight }))
    ro.observe(d)
    return () => ro.disconnect()
  }, [status])
  const toLatest = () => {
    stick.current = true
    setBehind(false)
    subsRef.current?.scrollTo({ top: subsRef.current.scrollHeight, behavior: 'smooth' })
  }

  // The learner's finished line, rewritten in their own script (Urdu stays Urdu, not Hindi/Roman letters).
  function fixScript(line: Line) {
    const L = profile?.nativeLang ?? ''
    const orig = line.text.trim()
    // ponytail: skip plain-English lines by a word list; Roman Urdu/Hindi without these words stays as heard
    if (!SCRIPT_LANGS.includes(L) || !(/[^\x00-\x7F]/.test(orig) || /\b(hai|hain|nahi|nahin|mein|kya|aap|mujhe|main|bahut|bohat|kar|karo|ho|ka|ki|ke|se|ko|yeh|ye|woh|tha|thi|acha|accha|theek|haan|ji)\b/i.test(orig))) return
    const pv = callProvider.current
    const prompt = scriptPrompt(orig, L)
    ;(pv === 'gemini' ? quickText(callKey.current, prompt) : quickTextRt(pv, callKey.current, prompt))
      .then((fixed) => {
        if (!fixed || fixed === orig || fixed.length > orig.length * 3) return
        line.text = fixed
        setLines((ls) => ls.map((l) => (l.who === 'you' && l.text.trim() === orig ? { ...l, text: fixed } : l)))
      })
      .catch(() => {}) // keep the line as heard
  }

  const say = (who: Line['who'], text: string) => {
    const t = transcript.current
    if (who === 'tutor' && t[t.length - 1]?.who === 'you') fixScript(t[t.length - 1])
    if (t[t.length - 1]?.who === who) t[t.length - 1] = { who, text: t[t.length - 1].text + text }
    else t.push({ who, text })
    setLines((ls) => {
      const last = ls[ls.length - 1]
      if (last?.who === who) return [...ls.slice(0, -1), { who, text: last.text + text }]
      return [...ls.slice(-60), { who, text }]
    })
  }

  async function start() {
    if (!profile) return
    setError('')
    setLines([])
    stick.current = true
    setBehind(false)
    setCost(0)
    costRef.current = 0
    transcript.current = []
    setTyping(false)
    avatar.current?.interrupt() // stop a welcome line still playing
    setCaption('')
    setStatus('connecting')
    localStorage.setItem(`model.${provider}`, model)
    localStorage.setItem(`voice.${provider}`, voice)
    callProvider.current = provider
    callKey.current = apiKey
    const system = store.tutorPrompt(profile, sessions)
    const course = store.prefsOf(profile).scenario === 'Course'
    lessonsDone.current = []
    const showLesson = () => {
      const c = store.courseNext(profile, sessions, lessonsDone.current)
      setLesson(course ? `📘 ${c.level}.${c.n} ${c.title}` : '')
      return c
    }
    showLesson()
    try {
      await avatar.current!.head.audioCtx.resume()
      const ev = {
          onAudio: (pcm: ArrayBuffer, rate: number) => avatar.current?.play(pcm, rate),
          onInterrupted: () => avatar.current?.interrupt(),
          onTurnComplete: () => avatar.current?.endTurn(),
          onUserText: (t: string) => say('you', t),
          onModelText: (t: string) => say('tutor', t),
          onCost: (usd: number) => {
            costRef.current += usd
            setCost(costRef.current)
            store.addCost(usd)
            setTotal(store.getTotalCost())
          },
          onError: (msg: string) => setError(msg),
          onClose: (reason: string) => {
            if (call.current) setError('Call ended: ' + reason)
            stop()
          },
          onTool: (name: string) => {
            if (name !== 'next_lesson' || !course) return { error: 'not available' }
            lessonsDone.current.push(store.courseNext(profile, sessions, lessonsDone.current).title)
            const c = showLesson()
            return { lesson: store.lessonPlan(c, store.prefsOf(profile).lessonLen), how: 'Say in one line that the new lesson starts, ask ONE warm-up question, then wait for their answer. Teach it step by step over several turns.', after_it: store.courseNext(profile, sessions, [...lessonsDone.current, c.title]).title }
          },
      }
      const c =
        provider === 'gemini'
          ? await connectGemini({ apiKey, model, voice, system, lessonTool: course, langs: store.LANG_CODE[profile.nativeLang] ? [store.LANG_CODE[profile.nativeLang], 'en'] : undefined }, ev)
          : await connectRealtime({ provider, apiKey, model, voice, system, speed: store.SPEED_RATE[store.prefsOf(profile).speed], lessonTool: course, native: /^english$/i.test(profile.nativeLang) ? undefined : profile.nativeLang }, ev)
      call.current = c
      callStart.current = Date.now()
      lastSpeech.current = Date.now()
      warned.current = false
      mic.current = await startMic(
        {
          audio: (pcm) => call.current?.sendAudio(pcm),
          speech: () => ((lastSpeech.current = Date.now()), (warned.current = false)),
          speechEnd: () => call.current?.micOff(),
        },
        TEST,
        provider === 'gemini' ? GEMINI_RATE : RT_RATE,
      )
      c.sendText(store.openingCue(profile, sessions))
      setStatus('live')
    } catch (e) {
      setError((e as Error).message)
      stop()
    }
  }

  function stop() {
    const c = call.current
    call.current = null
    c?.close()
    mic.current?.stop()
    mic.current = null
    avatar.current?.interrupt()
    setMuted(false)
    setStatus((s) => (s === 'loading' ? s : 'idle'))
    if (callStart.current) saveLesson()
  }

  // End of call: ask a cheap text model for notes, store them locally for the next session's prompt.
  async function saveLesson() {
    const p = profile!
    const minutes = (Date.now() - callStart.current) / 60000
    callStart.current = 0
    const lines = transcript.current
    transcript.current = []
    if (lines.filter((l) => l.who === 'you').length < 2 && !lessonsDone.current.length) return // nothing worth remembering
    setSaving(true)
    const sc = store.prefsOf(p).scenario
    const done = sc === 'Course' && lessonsDone.current.length ? [...lessonsDone.current] : undefined
    const scenario = sc === 'Course' ? `Course: ${store.courseNext(p, sessions, done).title}` : sc
    const base = { profileId: p.id, at: Date.now(), minutes, cost: costRef.current, scenario, done }
    try {
      const text = lines.map((l) => `${l.who === 'you' ? 'Learner' : 'Tutor'}: ${l.text}`).join('\n')
      const prompt = notesPrompt(text, p.nativeLang, sc === 'IELTS speaking test', store.nativeMode(p, sessions) === 'teacher')
      const pv = callProvider.current
      const n = pv === 'gemini' ? await summarizeCall(callKey.current, prompt) : await summarizeRt(pv, callKey.current, prompt)
      const s: store.Session = {
        ...base, summary: n.summary, newWords: n.words.map((w) => w.word), words: n.words, mistakes: n.mistakes,
        level: n.level as store.Level, scores: n.scores, tip: n.tip, band: n.band || undefined,
      }
      store.addSession(s)
      setReport(s)
    } catch (e) {
      store.addSession({ ...base, summary: '', newWords: [], mistakes: [] }) // keep minutes even if notes fail
      setError('Could not save lesson notes: ' + (e as Error).message)
    }
    setProfiles(store.getProfiles()) // level may have been set by "Test me"
    setSessionsVer((v) => v + 1)
    setSaving(false)
  }

  function addProfile(p: store.Profile) {
    store.saveProfile(p)
    store.setActiveId(p.id)
    setProfiles(store.getProfiles())
    setActiveId(p.id)
    setAdding(false)
  }

  function updatePrefs(prefs: store.Prefs) {
    store.saveProfile({ ...profile!, prefs })
    setProfiles(store.getProfiles())
  }

  function restored() {
    const ps = store.getProfiles()
    setProfiles(ps)
    switchProfile(store.getActiveId() || ps[0]?.id || '')
    setSessionsVer((v) => v + 1)
  }

  function switchProfile(id: string) {
    store.setActiveId(id)
    setActiveId(id)
  }

  function deleteProfile() {
    store.deleteProfile(profile!.id)
    const rest = store.getProfiles()
    setProfiles(rest)
    switchProfile(rest[0]?.id ?? '')
  }

  function sendTyped(e: React.FormEvent) {
    e.preventDefault()
    const t = msg.trim()
    if (!t || !call.current) return
    say('you', t)
    call.current.sendText(t)
    lastSpeech.current = Date.now()
    setMsg('')
  }

  function toggleMute() {
    const m = !muted
    setMuted(m)
    mic.current?.setMuted(m)
    if (m) call.current?.micOff()
  }

  // Auto hang-up: open mic + background noise can still trigger paid turns.
  // Ask at 60 s of learner silence, end at 90 s. Muted = intentional pause (sends nothing, costs nothing).
  useEffect(() => {
    if (status !== 'live' || muted) return
    lastSpeech.current = Math.max(lastSpeech.current, Date.now() - 30_000) // unmuting doesn't instantly warn
    const t = setInterval(() => {
      const idle = Date.now() - lastSpeech.current
      if (idle > 90_000) {
        setError('Call ended after 90 s of silence')
        stop()
      } else if (idle > 60_000 && !warned.current) {
        warned.current = true
        call.current?.sendText('(The learner has been quiet for a minute. Briefly ask if they are still there.)')
      }
    }, 5000)
    return () => clearInterval(t)
  }, [status, muted])

  const live = status === 'live'
  // Phone back: open layers close one by one (see back.ts); then "End lesson?" on a call, "Exit?" at home.
  useBack(adding && !!profile, () => setAdding(false))
  useBack(!!ask, () => setAsk(null))
  setRootBack(() => setAsk(status === 'live' || status === 'connecting' ? 'end' : 'exit'))
  return (
    <div className="relative h-dvh w-full overflow-clip bg-[#3a2a1c]">
      <div ref={bgRef} className="absolute -inset-6 bg-cover bg-center transition-transform duration-300 ease-out" style={{ backgroundImage: "url('./env/room-bg.jpg')" }} />
      <div ref={stageRef} className="absolute inset-0" />

      {status !== 'idle' && (
      <div className="absolute top-0 inset-x-0 flex items-center justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-xs">
        <span className="rounded-full bg-black/40 px-3 py-1">
          {status === 'loading' ? 'Loading avatar…' : status === 'connecting' ? 'Connecting…' : speaking ? '🔊 Aria speaking' : '👂 Listening'}
        </span>
        {status !== 'loading' && (showCost.session || showCost.total) && (
          <span className="flex gap-1.5 font-mono">
            {showCost.session && (
              <span className="rounded-full bg-black/40 px-3 py-1" title="Approximate API cost of this call">
                <span className="font-sans opacity-60">Session </span>${cost.toFixed(4)}
              </span>
            )}
            {showCost.total && (
              <span className="rounded-full bg-black/40 px-3 py-1" title="Approximate API cost of all calls on this phone">
                <span className="font-sans opacity-60">Total </span>${total.toFixed(4)}
              </span>
            )}
          </span>
        )}
      </div>
      )}

      {(!profile || adding) && status !== 'loading' && (
        <Onboarding onDone={addProfile} onCancel={profile ? () => setAdding(false) : undefined} onRestore={restored} onSay={(ev) => { const id = setupLine(ev); if (id) talk(id) }} />
      )}

      {status === 'idle' && profile && !adding && (
        <>
          <Home
            profile={profile}
            sessions={sessions}
            saving={saving}
            onPrefs={updatePrefs}
            onPractice={() => setPractice(true)}
            setup={
              (!hasKey || keyBad) && (
                <button onClick={() => setKeyPopup(true)} className="flex w-full items-center gap-3 rounded-xl bg-amber-500/20 p-3 text-left ring-1 ring-amber-400/40">
                  <span className="text-xl">🔑</span>
                  <span className="flex-1">
                    <b className="block">{keyBad ? 'Your API key is not working' : 'Add your free API key to start'}</b>
                    <span className="text-xs opacity-70">Takes 2 minutes · tap to see how</span>
                  </span>
                  <span>›</span>
                </button>
              )
            }
          />
          <button
            onClick={() => setMenuOpen(true)}
            aria-label="Menu"
            className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-30 grid size-10 place-items-center rounded-full bg-black/40 text-xl backdrop-blur"
          >
            ⋮
          </button>
        </>
      )}

      {menuOpen && profile && !adding && status === 'idle' && (
        <Menu
          start={menuStart}
          profile={profile}
          profiles={profiles}
          sessions={sessions}
          onClose={() => (setMenuOpen(false), setMenuStart(undefined))}
          onPrefs={updatePrefs}
          onSwitch={switchProfile}
          onNew={() => (setMenuOpen(false), setAdding(true))}
          onDelete={deleteProfile}
          onRestore={restored}
          remindCtx={remindCtx}
          ai={
            <div className="space-y-3 text-sm">
              <p className="text-xs opacity-70">Save a key for each provider you have. Keys stay on this phone only. Pick which one Aria uses for calls.</p>
              {(Object.keys(PROVIDERS) as Provider[]).map((p) => (
                <div key={p} className={`rounded-xl border p-3 ${p === provider ? 'border-emerald-500 bg-emerald-500/10' : 'border-white/10 bg-white/5'}`}>
                  <label className="flex items-center gap-2 font-medium">
                    <input type="radio" name="provider" checked={p === provider} onChange={() => pickProvider(p)} disabled={!savedKeys[p]} />
                    {PROVIDERS[p].name}
                    {p === provider && <span className="ml-auto rounded-full bg-emerald-600 px-2 py-0.5 text-[10px]">In use</span>}
                  </label>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="password"
                      value={drafts[p]}
                      onChange={(e) => setDrafts((d) => ({ ...d, [p]: e.target.value.trim() }))}
                      placeholder="Paste your API key"
                      className="min-w-0 flex-1 rounded bg-slate-900 px-2 py-1.5"
                    />
                    <button
                      onClick={() => saveKey(p, drafts[p])}
                      disabled={!drafts[p] || drafts[p] === savedKeys[p]}
                      className="rounded bg-emerald-600 px-3 font-semibold disabled:opacity-40"
                    >
                      {drafts[p] && drafts[p] === savedKeys[p] ? '✓ Saved' : 'Save'}
                    </button>
                  </div>
                  <div className="mt-1 flex justify-between text-xs opacity-60">
                    <span>Get one at {PROVIDERS[p].keyUrl}</span>
                    {savedKeys[p] && (
                      <button onClick={() => saveKey(p, '')} className="underline">Remove</button>
                    )}
                  </div>
                </div>
              ))}
              <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="font-medium">Cost meter</p>
                <p className="text-xs opacity-60">Approximate spend on your keys: ${total.toFixed(4)} so far on this phone.</p>
                <label className="mt-2 flex items-center gap-2">
                  <input type="checkbox" checked={showCost.session} onChange={() => toggleCost('session')} /> Show this call's cost
                </label>
                <label className="mt-1 flex items-center gap-2">
                  <input type="checkbox" checked={showCost.total} onChange={() => toggleCost('total')} /> Show total cost
                </label>
              </div>
              <div className="flex gap-2">
                <select value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model" className="min-w-0 flex-1 rounded bg-slate-900 px-2 py-1.5">
                  {models.length === 0 && <option value="">— save a key to load models —</option>}
                  {models.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                <select value={voice} onChange={(e) => setVoice(e.target.value)} aria-label="Voice" className="rounded bg-slate-900 px-2 py-1.5">
                  {PROVIDERS[provider].voices.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </div>
            </div>
          }
          avatar={
            <div className="space-y-3 text-sm">
            <label className="block">
              Tutor avatar
              <select
                value={avId}
                onChange={async (e) => {
                  const id = e.target.value
                  if (id === 'custom' && !(await store.fileGet(CUSTOM_FILE))) fileRef.current?.click()
                  else pickAvatar(id)
                }}
                className="mt-1 w-full rounded bg-slate-900 px-2 py-1.5"
              >
                {Object.entries(AVATARS).map(([id, a]) => (
                  <option key={id} value={id}>{a.label}</option>
                ))}
              </select>
            </label>
            <input ref={fileRef} type="file" accept=".glb,model/gltf-binary" hidden onChange={(e) => (uploadAvatar(e.target.files?.[0]), (e.target.value = ''))} />
            <details className="text-xs opacity-80">
              <summary className="cursor-pointer">Make your own avatar</summary>
              <ol className="mt-1 list-decimal space-y-1 pl-4">
                <li>
                  From a selfie: open <a href="https://avaturn.me" className="underline">avaturn.me</a>, create your avatar, then download it as{' '}
                  <b>GLB</b> (free for personal use).
                </li>
                <li>
                  Or build one in Blender (free, CC0 assets) with our{' '}
                  <a href="https://github.com/jawadtrader22/bolo-ai/tree/main/tools/avatar" className="underline">recipe</a>.
                </li>
                <li>
                  <button onClick={() => fileRef.current?.click()} className="underline">Upload the .glb</button> — it stays on this phone.
                  It needs a Mixamo-style skeleton and ARKit + viseme blend shapes for lip-sync.
                </li>
              </ol>
            </details>
            </div>
          }
        />
      )}

      {lesson && status === 'live' && (
        <p key={lesson} className="pointer-events-none absolute inset-x-0 top-[max(4rem,calc(env(safe-area-inset-top)+3.5rem))] z-20 mx-auto w-fit max-w-[80%] truncate rounded-full bg-black/60 px-3 py-1 text-xs backdrop-blur animate-[fade_.3s_ease-out]">
          {lesson}
        </p>
      )}

      {caption && status === 'idle' && !menuOpen && (
        <p className="pointer-events-none absolute inset-x-8 top-[max(4rem,calc(env(safe-area-inset-top)+3.5rem))] z-20 mx-auto max-w-sm rounded-2xl bg-white/95 px-4 py-2 text-center text-sm text-slate-900 shadow-lg animate-[fade_.3s_ease-out]">
          {caption}
        </p>
      )}

      {keyPopup && profile && !adding && status === 'idle' && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-40 flex items-end bg-black/50 sm:items-center sm:justify-center">
          <div className="w-full space-y-3 rounded-t-3xl bg-slate-900 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm shadow-2xl ring-1 ring-white/10 sm:max-w-md sm:rounded-3xl">
            <p className="text-lg font-semibold">{keyBad ? 'Your API key is not working' : 'Connect Aria (one time, 2 min)'}</p>
            <p className="text-xs opacity-70">
              {keyBad
                ? 'The saved key was rejected. It may be wrong, deleted or out of quota. Paste a new one:'
                : 'Aria needs an AI key to talk. A Gemini key is free and needs no card.'}
            </p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>
                Open{' '}
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener" className="font-semibold text-emerald-400 underline">
                  Google AI Studio ↗
                </a>{' '}
                and sign in with Google.
              </li>
              <li>Tap <b>Create API key</b> and copy it.</li>
              <li>Paste it here and tap Save. It stays on this phone only.</li>
            </ol>
            <div className="flex gap-2">
              <input
                type="password"
                value={drafts.gemini}
                onChange={(e) => setDrafts((d) => ({ ...d, gemini: e.target.value.trim() }))}
                placeholder="Paste your Gemini key"
                className="min-w-0 flex-1 rounded-lg bg-slate-950 px-3 py-2.5"
              />
              <button onClick={saveFirstKey} disabled={!drafts.gemini} className="rounded-lg bg-emerald-600 px-4 font-semibold disabled:opacity-40">
                Save
              </button>
            </div>
            <div className="flex items-center justify-between pt-1 text-xs">
              <button onClick={() => (setKeyPopup(false), setMenuStart('ai'), setMenuOpen(true))} className="underline opacity-70">
                I have an OpenAI or Grok key
              </button>
              <button onClick={() => setKeyPopup(false)} className="rounded-full bg-white/10 px-4 py-2">Later</button>
            </div>
          </div>
        </div>
      )}

      {profile && !adding && !keyPopup && status === 'idle' && <AutoUpdate />}

      {practice && profile && status === 'idle' && (
        <Practice profile={profile} sessions={sessions} geminiKey={savedKeys.gemini} onClose={() => (setPractice(false), setSessionsVer((v) => v + 1))} />
      )}
      {report && profile && status === 'idle' && !practice && (
        <Report
          s={report}
          name={profile.name}
          onClose={() => setReport(null)}
          onPractice={() => (setReport(null), setPractice(true))}
          onRemind={() => setRemind('20:00', remindCtx())}
        />
      )}

      {status !== 'idle' && (!profile || store.prefsOf(profile).subtitles) && (
      <div
        ref={subsRef}
        onWheel={() => (touchedAt.current = Date.now())}
        onTouchMove={() => (touchedAt.current = Date.now())}
        onPointerDown={() => (touchedAt.current = Date.now())}
        onScroll={(e) => {
          const d = e.currentTarget
          if (d.scrollHeight - d.scrollTop - d.clientHeight < 40) (stick.current = true), setBehind(false) // back at the newest line: follow again
          else if (Date.now() - touchedAt.current < 1000) (stick.current = false), setBehind(true) // only the learner's own scroll stops following
        }}
        className={`absolute inset-x-0 ${typing && live ? 'bottom-40' : 'bottom-24'} max-h-[30dvh] space-y-1.5 overflow-y-auto overscroll-contain px-3 pt-10 [mask-image:linear-gradient(to_bottom,transparent,black_2.5rem)]`}
      >
        {lines.map((l, i) => (
          <p key={i} dir="auto" className={`w-fit max-w-[90%] rounded-lg px-3 py-1.5 text-sm leading-relaxed ${l.who === 'you' ? 'ml-auto bg-violet-600' : 'bg-white text-slate-900'}`}>
            {l.who === 'you'
              ? l.text
              : marks(l.text).map((m, j) =>
                  m.k ? (
                    <mark key={j} className={`rounded-md px-1.5 py-0.5 font-bold [box-decoration-break:clone] ${m.k === 'say' ? 'bg-emerald-200 text-emerald-950' : 'bg-amber-200 text-amber-950'}`}>
                      {m.k === 'say' && '🔁 '}{m.t}
                    </mark>
                  ) : (
                    m.t
                  ),
                )}
          </p>
        ))}
      </div>
      )}

      {behind && status !== 'idle' && (
        <button onClick={toLatest} className={`absolute left-1/2 z-10 -translate-x-1/2 ${typing && live ? 'bottom-[10.5rem]' : 'bottom-[6.5rem]'} rounded-full bg-white/95 px-3 py-1.5 text-xs font-semibold text-slate-900 shadow-lg animate-[fade_.2s_ease-out]`}>
          ↓ Latest
        </button>
      )}

      {error && <p className="absolute inset-x-3 bottom-24 rounded bg-red-600/90 px-3 py-1 text-xs">{error}</p>}

      {profile && !adding && (
      <div className="absolute inset-x-0 bottom-0 p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {typing && live && (
        <form onSubmit={sendTyped} className="mb-3 flex gap-2">
          <input
            autoFocus
            value={msg}
            onChange={(e) => setMsg(e.target.value)}
            placeholder="Type to Aria…"
            enterKeyHint="send"
            className="min-w-0 flex-1 rounded-full bg-slate-900/90 px-4 py-2.5 text-sm"
          />
          <button disabled={!msg.trim()} className="rounded-full bg-violet-600 px-4 font-semibold disabled:opacity-40">Send</button>
        </form>
      )}
      <div className="flex items-center justify-center gap-4">
        {live && (
          <button onClick={() => setTyping((t) => !t)} aria-label={typing ? 'Hide keyboard' : 'Type a message'} className={`size-14 rounded-full text-2xl ${typing ? 'bg-violet-600' : 'bg-slate-700'}`}>
            ⌨️
          </button>
        )}
        {live && (
          <button onClick={toggleMute} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} className={`size-14 rounded-full text-2xl ${muted ? 'bg-amber-500' : 'bg-slate-700'}`}>
            {muted ? '🔇' : '🎙️'}
          </button>
        )}
        <button
          onClick={live ? stop : start}
          disabled={status === 'loading' || status === 'connecting' || saving || (!live && (!apiKey || !model || !profile))}
          className={`h-14 rounded-full px-8 font-semibold disabled:opacity-40 ${live ? 'bg-red-600' : 'bg-emerald-600'}`}
        >
          {live ? 'End lesson' : status === 'connecting' ? 'Connecting…' : 'Talk with Aria'}
        </button>
      </div>
      </div>
      )}

      {ask && (
        <div role="dialog" aria-modal="true" onClick={() => setAsk(null)} className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6 backdrop-blur-sm">
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-xs rounded-2xl bg-slate-900 p-5 text-center shadow-2xl ring-1 ring-white/10">
            <p className="text-lg font-semibold">{ask === 'end' ? 'End this lesson?' : 'Leave Bolo AI?'}</p>
            <p className="mt-1 text-sm opacity-70">{ask === 'end' ? 'Your progress so far will be saved.' : 'Your lessons and progress are saved on this phone.'}</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button onClick={() => setAsk(null)} className="rounded-full bg-white/10 py-2.5">{ask === 'end' ? 'Keep talking' : 'Stay'}</button>
              <button
                onClick={() => (setAsk(null), ask === 'end' ? stop() : exitApp())}
                className={`rounded-full py-2.5 font-semibold ${ask === 'end' ? 'bg-red-600' : 'bg-emerald-600'}`}
              >
                {ask === 'end' ? 'End lesson' : 'Exit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {TEST && live && (
        <div className="absolute left-3 top-14 flex flex-col gap-1 text-xs">
          {['hello', 'mistake', 'interrupt'].map((n) => (
            <button key={n} onClick={() => mic.current?.inject(`./test-audio/${n}.wav`)} className="rounded bg-sky-700 px-2 py-1">
              say: {n}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
