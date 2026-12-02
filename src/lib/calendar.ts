import { SHIFT_LABELS, type ScheduleData, type ShiftCode, type StaffMember } from '@/data/schedule'

// สร้างไฟล์ iCalendar (.ics) จากตารางเวร — ใช้เป็นลิงก์ subscribe ใน Google/Apple Calendar
// UID ของแต่ละ event คงที่ (เดือน/วัน/คน) → ตารางเปลี่ยน ปฏิทินจะอัปเดต event เดิม ไม่เกิดซ้ำ

export const TEAM_CALENDAR = 'team'

// เวรที่ลงปฏิทิน — วันว่าง/ไม่อยู่เวร/ลาป่วย ไม่ใส่ กันรก
const DUTY_TITLE: Partial<Record<ShiftCode, string>> = {
  M:    '🩺 แพทย์เวร',
  N:    '📟 Standby',
  N2:   '📟 Standby',
  S1:   '🌆 อยู่เวรถึง 20:00 + standby',
  S2:   '🏠 Standby อยู่บ้าน',
  OFF:  '🌙 เวรบ่ายดึก (บ/ด)',
  CBD:  '☀️ เวรเช้าบ่ายดึก (ช/บ/ด)',
  SWAP: '🔁 สลับเวร',
}

export const SHORT: Partial<Record<ShiftCode, string>> = {
  M: '/', N: 'S', N2: 'S', S1: 'S1', S2: 'S2', OFF: 'บ/ด', CBD: 'ช/บ/ด', SWAP: 'สลับ',
}

const isDuty = (s: ShiftCode | undefined): s is ShiftCode => !!s && s in DUTY_TITLE

// escape ตาม RFC 5545 (TEXT)
function esc(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

// พับบรรทัดที่ยาวเกิน 75 octets — ภาษาไทยเป็น 3 bytes/ตัว ต้องนับเป็น byte ไม่ใช่ตัวอักษร
function fold(line: string) {
  const enc = new TextEncoder()
  const out: string[] = []
  let cur = ''
  let bytes = 0
  for (const ch of line) {
    const n = enc.encode(ch).length
    const limit = out.length ? 74 : 75 // บรรทัดต่อมีช่องว่างนำหน้า 1 byte
    if (bytes + n > limit) { out.push(cur); cur = ''; bytes = 0 }
    cur += ch
    bytes += n
  }
  out.push(cur)
  return out.join('\r\n ')
}

const pad = (n: number) => String(n).padStart(2, '0')
function ymd(year: number, month: number, day: number) {
  const d = new Date(Date.UTC(year, month - 1, day))
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`
}
function stamp(d: Date) {
  return `${ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
}

function person(m: StaffMember, shift: ShiftCode) {
  return `• ${m.name} (${SHORT[shift]})${m.phone ? `  ${m.phone}` : ''}`
}

interface Ev { uid: string; year: number; month: number; day: number; title: string; desc: string; alarm?: boolean }

function vevent(e: Ev, location: string, now: string) {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${e.uid}`,
    `DTSTAMP:${now}`,
    `DTSTART;VALUE=DATE:${ymd(e.year, e.month, e.day)}`,
    `DTEND;VALUE=DATE:${ymd(e.year, e.month, e.day + 1)}`,
    `SUMMARY:${esc(e.title)}`,
    `DESCRIPTION:${esc(e.desc)}`,
    `LOCATION:${esc(location)}`,
    'TRANSP:TRANSPARENT',
  ]
  // เตือน 18:00 คืนก่อนวันเวร (Apple Calendar ใช้ได้ — Google ไม่อ่าน alarm จากลิงก์ subscribe ต้องตั้งเอง)
  if (e.alarm) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT6H', `DESCRIPTION:${esc(e.title)}`, 'END:VALARM')
  lines.push('END:VEVENT')
  return lines
}

// who = ชื่อเจ้าหน้าที่ หรือ TEAM_CALENDAR — คืน null ถ้าไม่พบชื่อ
export function buildCalendar(schedules: ScheduleData[], who: string, siteUrl: string): string | null {
  const team = who === TEAM_CALENDAR
  if (!team && !schedules.some(s => s.staff.some(m => m.name === who))) return null

  const events: Ev[] = []
  let location = 'ศูนย์รังสีร่วมรักษา (INR)'
  for (const s of schedules) {
    location = s.department || location
    for (let di = 0; di < s.totalDays; di++) {
      const day = di + 1
      const onDuty = s.staff.filter(m => m.name && isDuty(m.shifts[di]))
      if (!onDuty.length) continue
      const roster = onDuty.map(m => person(m, m.shifts[di])).join('\n')
      const footer = `\n\nตารางเวรเต็ม: ${siteUrl}`

      if (team) {
        events.push({
          uid: `${s.year}-${pad(s.month)}-${pad(day)}-team@inr-schedule`,
          year: s.year, month: s.month, day,
          title: `เวร INR: ${onDuty.map(m => `${m.name.split(' ')[0]} ${SHORT[m.shifts[di]]}`).join(', ')}`,
          desc: `อยู่เวรวันนี้:\n${roster}${footer}`,
        })
        continue
      }

      const me = onDuty.find(m => m.name === who)
      if (!me) continue
      const shift = me.shifts[di]
      const others = onDuty.filter(m => m !== me)
      events.push({
        uid: `${s.year}-${pad(s.month)}-${pad(day)}-${encodeURIComponent(who)}@inr-schedule`,
        year: s.year, month: s.month, day,
        title: DUTY_TITLE[shift]!,
        desc: `${SHIFT_LABELS[shift]}\n\nอยู่เวรด้วยกันวันนี้:\n${others.length ? others.map(m => person(m, m.shifts[di])).join('\n') : '• (ไม่มี)'}${footer}`,
        alarm: true,
      })
    }
  }

  const now = stamp(new Date())
  const name = team ? 'เวร INR (ทั้งทีม)' : `เวร INR — ${who}`
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//INR Schedule//TH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(name)}`,
    'X-WR-TIMEZONE:Asia/Bangkok',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...events.flatMap(e => vevent(e, location, now)),
    'END:VCALENDAR',
  ]
  return lines.map(fold).join('\r\n') + '\r\n'
}

// path ของลิงก์ subscribe (ฝั่ง client ใช้ประกอบ URL)
export function calendarPath(who: string) {
  return `/api/calendar/${encodeURIComponent(who)}`
}
