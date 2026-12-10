// Achievement share card: drawn by the app from the learner's saved data, shared as an image
// (numbers can't be edited in the share sheet like plain text can). 1080×1350 = 4:5, full size in feeds and chats.
import { useEffect, useState } from 'react'
import { SITE, shareImage } from './native'
import { useBack } from './back'

export type Card = {
  kicker: string // e.g. LESSON COMPLETE
  title: string
  sub: string // who · level
  hero: { value: string; label: string; progress?: number }
  hero2?: { value: string; label: string } // e.g. IELTS band
  stats: [icon: string, value: string, label: string][]
  bars?: [label: string, value: number][] // 0-100
  chips?: [icon: string, got: boolean][] // badges; not-yet-earned ones drawn faint
  chipsLabel?: string
}

const W = 1080
const H = 1350
const M = 72
const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif'

function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, lines: number) {
  const out: string[] = []
  let line = ''
  for (const w of text.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w
    if (ctx.measureText(t).width <= max || !line) line = t
    else out.push(line), (line = w)
  }
  out.push(line)
  if (out.length > lines) out.splice(lines - 1, out.length, out.slice(lines - 1).join(' ').slice(0, 40) + '…')
  return out
}

const panel = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 36) => {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = 'rgba(255,255,255,0.08)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'
  ctx.lineWidth = 2
  ctx.stroke()
}

