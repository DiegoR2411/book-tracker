import type { CommunityOverview } from '../types/api'
import { apiRequest } from './client'

export function getCommunityOverview(
  token: string,
  limit = 6,
): Promise<CommunityOverview> {
  return apiRequest<CommunityOverview>(`/community?limit=${limit}`, {}, token)
}
