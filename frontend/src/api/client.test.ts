import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiRequest, checkApiHealth } from './client'

describe('api client', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sends Authorization and JSON Content-Type headers and parses JSON response', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 1, username: 'diego' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const result = await apiRequest<{ id: number; username: string }>(
      '/users/me',
      { method: 'PATCH', body: JSON.stringify({ bio: 'Reader' }) },
      'secret-jwt',
    )

    expect(result).toEqual({ id: 1, username: 'diego' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/users/me')
    const headers = new Headers(init?.headers)
    expect(headers.get('Authorization')).toBe('Bearer secret-jwt')
    expect(headers.get('Content-Type')).toBe('application/json')
  })

  it('returns undefined for 204 No Content responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }))

    const result = await apiRequest<void>('/library/1', { method: 'DELETE' }, 'token')
    expect(result).toBeUndefined()
  })

  it('formats FastAPI 422 validation error arrays into readable text', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          detail: [
            { msg: 'Value error, finish_date cannot be before start_date' },
            { msg: 'Field required' },
          ],
        }),
        { status: 422 },
      ),
    )

    await expect(apiRequest('/library/1/dates', { method: 'PATCH' }, 'token')).rejects.toThrow(
      'finish_date cannot be before start_date · Field required',
    )
  })

  it('surfaces string API detail errors cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Invalid email or password' }), { status: 401 }),
    )

    await expect(apiRequest('/auth/login', { method: 'POST' })).rejects.toThrow(
      'Invalid email or password',
    )
  })

  it('checks API health status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ status: 'ok' }), { status: 200 }),
    )

    await expect(checkApiHealth()).resolves.toBe(true)
  })
})
