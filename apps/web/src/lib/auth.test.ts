import { describe, expect, it } from 'vitest'
import { safeNext } from './auth'

describe('safeNext', () => {
  it('only follows same-site paths after sign-in', () => {
    expect(safeNext('/b/atelier-fade/book?service=1')).toBe('/b/atelier-fade/book?service=1')
    expect(safeNext('https://evil.example')).toBe('/me')
    expect(safeNext('//evil.example/path')).toBe('/me')
    expect(safeNext('/\\evil.example')).toBe('/me')
    expect(safeNext('/invite')).toBe('/invite')
    expect(safeNext(null, '/admin')).toBe('/admin')
  })
})
