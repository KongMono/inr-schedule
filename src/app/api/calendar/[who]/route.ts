import type { NextRequest } from 'next/server'
import { schedules as seedSchedules, type ScheduleData } from '@/data/schedule'
import { supabase } from '@/lib/supabase'
import { applyIdentity } from '@/lib/scheduleRepo'
import { buildCalendar } from '@/lib/calendar'

// ลิงก์ subscribe ปฏิทิน — Google/Apple Calendar มาดึงเป็นระยะ จึงต้องอ่านข้อมูลล่าสุดทุกครั้ง
export const dynamic = 'force-dynamic'

async function loadAll(): Promise<ScheduleData[]> {
  if (!supabase) return seedSchedules
  const { data, error } = await supabase.from('schedules').select('data').order('thai_year').order('month')
  if (error || !data?.length) {
    if (error) console.error('[calendar] fetch error:', error.message)
    return seedSchedules
  }
  return data.map(r => applyIdentity(r.data as ScheduleData))
}

export async function GET(req: NextRequest, ctx: RouteContext<'/api/calendar/[who]'>) {
  const { who: raw } = await ctx.params
  const who = decodeURIComponent(raw).replace(/\.ics$/, '')
  const ics = buildCalendar(await loadAll(), who, req.nextUrl.origin)
  if (!ics) return new Response('ไม่พบชื่อนี้ในตารางเวร', { status: 404 })
  return new Response(ics, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="inr-schedule.ics"',
      'Cache-Control': 'no-store',
    },
  })
}
