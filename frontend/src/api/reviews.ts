import type { Review, ReviewPayload } from '../types/api'
import { apiRequest } from './client'

export function listBookReviews(bookId: number, token: string): Promise<Review[]> {
  return apiRequest<Review[]>(`/books/${bookId}/reviews`, {}, token)
}

export function createBookReview(
  bookId: number,
  payload: ReviewPayload,
  token: string,
): Promise<Review> {
  return apiRequest<Review>(
    `/books/${bookId}/reviews`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function updateBookReview(
  bookId: number,
  reviewId: number,
  payload: ReviewPayload,
  token: string,
): Promise<Review> {
  return apiRequest<Review>(
    `/books/${bookId}/reviews/${reviewId}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token,
  )
}

export function deleteBookReview(
  bookId: number,
  reviewId: number,
  token: string,
): Promise<void> {
  return apiRequest<void>(
    `/books/${bookId}/reviews/${reviewId}`,
    {
      method: 'DELETE',
    },
    token,
  )
}
