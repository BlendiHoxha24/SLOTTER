import { describe, expect, it } from 'vitest'
import { dateTime, duration, span, time, zoneLabel } from './format'

describe('format', () => {
  it('shows times in the business timezone, across daylight-saving changes', () => {
    // 29 March 2026: Central Europe moves from UTC+1 to UTC+2 at 02:00 local.
    expect(time('2026-03-28T08:00:00Z', 'Europe/Belgrade')).toBe('09:00')
    expect(time('2026-03-30T08:00:00Z', 'Europe/Belgrade')).toBe('10:00')
    expect(time('2026-12-08T08:00:00Z', 'America/New_York')).toBe('03:00')
    expect(dateTime('2026-12-08T08:30:00Z', 'Europe/Belgrade')).toBe('Tue 8 Dec · 09:30')
  })
  it('describes durations and notice periods in words', () => {
    expect(duration(45)).toBe('45 min')
    expect(duration(90)).toBe('1 h 30 min')
    expect(span(30)).toBe('30 min')
    expect(span(60)).toBe('1 hour')
    expect(span(120)).toBe('2 hours')
    expect(span(1440)).toBe('1 day')
    expect(span(2880)).toBe('2 days')
  })
  it('names the Kosovo timezone for people', () => {
    expect(zoneLabel('Europe/Belgrade')).toMatch(/Kosovo/)
    expect(zoneLabel('America/New_York')).toBe('America/New York')
  })
})
