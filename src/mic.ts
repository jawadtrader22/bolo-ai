// Captures mic (or a test clip) as mono 16-bit PCM (16 kHz Gemini, 24 kHz OpenAI/Grok) in 1600-sample chunks.
const WORKLET = `
class PcmCapture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Int16Array(1600); this.n = 0 }
  process(inputs) {
    const ch = inputs[0][0]
    for (let i = 0; i < 128; i++) {
      const s = ch ? Math.max(-1, Math.min(1, ch[i])) : 0 // no input (clip ended) = silence, so server VAD sees end of speech
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff
      if (this.n === this.buf.length) {
        this.port.postMessage(this.buf.buffer, [this.buf.buffer])
        this.buf = new Int16Array(1600); this.n = 0
      }
    }
    return true
  }
}
registerProcessor('pcm-capture', PcmCapture)`

// Silence gate: only speech (plus a short lead-in and tail) is sent, because Gemini bills silent audio too.
// ponytail: fixed dB threshold; add noise-floor auto-calibration if noisy rooms misfire.
export const GATE_DB = -50
const TAIL_MS = 700 // keep sending this long after speech stops, so words aren't clipped
const LEAD_CHUNKS = 2 // ~200 ms buffered before speech starts

export function createGate(on: { audio(pcm: ArrayBuffer): void; speech(): void; speechEnd(): void }, rate = 16000) {
  let lead: ArrayBuffer[] = []
  let open = false
  let quietMs = 0
  return (pcm: ArrayBuffer) => {
    const s = new Int16Array(pcm)
    let sum = 0
    for (const v of s) sum += v * v
    const db = 20 * Math.log10(Math.sqrt(sum / s.length) / 32768 + 1e-9)
    if (db > GATE_DB) {
      if (!open) {
        open = true
        lead.forEach(on.audio)
        lead = []
        on.speech()
      }
      quietMs = 0
      on.audio(pcm)
    } else if (open) {
      on.audio(pcm)
      quietMs += s.length / (rate / 1000)
      if (quietMs >= TAIL_MS) {
        open = false
        on.speechEnd()
      }
    } else {
      lead.push(pcm)
      if (lead.length > LEAD_CHUNKS) lead.shift()
    }
  }
}

export async function startMic(on: Parameters<typeof createGate>[0], useTestInput = false, rate = 16000) {
  const ctx = new AudioContext({ sampleRate: rate })
  await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })))
  const node = new AudioWorkletNode(ctx, 'pcm-capture')
  let muted = false
  const gate = createGate(on, rate)
  node.port.onmessage = (e) => !muted && gate(e.data) // muted = send nothing
  const sink = ctx.createGain()
  sink.gain.value = 0
  node.connect(sink).connect(ctx.destination) // keep the graph pulled

  let stream: MediaStream | null = null
  if (!useTestInput) {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    })
    ctx.createMediaStreamSource(stream).connect(node)
  }

  return {
    setMuted(m: boolean) {
      muted = m
      stream?.getAudioTracks().forEach((t) => (t.enabled = !m))
    },
    /** Test mode: play a clip into the "mic" as if the user spoke it. */
    async inject(url: string) {
      const buf = await ctx.decodeAudioData(await (await fetch(url)).arrayBuffer())
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.connect(node)
      src.start()
    },
    stop() {
      stream?.getTracks().forEach((t) => t.stop())
      ctx.close()
    },
  }
}

/** Records one utterance (stops itself ~0.7 s after the learner stops talking, or at maxMs) as base64 16 kHz WAV. */
export async function recordOnce(maxMs = 12000) {
  const chunks: Int16Array[] = []
  let done!: () => void
  const finished = new Promise<void>((r) => (done = r))
  const m = await startMic({ audio: (p) => chunks.push(new Int16Array(p.slice(0))), speech: () => {}, speechEnd: () => done() })
  const t = setTimeout(done, maxMs)
  await finished
  clearTimeout(t)
  m.stop()
  const n = chunks.reduce((k, c) => k + c.length, 0)
  const v = new DataView(new ArrayBuffer(44 + n * 2))
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF'), v.setUint32(4, 36 + n * 2, true), str(8, 'WAVEfmt '), v.setUint32(16, 16, true), v.setUint16(20, 1, true)
  v.setUint16(22, 1, true), v.setUint32(24, 16000, true), v.setUint32(28, 32000, true), v.setUint16(32, 2, true), v.setUint16(34, 16, true)
  str(36, 'data'), v.setUint32(40, n * 2, true)
  let o = 44
  for (const c of chunks) for (const s of c) v.setInt16(o, s, true), (o += 2)
  const bytes = new Uint8Array(v.buffer)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { b64: btoa(bin), seconds: n / 16000 }
}
