import type { ScheduleData, ShiftCode } from '@/data/schedule'
import { SHORT } from './calendar'

export interface ShiftChange { day: number; from: ShiftCode; to: ShiftCode }

const FALLBACK: Partial<Record<ShiftCode, string>> = { '-': 'ว่าง', A: 'ไม่อยู่เวร', SICK: 'ลาป่วย' }
export const shiftText = (s: ShiftCode) => SHORT[s] ?? FALLBACK[s] ?? s

const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
export const thaiDay = (month: number, day: number) => `${day} ${THAI_MONTHS[month - 1]}`

// เทียบเวรของเดือนเดียวกัน: คืน { ชื่อคน → วันที่เวรเปลี่ยน } เฉพาะคนที่มีการเปลี่ยน
// จับคู่คนตาม index (ชื่อจริงมาจาก seed ตาม index เหมือน applyIdentity) — ข้ามแถวที่ไม่มีชื่อ
// prev ไม่มี (เดือนใหม่/ยังไม่เคยมี baseline) → ไม่ถือว่ามีการเปลี่ยน
export function diffMonth(prev: ScheduleData | undefined, next: ScheduleData): Record<string, ShiftChange[]> {
  const out: Record<string, ShiftChange[]> = {}
  if (!prev) return out
  const n = Math.min(prev.staff.length, next.staff.length)
  for (let i = 0; i < n; i++) {
    const name = next.staff[i].name
    if (!name) continue
    const a = prev.staff[i].shifts
    const b = next.staff[i].shifts
    const days = Math.max(a.length, b.length, next.totalDays)
    const changes: ShiftChange[] = []
    for (let d = 0; d < days; d++) {
      const from = a[d] ?? '-'
      const to = b[d] ?? '-'
      if (from !== to) changes.push({ day: d + 1, from, to })
    }
    if (changes.length) out[name] = changes
  }
  return out
}

// ข้อความแจ้งเตือนของคนหนึ่ง — จำกัดจำนวนวันที่แสดงกัน notification ยาว
export function describeChanges(month: number, changes: ShiftChange[], max = 4): { title: string; body: string } {
  const shown = changes.slice(0, max).map(c => `${thaiDay(month, c.day)}: ${shiftText(c.from)} → ${shiftText(c.to)}`)
  const more = changes.length > max ? ` และอีก ${changes.length - max} วัน` : ''
  return { title: 'ตารางเวรของคุณมีการเปลี่ยนแปลง', body: shown.join(' · ') + more }
}
