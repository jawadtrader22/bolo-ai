import { LocalNotifications } from '@capacitor/local-notifications'
import { Share } from '@capacitor/share'
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'

export const SITE = 'https://jawadtrader22.github.io/bolo-ai/'

/** Share a PNG (data URL) with a short text: phone share sheet, Web Share with files, or download + copy. */
export async function shareImage(dataUrl: string, text: string) {
  const b64 = dataUrl.split(',')[1]
  try {
    if (Capacitor.isNativePlatform()) {
      const { uri } = await Filesystem.writeFile({ path: 'bolo-achievement.png', data: b64, directory: Directory.Cache })
      await Share.share({ text, files: [uri], dialogTitle: 'Share your achievement' })
      return
    }
    const file = new File([await (await fetch(dataUrl)).blob()], 'bolo-achievement.png', { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) return void (await navigator.share({ files: [file], text }))
    const a = Object.assign(document.createElement('a'), { href: dataUrl, download: 'bolo-achievement.png' })
    a.click()
    await navigator.clipboard?.writeText(text)
    alert('Image saved. The link is copied: paste it with the image.')
  } catch (e) {
    if ((e as Error).name !== 'AbortError' && !/cancel/i.test(String(e))) alert('Could not share: ' + (e as Error).message)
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
