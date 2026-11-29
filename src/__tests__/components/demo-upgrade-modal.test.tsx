import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DemoUpgradeModal } from '@/components/demo-upgrade-modal'

const mockPush = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}))

describe('DemoUpgradeModal component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders read-only notice and trial benefits when open', () => {
    render(<DemoUpgradeModal open={true} onOpenChange={vi.fn()} />)

    expect(screen.getByText('The Live Demo is Read-Only')).toBeDefined()
    expect(
      screen.getByText(/You are currently exploring WRMS Pro in read-only demo mode/i)
    ).toBeDefined()
    expect(screen.getByText(/Full 14-day free trial — no credit card required/i)).toBeDefined()
    expect(
      screen.getByText(/Full access to work orders, quoting, parts & invoicing/i)
    ).toBeDefined()
    expect(screen.getByRole('button', { name: /Continue Exploring/i })).toBeDefined()
    expect(screen.getByRole('button', { name: /Start 14-Day Free Trial/i })).toBeDefined()
  })

  it('does not render when closed', () => {
    render(<DemoUpgradeModal open={false} onOpenChange={vi.fn()} />)

    expect(screen.queryByText('The Live Demo is Read-Only')).toBeNull()
  })

  it('calls onOpenChange(false) when clicking Continue Exploring', () => {
    const handleOpenChange = vi.fn()
    render(<DemoUpgradeModal open={true} onOpenChange={handleOpenChange} />)

    const continueBtn = screen.getByRole('button', { name: /Continue Exploring/i })
    fireEvent.click(continueBtn)

    expect(handleOpenChange).toHaveBeenCalledWith(false)
  })

  it('redirects to /auth/sign-up when clicking Start 14-Day Free Trial', () => {
    const handleOpenChange = vi.fn()
    render(<DemoUpgradeModal open={true} onOpenChange={handleOpenChange} />)

    const trialBtn = screen.getByRole('button', { name: /Start 14-Day Free Trial/i })
    fireEvent.click(trialBtn)

    expect(handleOpenChange).toHaveBeenCalledWith(false)
    expect(mockPush).toHaveBeenCalledWith('/auth/sign-up')
  })
})
