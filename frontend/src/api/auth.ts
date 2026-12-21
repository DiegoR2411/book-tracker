import type { TokenResponse, User } from '../types/api'
import { apiRequest } from './client'

export function registerUser(payload: {
  username: string
  email: string
  password: string
}): Promise<User> {
  return apiRequest<User>('/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function loginUser(payload: {
  email: string
  password: string
}): Promise<TokenResponse> {
  return apiRequest<TokenResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function getCurrentUser(token: string): Promise<User> {
  return apiRequest<User>('/users/me', {}, token)
}
