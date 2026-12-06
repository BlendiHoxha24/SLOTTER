import { describe, expect, it } from 'vitest'
import { breakEndMin, breaksFromWeek, fromWeek, toWeek, validateWeek, type Week } from './week'

const week = (rows: Week[number]): Week => ({ 1: rows, 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] })

describe('week editor helpers', () => {
  it('treats a break ending at midnight as the end of the day', () => {
    expect(breakEndMin('00:00')).toBe(1440)
    expect(breakEndMin('24:00')).toBe(1440)
    expect(breakEndMin('12:30')).toBe(750)
    const w = week([{ start: '23:00', end: '00:00', label: 'Close' }])
    expect(validateWeek(w, 'breaks')).toEqual({})
    expect(breaksFromWeek(w)).toEqual([{ weekday: 1, startMin: 1380, endMin: 1440, label: 'Close' }])
  })

  it('still rejects a break that ends before it starts', () => {
    expect(Object.keys(validateWeek(week([{ start: '13:00', end: '12:00' }]), 'breaks'))).toEqual(['1:0'])
  })

  it('keeps an hours interval ending at midnight as an overnight end (0)', () => {
    const w = week([{ start: '18:00', end: '00:00' }])
    expect(validateWeek(w, 'hours')).toEqual({})
    expect(fromWeek(w)).toEqual([{ weekday: 1, startMin: 1080, endMin: 0 }])
  })

  it('round-trips a break that ends at 1440', () => {
    const w = toWeek([{ weekday: 1, startMin: 1380, endMin: 1440, label: 'Late' }])
    expect(breaksFromWeek(w)[0].endMin).toBe(1440)
  })
})
