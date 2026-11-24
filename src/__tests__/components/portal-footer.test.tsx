/**
 * The customer portal footer names the workshop, not WRMS Pro.
 *
 * It used to be hard-coded with WRMS Pro's own address, phone and support
 * email, so every workshop's customers were told to ring the software vendor.
 * It now shows the workshop's details from Settings -> Company, and nothing at
 * all for a workshop that has not filled them in.
 */
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PortalFooter } from '@/features/portal/Components/PortalFooter'

describe('PortalFooter', () => {
  it("shows the workshop's own contact details as links", () => {
    render(
      <PortalFooter
        address={'12 Test Lane\nParramatta NSW 2150'}
        phone="02 9000 1234"
        email="shop@example.com"
      />
    )
    expect(screen.getByText(/12 Test Lane/)).toBeTruthy()
    expect(screen.getByRole('link', { name: '02 9000 1234' }).getAttribute('href')).toBe(
      'tel:02 9000 1234'
    )
    expect(screen.getByRole('link', { name: 'shop@example.com' }).getAttribute('href')).toBe(
      'mailto:shop@example.com'
    )
  })

  it('never falls back to WRMS Pro details', () => {
    const { container } = render(<PortalFooter address={null} phone="02 9000 1234" email={null} />)
    expect(container.textContent).not.toMatch(/wrmspro|0434|George Street/i)
    expect(container.textContent).not.toContain('|')
  })

  it('renders nothing when the workshop has no contact details', () => {
    const { container } = render(<PortalFooter address={null} phone={null} email={null} />)
    expect(container.innerHTML).toBe('')
  })
})
