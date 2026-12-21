import type { ApiError } from '../types/api'

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '/api'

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

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(options.headers)
  if (options.body) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers })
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
