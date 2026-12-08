import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { TalkingHead } from '@met4citizen/talkinghead'
import { HeadAudio } from '@met4citizen/headaudio/dist/headaudio.min.mjs'
import headWorkletUrl from '@met4citizen/headaudio/dist/headworklet.min.mjs?url'
import visemeModelUrl from '@met4citizen/headaudio/dist/model-en-mixed.bin?url'

export type Avatar = Awaited<ReturnType<typeof createAvatar>>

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

// One TalkingHead per call screen. Model audio is streamed in as 16-bit PCM;
// lip-sync comes from HeadAudio (audio-driven), since realtime models give no viseme timings.
export async function createAvatar(el: HTMLElement, url: string, onSpeaking: (on: boolean) => void, baseline: Record<string, number> = {}) {
  const head = new TalkingHead(el, {
    lipsyncModules: [], // text-driven lip-sync unused
    // Fixed 24 kHz context (Gemini + OpenAI realtime both output 24 kHz PCM). Without it, streamStart()
    // recreates the context at the stream rate and orphans the HeadAudio node → no lip-sync.
    audioCtx: new AudioContext({ sampleRate: 24000 }),
    cameraView: 'upper', // video-call framing: face + shoulders
    cameraDistance: 0.6, // pull back so portrait phones don't crop the face
    cameraY: -0.1,
    avatarMood: 'happy',
    modelFPS: 30,
    lightAmbientIntensity: 0, // room HDRI does the fill light
    lightDirectColor: 0xfff0e0, // soft warm key light
    lightDirectIntensity: 4,
    avatarIdleEyeContact: 0.6, // looks at learner more, feels like a call
    avatarSpeakingEyeContact: 0.8,
  })
  await head.showAvatar({ url, body: 'F', avatarMood: 'happy', lipsyncLang: 'en', baseline })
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
      el.replaceChildren()
    },
  }
}
