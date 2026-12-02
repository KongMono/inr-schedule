// Web Push ฝั่ง browser — ลงทะเบียน service worker, subscribe/unsubscribe, และสั่ง server แจ้งเตือนหลังแก้ตาราง

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
export const PUSH_NAME_KEY = 'inr-schedule:pushName'

// สาเหตุที่เปิดแจ้งเตือนไม่สำเร็จ — ให้ UI บอก user ได้ตรงจุด
export type PushFailure = 'push-service' | 'server'
export class PushError extends Error {
  constructor(public reason: PushFailure, message: string) { super(message) }
}

export type PushStatus =
  | 'unconfigured' // ยังไม่ได้ตั้ง VAPID key
  | 'unsupported'  // browser ไม่รองรับ
  | 'ios-install'  // iPhone/iPad ต้อง Add to Home Screen ก่อนถึงจะรับ push ได้
  | 'denied'       // user ปิดสิทธิ์แจ้งเตือนไว้
  | 'off'
  | 'on'

function urlBase64ToUint8Array(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent)
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

async function registration() {
  return navigator.serviceWorker.register('/sw.js')
}

export async function pushStatus(): Promise<PushStatus> {
  if (!VAPID_PUBLIC_KEY) return 'unconfigured'
  if (isIOS() && !isStandalone()) return 'ios-install'
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  try {
    const sub = await (await registration()).pushManager.getSubscription()
    return sub ? 'on' : 'off'
  } catch {
    return 'unsupported'
  }
}

// ขอสิทธิ์ + subscribe + ส่งให้ server เก็บคู่กับชื่อ. คืนสถานะใหม่
export async function subscribePush(name: string): Promise<PushStatus> {
  if (!VAPID_PUBLIC_KEY) return 'unconfigured'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off'
  const reg = await registration()
  let sub: PushSubscription
  try {
    sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) }))
  } catch (e) {
    // เช่น Brave ที่ปิด "Use Google services for push messaging" → "push service error"
    console.error('[push] browser subscribe failed:', e)
    throw new PushError('push-service', e instanceof Error ? `${e.name}: ${e.message}` : String(e))
  }
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON(), name }),
  }).catch((e) => {
    console.error('[push] server request failed:', e)
    return null
  })
  if (!res || !res.ok) {
    // server เก็บไม่ได้ → ยกเลิก subscription ฝั่ง browser ไม่ให้ค้างสถานะ "เปิด" ทั้งที่ไม่มีใครส่งหา
    await sub.unsubscribe().catch(() => {})
    console.error('[push] server rejected subscription:', res?.status)
    throw new PushError('server', `subscribe failed (${res?.status ?? 'network'})`)
  }
  try { localStorage.setItem(PUSH_NAME_KEY, name) } catch {}
  return 'on'
}

export async function unsubscribePush(): Promise<PushStatus> {
  const sub = await (await registration()).pushManager.getSubscription()
  if (sub) {
    await fetch('/api/push/subscribe', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => {})
    await sub.unsubscribe().catch(() => {})
  }
  try { localStorage.removeItem(PUSH_NAME_KEY) } catch {}
  return 'off'
}

// เรียกหลังแก้ตารางเสร็จ — fire-and-forget (server เทียบ diff เองและส่งเฉพาะคนที่เวรเปลี่ยน)
export function notifyScheduleChanged(month: number, thaiYear: number) {
  fetch('/api/push/notify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ month, thaiYear }),
    keepalive: true,
  }).catch(() => {})
}