export async function drawCard(c: Card) {
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const ctx = cv.getContext('2d')!
  await document.fonts?.ready

  // background: deep green → indigo with two soft glows
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#04291f')
  bg.addColorStop(1, '#1e1b4b')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  for (const [x, y, r, col] of [[920, 140, 560, 'rgba(16,185,129,0.35)'], [120, 1220, 640, 'rgba(139,92,246,0.35)']] as const) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, col)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
  }

  // header: app icon + name, date
  try {
    const img = new Image()
    img.src = './icon.png'
    await img.decode()
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(M, M, 88, 88, 22)
    ctx.clip()
    ctx.drawImage(img, M, M, 88, 88)
    ctx.restore()
  } catch {
    /* no icon: name alone */
  }
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `800 46px ${FONT}`
  ctx.fillText('Bolo AI', M + 112, M + 44)
  ctx.font = `500 26px ${FONT}`
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fillText('AI English speaking tutor', M + 112, M + 82)
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  ctx.font = `600 26px ${FONT}`
  const dw = ctx.measureText(date).width + 44
  ctx.beginPath()
  ctx.roundRect(W - M - dw, M + 22, dw, 50, 25)
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.fill()
  ctx.fillStyle = '#fff'
  ctx.fillText(date, W - M - dw + 22, M + 56)

  // title block
  let y = 250
  ctx.font = `800 26px ${FONT}`
  ctx.fillStyle = '#6ee7b7'
  ctx.letterSpacing = '4px'
  ctx.fillText(c.kicker, M, y)
  ctx.letterSpacing = '0px'
  ctx.font = `800 64px ${FONT}`
  ctx.fillStyle = '#fff'
  for (const l of wrap(ctx, c.title, W - 2 * M, 2)) ctx.fillText(l, M, (y += 78))
  ctx.font = `500 32px ${FONT}`
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  ctx.fillText(c.sub, M, (y += 56))

  // hero panel: the big number (and a second one, e.g. IELTS band)
  y += 44
  const hy = y
  panel(ctx, M, hy, W - 2 * M, 250)
  const heroAt = (h: { value: string; label: string }, x: number, w: number) => {
    const g = ctx.createLinearGradient(x, hy, x + w, hy + 200)
    g.addColorStop(0, '#fde68a')
    g.addColorStop(1, '#f59e0b')
    ctx.fillStyle = g
    ctx.font = `900 120px ${FONT}`
    ctx.fillText(h.value, x + 48, hy + 150, w - 96)
    ctx.fillStyle = 'rgba(255,255,255,0.8)'
    ctx.font = `600 30px ${FONT}`
    ctx.fillText(h.label, x + 52, hy + 200, w - 96)
  }
  const half = (W - 2 * M) / 2
  heroAt(c.hero, M, c.hero2 ? half : W - 2 * M)
  if (c.hero2) {
    ctx.fillStyle = 'rgba(255,255,255,0.14)'
    ctx.fillRect(M + half, hy + 40, 2, 170)
    heroAt(c.hero2, M + half, half)
  }
  if (c.hero.progress !== undefined) {
    const px = M + 48
    const pw = W - 2 * M - 96
    ctx.beginPath()
    ctx.roundRect(px, hy + 218, pw, 12, 6)
    ctx.fillStyle = 'rgba(0,0,0,0.35)'
    ctx.fill()
    ctx.beginPath()
    ctx.roundRect(px, hy + 218, Math.max(12, pw * Math.min(1, c.hero.progress)), 12, 6)
    ctx.fillStyle = '#fbbf24'
    ctx.fill()
  }

  // stat tiles
  y = hy + 250 + 32
  const n = c.stats.length
  const gap = 24
  const tw = (W - 2 * M - gap * (n - 1)) / n
  c.stats.forEach(([icon, value, label], i) => {
    const x = M + i * (tw + gap)
    panel(ctx, x, y, tw, 190, 30)
    ctx.textAlign = 'center'
    ctx.font = `48px ${FONT}`
    ctx.fillStyle = '#fff'
    ctx.fillText(icon, x + tw / 2, y + 62)
    ctx.font = `800 54px ${FONT}`
    ctx.fillText(value, x + tw / 2, y + 128, tw - 24)
    ctx.font = `500 24px ${FONT}`
    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    ctx.fillText(label, x + tw / 2, y + 166, tw - 24)
    ctx.textAlign = 'left'
  })
  y += 190 + 48

  // score bars or badge chips
  if (c.bars?.length) {
    for (const [label, v] of c.bars.slice(0, 3)) {
      ctx.font = `600 28px ${FONT}`
      ctx.fillStyle = '#fff'
      ctx.fillText(label, M, y + 10)
      ctx.textAlign = 'right'
      ctx.fillText(String(Math.round(v)), W - M, y + 10)
      ctx.textAlign = 'left'
      ctx.beginPath()
      ctx.roundRect(M + 220, y - 10, W - 2 * M - 300, 20, 10)
      ctx.fillStyle = 'rgba(255,255,255,0.12)'
      ctx.fill()
      ctx.beginPath()
      ctx.roundRect(M + 220, y - 10, Math.max(20, (W - 2 * M - 300) * Math.min(1, v / 100)), 20, 10)
      ctx.fillStyle = v >= 70 ? '#10b981' : v >= 45 ? '#fbbf24' : '#f87171'
      ctx.fill()
      y += 58
    }
  } else if (c.chips?.length) {
    ctx.font = `600 26px ${FONT}`
    ctx.fillStyle = 'rgba(255,255,255,0.7)'
    ctx.fillText(c.chipsLabel ?? '', M, y + 4)
    y += 30
    ctx.font = `56px ${FONT}`
    c.chips.slice(0, 16).forEach(([e, got], i) => {
      ctx.globalAlpha = got ? 1 : 0.22
      ctx.fillText(e, M + (i % 8) * 117, y + 62 + Math.floor(i / 8) * 92)
    })
    ctx.globalAlpha = 1
  }

  // footer: where to get it
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  ctx.fillRect(M, H - 150, W - 2 * M, 2)
  ctx.font = `700 30px ${FONT}`
  ctx.fillStyle = '#fff'
  ctx.fillText('Learn English by speaking — free', M, H - 92)
  ctx.font = `600 28px ${FONT}`
  ctx.fillStyle = '#6ee7b7'
  ctx.fillText(SITE.replace(/^https:\/\//, '').replace(/\/$/, ''), M, H - 52)
  ctx.textAlign = 'right'
  ctx.font = `600 24px ${FONT}`
  ctx.fillStyle = 'rgba(255,255,255,0.6)'
  ctx.fillText('Made in the Bolo AI app', W - M, H - 72)
  ctx.textAlign = 'left'
  return cv
}

/** Preview of the card with a Share button: the learner sees exactly what goes out. */
export function SharePreview({ card, onClose }: { card: Card; onClose(): void }) {
  useBack(true, onClose)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    drawCard(card).then((cv) => setUrl(cv.toDataURL('image/png')))
  }, [card])
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-black/80 p-5 backdrop-blur-sm">
      {url ? (
        <img src={url} alt="Your achievement card" className="max-h-[70dvh] w-auto max-w-full rounded-2xl shadow-2xl ring-1 ring-white/10" />
      ) : (
        <p className="opacity-70">Making your card…</p>
      )}
      <div className="flex w-full max-w-sm gap-2">
        <button onClick={onClose} className="flex-1 rounded-full bg-white/10 py-3">Cancel</button>
        <button
          disabled={!url || busy}
          onClick={async () => {
            setBusy(true)
            await shareImage(url, `Learn English by speaking with an AI tutor — free: ${SITE}`)
            setBusy(false)
          }}
          className="flex-[2] rounded-full bg-emerald-600 py-3 font-semibold disabled:opacity-50"
        >
          {busy ? 'Opening…' : '📤 Share image'}
        </button>
      </div>
    </div>
  )
}
