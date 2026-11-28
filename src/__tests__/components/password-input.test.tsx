import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { PasswordInput } from '@/components/ui/password-input'

describe('PasswordInput Component', () => {
  it('renders as password input initially and toggles to text on eye button click', () => {
    render(<PasswordInput data-testid="pwd-input" placeholder="Enter password" />)

    const input = screen.getByTestId('pwd-input') as HTMLInputElement
    expect(input.type).toBe('password')

    const toggleButton = screen.getByRole('button', { name: /show password/i })
    expect(toggleButton).toBeDefined()
    expect(toggleButton.getAttribute('aria-pressed')).toBe('false')

    // Click toggle to show password
    fireEvent.click(toggleButton)
    expect(input.type).toBe('text')
    expect(toggleButton.getAttribute('aria-pressed')).toBe('true')

    // Click toggle again to hide password
    fireEvent.click(toggleButton)
    expect(input.type).toBe('password')
    expect(toggleButton.getAttribute('aria-pressed')).toBe('false')
  })
})
