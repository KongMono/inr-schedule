import { describe, expect, it } from 'vitest'
import type { ScheduleData, ShiftCode, StaffMember } from '@/data/schedule'
import { describeChanges, diffMonth } from './pushDiff'

const st = (name: string, shifts: ShiftCode[]): StaffMember => ({ id: null, name, role: 'nurse', shifts })
const mo = (staff: StaffMember[]): ScheduleData => ({
  month: 12, year: 2026, thaiYear: 2569, department: 'INR', totalDays: 4, weekendDays: [], staff,
})

describe('diffMonth', () => {
  const base = mo([st('ก', ['M', '-', 'N', '-']), st('ข', ['-', '-', '-', '-']), st('', ['M', 'M', 'M', 'M'])])

  it('no baseline → no changes', () => {
    expect(diffMonth(undefined, base)).toEqual({})
  })

  it('identical → no changes', () => {
    expect(diffMonth(base, structuredClone(base))).toEqual({})
  })

  it('reports only people whose shifts changed, with day numbers', () => {
    const next = structuredClone(base)
    next.staff[0].shifts[1] = 'S1'
    next.staff[0].shifts[2] = '-'
    const d = diffMonth(base, next)
    expect(Object.keys(d)).toEqual(['ก'])
    expect(d['ก']).toEqual([
      { day: 2, from: '-', to: 'S1' },
      { day: 3, from: 'N', to: '-' },
    ])
  })

  it('ignores rows without a name', () => {
    const next = structuredClone(base)
    next.staff[2].shifts[0] = '-'
    expect(diffMonth(base, next)).toEqual({})
  })
})

describe('describeChanges', () => {
  it('formats and truncates', () => {
    const ch = [1, 2, 3, 4, 5, 6].map(day => ({ day, from: '-' as ShiftCode, to: 'M' as ShiftCode }))
    const { body } = describeChanges(12, ch)
    expect(body).toContain('1 ธ.ค.: ว่าง → /')
    expect(body).toContain('และอีก 2 วัน')
    expect(body).not.toContain('5 ธ.ค.')
  })
})
