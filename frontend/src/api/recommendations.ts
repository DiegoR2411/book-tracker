import type { RecommendationsResponse } from '../types/api'
import { apiRequest } from './client'

export function getRecommendations(
  token: string,
  limit = 6,
): Promise<RecommendationsResponse> {
  return apiRequest<RecommendationsResponse>(
    `/recommendations?limit=${limit}`,
    {},
    token,
  )
}
