import { Settings } from 'luxon'
import { describe, expect, it } from 'vitest'
import { setLocale, t } from './index'

describe('t()', () => {
  it('looks up nested keys and fills variables', () => {
    expect(t('common.status.NO_SHOW')).toBe('No-show')
    expect(t('site.book.title', { name: 'Atelier Fade' })).toBe('Book at Atelier Fade')
  })
  it('leaves unknown variables visible instead of printing undefined', () => {
    expect(t('site.book.title')).toBe('Book at {name}')
  })
})

describe('setLocale()', () => {
  it('keeps Luxon on the app locale instead of the browser one', () => {
    expect(Settings.defaultLocale).toBe('en')
    setLocale('xx')
    expect(Settings.defaultLocale).toBe('en')
  })
})
