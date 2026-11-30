import { describe, expect, it } from 'vitest'
import type { ScheduleData, ShiftCode, StaffMember } from '@/data/schedule'
import { buildCalendar, calendarPath, TEAM_CALENDAR } from './calendar'

function staff(name: string, shifts: ShiftCode[], phone?: string): StaffMember {
  return { id: null, name, phone, role: 'doctor', shifts }
}

function month(staffList: StaffMember[], over: Partial<ScheduleData> = {}): ScheduleData {
  return {
    month: 11, year: 2026, thaiYear: 2569, department: 'INR',
    totalDays: 5, weekendDays: [], staff: staffList, ...over,
  }
}

const unfold = (s: string) => s.replace(/\r\n /g, '')
const events = (ics: string) => unfold(ics).split('BEGIN:VEVENT').slice(1)
const field = (ev: string, key: string) => ev.match(new RegExp(`^${key}[^:]*:(.*)$`, 'm'))?.[1]

const SITE = 'https://example.test'

describe('buildCalendar', () => {
  const data = [month([
    staff('สมชาย ใจดี', ['M', '-', 'N', 'A', 'OFF'], '0812345678'),
    staff('สมหญิง รักงาน', ['S1', '-', 'M', 'SICK', '-']),
  ])]

  it('returns null for an unknown person', () => {
    expect(buildCalendar(data, 'ไม่มีคนนี้', SITE)).toBeNull()
  })

  it('person feed has only that person duty days (skips -, A, SICK)', () => {
    const ics = buildCalendar(data, 'สมชาย ใจดี', SITE)!
    const days = events(ics).map(e => field(e, 'DTSTART'))
    expect(days).toEqual(['20261101', '20261103', '20261105'])
  })

  it('team feed has one event per day with anyone on duty', () => {
    const ics = buildCalendar(data, TEAM_CALENDAR, SITE)!
    const days = events(ics).map(e => field(e, 'DTSTART'))
    expect(days).toEqual(['20261101', '20261103', '20261105'])
  })

  it('UID is stable across builds and DTEND is the next day', () => {
    const a = events(buildCalendar(data, 'สมชาย ใจดี', SITE)!)
    const b = events(buildCalendar(data, 'สมชาย ใจดี', SITE)!)
    expect(a.map(e => field(e, 'UID'))).toEqual(b.map(e => field(e, 'UID')))
    expect(field(a[0], 'DTEND')).toBe('20261102')
  })

  it('reflects a schedule change: same UID, new content; removed duty drops event', () => {
    const before = events(buildCalendar(data, 'สมชาย ใจดี', SITE)!)
    const changed = [month([
      staff('สมชาย ใจดี', ['N', '-', '-', 'A', 'OFF'], '0812345678'),
      staff('สมหญิง รักงาน', ['S1', '-', 'M', 'SICK', '-']),
    ])]
    const after = events(buildCalendar(changed, 'สมชาย ใจดี', SITE)!)
    expect(field(after[0], 'UID')).toBe(field(before[0], 'UID'))
    expect(field(after[0], 'SUMMARY')).not.toBe(field(before[0], 'SUMMARY'))
    expect(after.map(e => field(e, 'DTSTART'))).toEqual(['20261101', '20261105'])
  })

  it('month end rolls DTEND into next month', () => {
    const d = [month([staff('ก', ['M', 'M'])], { month: 11, totalDays: 2 })]
    const dec = [month([staff('ก', Array(31).fill('-').fill('M', 30))], { month: 12, totalDays: 31 })]
    expect(field(events(buildCalendar(d, 'ก', SITE)!)[1], 'DTEND')).toBe('20261103')
    expect(field(events(buildCalendar(dec, 'ก', SITE)!)[0], 'DTEND')).toBe('20270101')
  })

  it('escapes iCalendar TEXT special chars', () => {
    const d = [month([staff('a;b,c', ['M'])], { totalDays: 1 })]
    const ics = buildCalendar(d, TEAM_CALENDAR, SITE)!
    expect(unfold(ics)).toContain(String.raw`a\;b\,c`)
  })

  it('folds lines to <=75 bytes (Thai is 3 bytes/char) with CRLF', () => {
    const long = 'ก'.repeat(80)
    const d = [month([staff(long, ['M'])], { totalDays: 1 })]
    const ics = buildCalendar(d, TEAM_CALENDAR, SITE)!
    expect(ics.endsWith('\r\n')).toBe(true)
    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    }
    expect(unfold(ics)).toContain(long)
  })

  it('person feed adds alarm; team feed does not', () => {
    expect(buildCalendar(data, 'สมชาย ใจดี', SITE)).toContain('BEGIN:VALARM')
    expect(buildCalendar(data, TEAM_CALENDAR, SITE)).not.toContain('BEGIN:VALARM')
  })
})

describe('calendarPath', () => {
  it('url-encodes the name', () => {
    expect(calendarPath('a b')).toBe('/api/calendar/a%20b')
    expect(calendarPath(TEAM_CALENDAR)).toBe('/api/calendar/team')
  })
})
