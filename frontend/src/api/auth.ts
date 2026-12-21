import type {
  ForgotPasswordResponse,
  PublicUserProfile,
  TokenResponse,
  User,
  UserProfile,
  UserProfileUpdatePayload,
} from '../types/api'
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

export function logoutSession(refreshToken: string): Promise<void> {
  return apiRequest<void>('/auth/logout', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: refreshToken }),
  })
}

export function requestPasswordReset(email: string): Promise<ForgotPasswordResponse> {
  return apiRequest<ForgotPasswordResponse>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export function confirmPasswordReset(payload: {
  token: string
  new_password: string
}): Promise<void> {
  return apiRequest<void>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function getCurrentUser(token: string): Promise<UserProfile> {
  return apiRequest<UserProfile>('/users/me', {}, token)
}

export function updateMyProfile(
  payload: UserProfileUpdatePayload,
  token: string,
): Promise<UserProfile> {
  return apiRequest<UserProfile>(
    '/users/me',
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function changeMyPassword(
  payload: { current_password: string; new_password: string },
  token: string,
): Promise<void> {
  return apiRequest<void>(
    '/users/me/password',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function getPublicUserProfile(
  username: string,
  token: string,
): Promise<PublicUserProfile> {
  return apiRequest<PublicUserProfile>(
    `/users/${encodeURIComponent(username)}`,
    {},
    token,
  )
}
