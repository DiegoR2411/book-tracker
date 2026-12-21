import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as authApi from '../api/auth'
import type { UserProfile } from '../types/api'
import { ProfileModal } from './ProfileModal'

vi.mock('../api/auth', async () => {
  const actual = await vi.importActual<typeof import('../api/auth')>('../api/auth')
  return {
    ...actual,
    getCurrentUser: vi.fn(),
    updateMyProfile: vi.fn(),
    getPublicUserProfile: vi.fn(),
    changeMyPassword: vi.fn(),
  }
})

const CURRENT_YEAR = new Date().getFullYear()

function makeProfile(goal: number | null = null): UserProfile {
  return {
    id: 1,
    username: 'diego',
    email: 'diego@example.com',
    display_name: 'Diego',
    bio: 'Sci-fi reader',
    favorite_genre: 'Sci-Fi',
    annual_reading_goal: goal,
    is_public: true,
    created_at: `${CURRENT_YEAR}-01-01T10:00:00Z`,
    stats: {
      total_books: 5,
      want_to_read: 2,
      reading: 1,
      finished: 2,
      on_hold: 0,
      dropped: 0,
      rereading: 0,
      total_rereads: 0,
      finished_this_year: 2,
      total_pages_read: 640,
      total_reviews: 2,
      average_rating: 4.5,
    },
  }
}

describe('ProfileModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('opens directly in goal configuration mode when focusGoal is true and saves the goal', async () => {
    const user = userEvent.setup()
    const initial = makeProfile(null)
    const updated = makeProfile(20)
    const onProfileUpdated = vi.fn()

    vi.mocked(authApi.getCurrentUser).mockResolvedValue(initial)
    vi.mocked(authApi.updateMyProfile).mockResolvedValue(updated)

    render(
      <ProfileModal
        target={{ mode: 'me', focusGoal: true }}
        token="test-token"
        currentUser={initial}
        onClose={vi.fn()}
        onSelectTarget={vi.fn()}
        onProfileUpdated={onProfileUpdated}
      />,
    )

    const goalInput = screen.getByLabelText(`Meta anual (${CURRENT_YEAR})`)
    expect(goalInput).toBeInTheDocument()
    expect(goalInput).toHaveFocus()

    await user.type(goalInput, '20')
    await user.click(screen.getByRole('button', { name: 'Guardar meta' }))

    await waitFor(() => {
      expect(authApi.updateMyProfile).toHaveBeenCalledWith(
        { annual_reading_goal: 20 },
        'test-token',
      )
    })

    expect(await screen.findByText('2 de 20 libros terminados')).toBeInTheDocument()
    expect(screen.getByText('10%')).toBeInTheDocument()
    expect(onProfileUpdated).toHaveBeenCalledWith(updated)
  })

  it('shows a goal setup card in profile view when no goal is configured yet', async () => {
    const user = userEvent.setup()
    const initial = makeProfile(null)

    vi.mocked(authApi.getCurrentUser).mockResolvedValue(initial)

    render(
      <ProfileModal
        target={{ mode: 'me' }}
        token="test-token"
        currentUser={initial}
        onClose={vi.fn()}
        onSelectTarget={vi.fn()}
        onProfileUpdated={vi.fn()}
      />,
    )

    expect(screen.getByText(`Define tu meta de ${CURRENT_YEAR}`)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Configurar meta' }))
    const goalInput = screen.getByLabelText(`Meta anual (${CURRENT_YEAR})`)
    expect(goalInput).toBeInTheDocument()
    expect(goalInput).toHaveFocus()
  })

  it('allows adjusting and removing an existing reading goal', async () => {
    const user = userEvent.setup()
    const initial = makeProfile(10)
    const cleared = makeProfile(null)

    vi.mocked(authApi.getCurrentUser).mockResolvedValue(initial)
    vi.mocked(authApi.updateMyProfile).mockResolvedValue(cleared)

    render(
      <ProfileModal
        target={{ mode: 'me' }}
        token="test-token"
        currentUser={initial}
        onClose={vi.fn()}
        onSelectTarget={vi.fn()}
        onProfileUpdated={vi.fn()}
      />,
    )

    expect(screen.getByText('2 de 10 libros terminados')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Ajustar meta' }))
    await user.click(screen.getByRole('button', { name: 'Quitar meta' }))

    await waitFor(() => {
      expect(authApi.updateMyProfile).toHaveBeenCalledWith(
        { annual_reading_goal: null },
        'test-token',
      )
    })

    expect(
      await screen.findByText(`Define tu meta de ${CURRENT_YEAR}`),
    ).toBeInTheDocument()
  })
})
