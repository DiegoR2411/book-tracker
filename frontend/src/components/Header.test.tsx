import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { UserProfile } from '../types/api'
import { Header } from './Header'

const sampleUser: UserProfile = {
  id: 1,
  username: 'diego',
  email: 'diego@example.com',
  display_name: 'Diego',
  bio: null,
  favorite_genre: null,
  annual_reading_goal: null,
  is_public: true,
  created_at: '2026-12-21T10:00:00Z',
  stats: {
    total_books: 0,
    want_to_read: 0,
    reading: 0,
    finished: 0,
    on_hold: 0,
    dropped: 0,
    rereading: 0,
    total_rereads: 0,
    finished_this_year: 0,
    total_pages_read: 0,
    total_reviews: 0,
    average_rating: null,
  },
}

describe('Header', () => {
  it('requires confirmation before signing out', async () => {
    const user = userEvent.setup()
    const onSignOut = vi.fn()

    render(
      <Header
        apiStatus="online"
        theme="light"
        user={sampleUser}
        onToggleTheme={vi.fn()}
        onOpenProfile={vi.fn()}
        onSignOut={onSignOut}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Salir' }))
    expect(onSignOut).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onSignOut).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Salir' }))
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(onSignOut).toHaveBeenCalledTimes(1)
  })

  it('switches between Explore (Community) and My library top-level pages', async () => {
    const user = userEvent.setup()
    const onNavigatePage = vi.fn()

    render(
      <Header
        apiStatus="online"
        theme="light"
        user={sampleUser}
        activePage="community"
        libraryCount={5}
        onNavigatePage={onNavigatePage}
        onToggleTheme={vi.fn()}
        onOpenProfile={vi.fn()}
        onSignOut={vi.fn()}
      />,
    )

    await user.click(screen.getByRole('button', { name: /Mi biblioteca/i }))
    expect(onNavigatePage).toHaveBeenCalledWith('library')

    await user.click(screen.getByRole('button', { name: 'Explorar' }))
    expect(onNavigatePage).toHaveBeenCalledWith('community')
  })

  it('hides server status when online and displays it when waking up or offline', () => {
    const { rerender } = render(
      <Header
        apiStatus="online"
        theme="light"
        user={null}
        onToggleTheme={vi.fn()}
        onOpenProfile={vi.fn()}
        onSignOut={vi.fn()}
      />,
    )

    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    rerender(
      <Header
        apiStatus="checking"
        theme="light"
        user={null}
        onToggleTheme={vi.fn()}
        onOpenProfile={vi.fn()}
        onSignOut={vi.fn()}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Despertando servidor...')

    rerender(
      <Header
        apiStatus="offline"
        theme="light"
        user={null}
        onToggleTheme={vi.fn()}
        onOpenProfile={vi.fn()}
        onSignOut={vi.fn()}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('Sin conexión')
  })
})
