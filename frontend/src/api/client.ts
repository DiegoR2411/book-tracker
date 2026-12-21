import type { ApiError, TokenResponse } from '../types/api'

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(
  /\/+$/,
  '',
)
export const ACCESS_TOKEN_STORAGE_KEY = 'book-tracker-token'
export const REFRESH_TOKEN_STORAGE_KEY = 'book-tracker-refresh-token'

interface SessionHandlers {
  onRefreshed?: (accessToken: string) => void
  onExpired?: () => void
}

let sessionHandlers: SessionHandlers = {}
let refreshInFlight: Promise<string | null> | null = null

export function setSessionHandlers(handlers: SessionHandlers): void {
  sessionHandlers = handlers
}

function extractErrorMessage(body: ApiError, status: number): string {
  if (typeof body.detail === 'string' && body.detail.trim()) {
    return body.detail
  }
  if (Array.isArray(body.detail) && body.detail.length > 0) {
    const messages = body.detail
      .map((issue) => issue.msg?.replace(/^Value error,\s*/i, '').trim())
      .filter((msg): msg is string => Boolean(msg))
    if (messages.length > 0) return messages.join(' · ')
  }
  return `La solicitud falló (${status})`
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight

  const storedRefresh = localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)
  if (!storedRefresh) return null

  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: storedRefresh }),
      })
      if (!response.ok) {
        localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY)
        localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY)
        sessionHandlers.onExpired?.()
        return null
      }
      const nextSession = (await response.json()) as TokenResponse
      localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, nextSession.access_token)
      if (nextSession.refresh_token) {
        localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, nextSession.refresh_token)
      }
      sessionHandlers.onRefreshed?.(nextSession.access_token)
      return nextSession.access_token
    } catch {
      return null
    } finally {
      refreshInFlight = null
    }
  })()

  return refreshInFlight
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
  allowRefresh = true,
): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers })

  if (
    response.status === 401 &&
    token &&
    allowRefresh &&
    !path.startsWith('/auth/')
  ) {
    const nextToken = await refreshAccessToken()
    if (nextToken) {
      return apiRequest<T>(path, options, nextToken, false)
    }
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as ApiError
    throw new Error(extractErrorMessage(body, response.status))
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export async function checkApiHealth(signal?: AbortSignal): Promise<boolean> {
  const response = await fetch(`${API_BASE_URL}/health`, { signal })
  return response.ok
}
