import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { TalkingHead } from '@met4citizen/talkinghead'
import { HeadAudio } from '@met4citizen/headaudio/dist/headaudio.min.mjs'
import headWorkletUrl from '@met4citizen/headaudio/dist/headworklet.min.mjs?url'
import visemeModelUrl from '@met4citizen/headaudio/dist/model-en-mixed.bin?url'

export type Avatar = Pick<Awaited<ReturnType<typeof createAvatar>>, 'play' | 'say' | 'endTurn' | 'interrupt' | 'dispose' | 'view'> & { head: { audioCtx: AudioContext } }

// Real room light (CC0 HDRI, polyhaven.com 'wooden_lounge') replaces TalkingHead's synthetic studio light.
// The blurred photo behind her (public/env/room-bg.jpg, cropped from the same HDRI) is plain CSS in App.
async function setRoom(head: any, hdrUrl: string) {
  const hdr = await new HDRLoader().loadAsync(hdrUrl)
  hdr.mapping = THREE.EquirectangularReflectionMapping
  const s = head.scene as THREE.Scene
  s.environment = hdr
  head.renderer.toneMappingExposure = 0.8
  // Hair cards: alpha-to-coverage removes the jagged "comb" edges on transparent strands.
  s.traverse((o: any) => {
    if (o.isMesh && (o.material.transparent || o.material.alphaTest > 0)) {
      o.material.alphaToCoverage = true
      o.material.needsUpdate = true
    }
  })
}

// Camera height per screen state. Measured eye line on a 375x812 portrait: 0.5 → ~23% from top, 0.3 → ~33%.
// Call uses 0.5 too: face, neck and collar stay above the subtitles (max 30dvh) like a real video call.
// Keeps the face above the Home sheet (idle) and above the subtitles (call).
export const FACE_Y = { idle: 0.5, call: 0.5 }
export const HAPPY = {
  mouthSmile: 0.75, cheekSquintLeft: 0.4, cheekSquintRight: 0.4, eyeSquintLeft: 0.15, eyeSquintRight: 0.15,
  mouthDimpleLeft: 0.2, mouthDimpleRight: 0.2, mouthUpperUpLeft: 0.08, mouthUpperUpRight: 0.08, browInnerUp: 0.12,
}

// One TalkingHead per call screen. Model audio is streamed in as 16-bit PCM;
// lip-sync comes from HeadAudio (audio-driven), since realtime models give no viseme timings.
export async function createAvatar(el: HTMLElement, url: string, onSpeaking: (on: boolean) => void, baseline: Record<string, number> = {}, happyOverride: Record<string, number> = {}) {
  const head = new TalkingHead(el, {
    lipsyncModules: [], // text-driven lip-sync unused
    // Fixed 24 kHz context (Gemini + OpenAI realtime both output 24 kHz PCM). Without it, streamStart()
    // recreates the context at the stream rate and orphans the HeadAudio node → no lip-sync.
    audioCtx: new AudioContext({ sampleRate: 24000 }),
    cameraView: 'upper', // video-call framing: face + shoulders
    cameraDistance: 0.6, // pull back so portrait phones don't crop the face
    cameraY: FACE_Y.idle, // face high on screen; UI panels live below it
    avatarMood: 'happy',
    modelFPS: 30,
    lightAmbientIntensity: 0, // room HDRI does the fill light
    lightDirectColor: 0xfff0e0, // soft warm key light
    lightDirectIntensity: 4,
    avatarIdleEyeContact: 0.75, // mostly looks at the learner, still glances away naturally
    avatarSpeakingEyeContact: 0.9, // talking = holding eye contact, like a real video call
  })
  try {
    await head.showAvatar({ url, body: 'F', avatarMood: 'happy', lipsyncLang: 'en', baseline })
  } catch (e) {
    // bad/incompatible GLB (e.g. a learner's own upload): leave nothing behind
    head.stop()
    head.renderer.domElement.remove()
    head.audioCtx.close()
    throw e
  }
  // Warmer "happy" than TalkingHead's default (smile 0.2): real smile, smiling eyes, dimples.
  // Mood baseline wins over avatar baseline, so tune the mood itself. Visemes still add on top while talking.
  const happy = head.animMoods.happy
  happy.baseline = { ...happy.baseline, ...HAPPY, ...happyOverride }
  head.setMood('happy')
  await setRoom(head, './env/wooden_lounge.hdr')
  if (import.meta.env.DEV) (window as any).head = head // live tuning from devtools

  await head.audioCtx.audioWorklet.addModule(headWorkletUrl)
  const headaudio = new HeadAudio(head.audioCtx, { visemeMinMs: 100 })
  await headaudio.loadModel(visemeModelUrl)
  head.audioSpeechGainNode.connect(headaudio)
  headaudio.onvalue = (key: string, value: number) => {
    Object.assign(head.mtAvatar[key], { newvalue: value, needsUpdate: true })
  }
  head.opt.update = headaudio.update.bind(headaudio)
  if (import.meta.env.DEV) (window as any).headaudio = headaudio
  let lastEnded = 0
  headaudio.onended = () => (lastEnded = Date.now())
  headaudio.onstarted = () => {
    if (Date.now() - lastEnded > 400) head.lookAtCamera(500) // new sentence → eye contact
  }

  let rate = 0
  return {
    head,
    /** Camera height for the Home screen (idle) or a call. */
    view(call: boolean) {
      head.setView('upper', { cameraY: call ? FACE_Y.call : FACE_Y.idle })
    },
    /** Queue one chunk of model speech (16-bit LE PCM). */
    async play(pcm: ArrayBuffer, sampleRate: number) {
      if (head.audioCtx.state === 'suspended') await head.audioCtx.resume()
      if (rate !== sampleRate) {
        rate = sampleRate
        await head.streamStart(
          { sampleRate, lipsyncType: 'visemes', waitForAudioChunks: true },
          () => onSpeaking(true),
          () => onSpeaking(false),
        )
      }
      head.streamAudio({ audio: pcm })
    },
    /** Speak a pre-recorded clip (same lip-sync path as live speech). Resolves with its length in seconds. */
    async say(url: string) {
      const buf = await head.audioCtx.decodeAudioData(await (await fetch(url)).arrayBuffer())
      const f = buf.getChannelData(0)
      const pcm = new Int16Array(f.length)
      for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-1, Math.min(1, f[i])) * 0x7fff
      await this.play(pcm.buffer, buf.sampleRate)
      this.endTurn()
      return buf.duration
    },
    /** Model turn finished: let queued audio drain. */
    endTurn() {
      if (rate) head.streamNotifyEnd()
    },
    /** User barged in: cut speech now. */
    interrupt() {
      if (rate) head.streamInterrupt()
      onSpeaking(false)
    },
    dispose() {
      if (rate) head.streamStop()
      head.stop()
      head.audioCtx.close()
      head.renderer.domElement.remove() // only our canvas: the next avatar may already be in el
    },
  }
}
