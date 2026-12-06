import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, post } from './api'

function respond(status: number, body: unknown) {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

describe('api client', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.cookie = 'slotter_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  })

  it('sends the CSRF token from the cookie on writes', async () => {
    document.cookie = 'slotter_csrf=abc123'
    const fetchMock = vi.fn().mockResolvedValue(respond(200, { ok: true }))
    vi.stubGlobal('fetch', fetchMock)
    await post('/bookings', { a: 1 })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/bookings')
    expect(init.headers['x-csrf-token']).toBe('abc123')
    expect(init.credentials).toBe('same-origin')
  })

  it('turns error responses into ApiError with the server code and field details', async () => {
    document.cookie = 'slotter_csrf=abc123'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(409, { error: { code: 'SLOT_UNAVAILABLE', message: 'Taken', details: [{ path: 'startsAt', message: 'x' }] } })))
    const err = await post('/bookings').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 409, code: 'SLOT_UNAVAILABLE', message: 'Taken', details: [{ path: 'startsAt', message: 'x' }] })
  })

  it('explains a sleeping or unreachable server in plain words', async () => {
    document.cookie = 'slotter_csrf=abc123'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(respond(503, undefined)))
    await expect(post('/x')).rejects.toMatchObject({ code: 'UNAVAILABLE' })
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(post('/x')).rejects.toMatchObject({ code: 'NETWORK', status: 0 })
  })
})
