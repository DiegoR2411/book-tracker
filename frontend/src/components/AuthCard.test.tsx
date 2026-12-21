import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AuthMode } from '../types/api'
import { AuthCard } from './AuthCard'

function AuthCardHarness({
  onResetComplete = vi.fn(),
}: {
  onResetComplete?: (message: string) => void
}) {
  const [authMode, setAuthMode] = useState<AuthMode>('login')
  const [email, setEmail] = useState('diego@example.com')

  return (
    <AuthCard
      authMode={authMode}
      username=""
      email={email}
      password=""
      busy={false}
      onAuthModeChange={setAuthMode}
      onUsernameChange={vi.fn()}
      onEmailChange={setEmail}
      onPasswordChange={vi.fn()}
      onSubmit={(event) => event.preventDefault()}
      onResetComplete={onResetComplete}
    />
  )
}

describe('AuthCard', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('supports forgot-password and reset-password flow end-to-end', async () => {
    const user = userEvent.setup()
    const onResetComplete = vi.fn()
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: 'Reset sent',
            dev_reset_token: 'dev-token-1234567890abcdef',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }))

    render(<AuthCardHarness onResetComplete={onResetComplete} />)

    await user.click(screen.getByRole('button', { name: '¿Olvidaste tu contraseña?' }))
    await user.click(screen.getByRole('button', { name: /Enviar instrucciones/i }))

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /Continuar al restablecimiento/i }),
      ).toBeInTheDocument()
    })

    await user.click(
      screen.getByRole('button', { name: /Continuar al restablecimiento/i }),
    )

    await user.type(screen.getByLabelText('Nueva contraseña'), 'new-secret-123')
    await user.type(
      screen.getByLabelText('Confirmar nueva contraseña'),
      'new-secret-123',
    )
    await user.click(
      screen.getByRole('button', { name: /Guardar nueva contraseña/i }),
    )

    await waitFor(() => {
      expect(onResetComplete).toHaveBeenCalledWith(
        expect.stringMatching(/Contraseña restablecida/i),
      )
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
