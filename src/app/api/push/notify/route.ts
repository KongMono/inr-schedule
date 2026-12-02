import * as webpush from 'web-push'
import type { ScheduleData } from '@/data/schedule'
import { supabase } from '@/lib/supabase'
import { supabaseAdmin } from '@/lib/supabaseAdmin'
import { applyIdentity } from '@/lib/scheduleRepo'
import { describeChanges, diffMonth } from '@/lib/pushDiff'

// เรียกหลังแก้ตารางเสร็จ (ตอนกดล็อก) — server เทียบตารางปัจจุบันกับ snapshot ที่เคยแจ้งไว้เอง
// ไม่เชื่อข้อมูลจาก client → เรียกซ้ำ/ถูก spam ก็ไม่ส่งซ้ำ เพราะ snapshot ถูกอัปเดตก่อนส่ง (at-most-once)

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY
const SUBJECT = process.env.VAPID_SUBJECT ?? 'https://inr-schedule.vercel.app'

interface SubRow { endpoint: string; p256dh: string; auth: string; name: string }

export async function POST(req: Request) {
  if (!supabase || !supabaseAdmin || !PUBLIC_KEY || !PRIVATE_KEY) {
    return Response.json({ error: 'push not configured' }, { status: 503 })
  }
  const body = (await req.json().catch(() => null)) as { month?: unknown; thaiYear?: unknown } | null
  const month = Number(body?.month)
  const thaiYear = Number(body?.thaiYear)
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(thaiYear) || thaiYear < 2500 || thaiYear > 2700) {
    return Response.json({ error: 'invalid body' }, { status: 400 })
  }

  const cur = await supabase.from('schedules').select('data').eq('month', month).eq('thai_year', thaiYear).maybeSingle()
  if (cur.error || !cur.data?.data) return Response.json({ error: 'schedule not found' }, { status: 404 })
  const next = applyIdentity(cur.data.data as ScheduleData)

  const prevRow = await supabaseAdmin.from('push_state').select('data').eq('month', month).eq('thai_year', thaiYear).maybeSingle()
  if (prevRow.error) {
    console.error('[push] state read error:', prevRow.error.message)
    return Response.json({ error: 'state read failed' }, { status: 500 })
  }
  const prev = prevRow.data?.data ? applyIdentity(prevRow.data.data as ScheduleData) : undefined

  const changes = diffMonth(prev, next)
  const names = Object.keys(changes)
  if (prev && names.length === 0) return Response.json({ ok: true, changedPeople: 0, sent: 0 })

  // อัปเดต snapshot ก่อนส่ง (ครั้งแรก = baseline ไม่แจ้งใคร)
  const saved = await supabaseAdmin
    .from('push_state')
    .upsert({ month, thai_year: thaiYear, data: cur.data.data, updated_at: new Date().toISOString() }, { onConflict: 'month,thai_year' })
  if (saved.error) {
    console.error('[push] state save error:', saved.error.message)
    return Response.json({ error: 'state save failed' }, { status: 500 })
  }
  if (!prev) return Response.json({ ok: true, baseline: true, sent: 0 })

  const subs = await supabaseAdmin.from('push_subscriptions').select('endpoint,p256dh,auth,name').in('name', names)
  if (subs.error) {
    console.error('[push] subs read error:', subs.error.message)
    return Response.json({ error: 'subs read failed' }, { status: 500 })
  }

  webpush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY)
  const dead: string[] = []
  let sent = 0
  await Promise.all((subs.data as SubRow[]).map(async (s) => {
    const { title, body: text } = describeChanges(month, changes[s.name])
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ title, body: text, url: '/' }),
        { TTL: 60 * 60 * 24 },
      )
      sent++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) dead.push(s.endpoint) // subscription หมดอายุ/ถูกยกเลิก
      else console.error('[push] send error:', code ?? (e as Error).message)
    }
  }))
  if (dead.length) await supabaseAdmin.from('push_subscriptions').delete().in('endpoint', dead)

  return Response.json({ ok: true, changedPeople: names.length, sent, removed: dead.length })
}
