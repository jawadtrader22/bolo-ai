// Painted 2D Aria: one OpenAI-made portrait + 4 small patches (mouth mid/open/oo, eyes closed).
// Lip-sync = loudness (open) + low spectral centroid (rounded "oo"); plus blink, breathing, sway, hair wave.
// Same interface as createAvatar, so the rest of the app doesn't care which one is on screen. ~170 KB total.
// ponytail: loudness lip-sync, not visemes; HeadAudio visemes → patch mapping if it ever looks too "flip-book".

const IMG_W = 1024
const IMG_H = 1536
const MOUTH = [407, 535, 240, 190] // x, y, w, h in the portrait
const EYES = [330, 360, 360, 120]
// Face-centre height per screen state, as a fraction of the stage (idle: above the Home sheet).
const FACE_AT = { idle: 0.2, call: 0.27 }

export async function createPuppet(el: HTMLElement, onSpeaking: (on: boolean) => void) {
  const root = document.createElement('div')
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:linear-gradient(135deg,#0f5d73,#13286b)'
  root.innerHTML = `
    <svg width="0" height="0" style="position:absolute"><filter id="aria2d-wave" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="0.004 0.012" numOctaves="2" seed="3"/>
      <feDisplacementMap in="SourceGraphic" scale="9" xChannelSelector="R" yChannelSelector="G"/></filter></svg>
    <div data-rig style="position:absolute;left:0;top:0;transform-origin:50% 95%;will-change:transform">
      <img data-k="base" src="./aria2d/base.webp" style="position:absolute;inset:0;width:100%;height:100%">
      <img src="./aria2d/base.webp" style="position:absolute;inset:0;width:100%;height:100%;filter:url(#aria2d-wave);-webkit-mask:url(./aria2d/hair.png) center/100% 100%;mask:url(./aria2d/hair.png) center/100% 100%">
      ${['mid', 'oo', 'open'].map((k) => patch(k, MOUTH)).join('')}
      ${patch('blink', EYES)}
    </div>`
  const rig = root.querySelector<HTMLElement>('[data-rig]')!
  const turb = root.querySelector('feTurbulence')!
  const part = (k: string) => root.querySelector<HTMLElement>(`[data-k="${k}"]`)!
  const [mid, oo, open, blink] = ['mid', 'oo', 'open', 'blink'].map(part)
  el.append(root)
  await Promise.all([...root.querySelectorAll('img')].map((i) => i.decode()))

  // cover the stage, face centre at faceAt of the height
  let faceAt = FACE_AT.idle
  const layout = () => {
    const W = el.clientWidth
    const H = el.clientHeight
    // big enough to cover, and to put the face (30% down the portrait) at faceAt without a gap below
    const s = Math.max(W / IMG_W, H / IMG_H, ((1 - faceAt) * H) / (0.7 * IMG_H)) * 1.04
    const top = Math.min(0, Math.max(H - IMG_H * s, H * faceAt - 0.3 * IMG_H * s))
    Object.assign(rig.style, { width: `${IMG_W * s}px`, height: `${IMG_H * s}px`, left: `${(W - IMG_W * s) / 2}px`, top: `${top}px` })
  }
  const ro = new ResizeObserver(layout)
  ro.observe(el)

  // audio: gapless queue of PCM chunks → analyser → speakers
  const audioCtx = new AudioContext({ sampleRate: 24000 })
  const an = audioCtx.createAnalyser()
  an.fftSize = 1024
  an.connect(audioCtx.destination)
  const td = new Float32Array(an.fftSize)
  const fd = new Uint8Array(an.frequencyBinCount)
  let srcs: AudioBufferSourceNode[] = []
  let until = 0
  let talking = false
  const setTalking = (on: boolean) => on !== talking && onSpeaking((talking = on))
  function queue(buf: AudioBuffer) {
    const src = audioCtx.createBufferSource()
    src.buffer = buf
    src.connect(an)
    const at = Math.max(audioCtx.currentTime + 0.02, until)
    src.start(at)
    until = at + buf.duration
    srcs.push(src)
    src.onended = () => {
      srcs = srcs.filter((x) => x !== src)
      if (!srcs.length) setTalking(false)
    }
    setTalking(true)
  }

  // animation
  const clamp = (x: number) => Math.max(0, Math.min(1, x))
  const ss = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a))
    return t * t * (3 - 2 * t)
  }
  let lvl = 0
  let round = 0
  let nod = 0
  let nextBlink = performance.now() + 1500
  let blinkAt = -1
  let raf = 0
  const tick = (now: number) => {
    let raw = 0
    let cen = 99
    if (srcs.length) {
      an.getFloatTimeDomainData(td)
      let s = 0
      for (const v of td) s += v * v
      raw = clamp(Math.sqrt(s / td.length) * 4.2)
      an.getByteFrequencyData(fd)
      let tot = 0
      let w = 0
      for (let i = 2; i < 120; i++) (tot += fd[i]), (w += fd[i] * i)
      if (tot) cen = w / tot
    }
    lvl += (raw - lvl) * (raw > lvl ? 0.55 : 0.28)
    round += ((raw > 0.1 && cen < 49 ? 1 : 0) - round) * 0.2
    const o = ss(0.5, 0.9, lvl)
    const m = ss(0.06, 0.32, lvl) * (1 - o)
    open.style.opacity = String(o)
    mid.style.opacity = String(m * (1 - round))
    oo.style.opacity = String(m * round)

    if (now > nextBlink) {
      blinkAt = now
      nextBlink = now + (Math.random() < 0.15 ? 320 : 2200 + Math.random() * 3800)
    }
    const bt = now - blinkAt
    blink.style.opacity = String(blinkAt < 0 ? 0 : bt < 70 ? bt / 70 : bt < 130 ? 1 : bt < 240 ? 1 - (bt - 130) / 110 : 0)

    const t = now / 1000
    nod += (lvl - nod) * 0.08
    const rot = Math.sin(t * 0.37) * 0.7 + Math.sin(t * 0.91) * 0.25 + nod * 1.2
    rig.style.transform = `translate(${Math.sin(t * 0.29) * 3}px,${Math.sin(t * 1.6) * 2.5 - nod * 4}px) rotate(${rot}deg) scale(${1 + Math.sin(t * 1.6) * 0.004})`
    turb.setAttribute('baseFrequency', `${0.004 + Math.sin(t * 0.5) * 0.0008} ${0.012 + Math.sin(t * 0.7) * 0.002}`)
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)

  return {
    head: { audioCtx },
    /** Face position for the Home screen (idle) or a call. */
    view(call: boolean) {
      faceAt = call ? FACE_AT.call : FACE_AT.idle
      layout()
    },
    async play(pcm: ArrayBuffer, sampleRate: number) {
      if (audioCtx.state === 'suspended') await audioCtx.resume()
      const i16 = new Int16Array(pcm)
      const buf = audioCtx.createBuffer(1, i16.length, sampleRate)
      const f = buf.getChannelData(0)
      for (let i = 0; i < i16.length; i++) f[i] = i16[i] / 0x8000
      queue(buf)
    },
    async say(url: string) {
      if (audioCtx.state === 'suspended') await audioCtx.resume()
      const buf = await audioCtx.decodeAudioData(await (await fetch(url)).arrayBuffer())
      queue(buf)
      return buf.duration
    },
    endTurn() {},
    interrupt() {
      for (const s of srcs) s.stop()
      srcs = []
      until = 0
      setTalking(false)
    },
    dispose() {
      cancelAnimationFrame(raf)
      ro.disconnect()
      for (const s of srcs) s.stop()
      audioCtx.close()
      root.remove()
    },
  }
}

function patch(k: string, [x, y, w, h]: number[]) {
  const p = (v: number, of: number) => `${(v / of) * 100}%`
  return `<img data-k="${k}" src="./aria2d/${k}.webp" style="position:absolute;opacity:0;will-change:opacity;left:${p(x, IMG_W)};top:${p(y, IMG_H)};width:${p(w, IMG_W)};height:${p(h, IMG_H)}">`
}
