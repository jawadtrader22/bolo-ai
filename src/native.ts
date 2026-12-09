import { LocalNotifications } from '@capacitor/local-notifications'
import { Share } from '@capacitor/share'

export const SITE = 'https://jawadtrader22.github.io/bolo-ai/'

/** Share text via the phone's share sheet (browser: Web Share, else copy). */
export async function share(text: string) {
  try {
    await Share.share({ text, url: SITE, dialogTitle: 'Share' })
  } catch {
    await navigator.clipboard?.writeText(`${text} ${SITE}`)
    alert('Copied! Paste it anywhere to share.')
  }
}

// ---- Daily reminder. "HH:MM" in localStorage, '' = off.
// Instead of one repeating alarm we schedule the next 7 days and redo it on every app open / lesson,
// so a day the learner already practised gets no nagging notification.
export const getRemind = () => localStorage.getItem('bolo.remind') ?? ''
const IDS = [1, 2, 3, 4, 5, 6, 7]

export async function setRemind(time: string, ctx: Parameters<typeof reschedule>[0]) {
  if (time && (await LocalNotifications.requestPermissions()).display !== 'granted') {
    alert('Notifications are blocked. Allow them for Bolo AI in phone Settings → Apps.')
    return false
  }
  if (time) localStorage.setItem('bolo.remind', time)
  else localStorage.removeItem('bolo.remind')
  await reschedule(ctx)
  return true
}

export async function reschedule(ctx: { name: string; streak: number; due: number; doneToday: boolean }) {
  try {
    await LocalNotifications.cancel({ notifications: IDS.map((id) => ({ id })) })
    const t = getRemind()
    if (!t) return
    const [h, m] = t.split(':').map(Number)
    const body = ctx.streak > 1 ? `5 minutes with Aria keeps your 🔥 ${ctx.streak}-day streak alive.` : '5 minutes of speaking today makes a big difference.'
    const notifications = IDS.map((id, d) => {
      const at = new Date()
      at.setDate(at.getDate() + d)
      at.setHours(h, m, 0, 0)
      return { id, at, title: `Time to practise, ${ctx.name}!`, body: d === 0 && ctx.due ? `${ctx.due} practice cards are waiting. ${body}` : body }
    })
      .filter((n, d) => n.at.getTime() > Date.now() && !(d === 0 && ctx.doneToday))
      .map(({ at, ...n }) => ({ ...n, schedule: { at, allowWhileIdle: true } }))
    if (notifications.length) await LocalNotifications.schedule({ notifications })
  } catch (e) {
    console.warn('reminder', e) // web without Notification permission, etc.
  }
}
