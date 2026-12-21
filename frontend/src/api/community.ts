import type {
  CommunityBrowseResponse,
  CommunityBrowseSection,
  CommunityOverview,
} from '../types/api'
import { apiRequest } from './client'

export function getCommunityOverview(
  token: string,
  limit = 6,
): Promise<CommunityOverview> {
  return apiRequest<CommunityOverview>(`/community?limit=${limit}`, {}, token)
}

export function browseCommunity(
  token: string,
  section: CommunityBrowseSection,
  options: { q?: string; limit?: number; offset?: number } = {},
): Promise<CommunityBrowseResponse> {
  const params = new URLSearchParams({ section })
  if (options.q && options.q.trim()) params.set('q', options.q.trim())
  if (options.limit !== undefined) params.set('limit', String(options.limit))
  if (options.offset !== undefined && options.offset > 0) {
    params.set('offset', String(options.offset))
  }
  return apiRequest<CommunityBrowseResponse>(
    `/community/browse?${params.toString()}`,
    {},
    token,
  )
}
