import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DemoBanner } from '@/components/demo-banner'
import { BannerSlotProvider } from '@/components/banner-slot'

describe('DemoBanner component', () => {
  beforeEach(() => {
    sessionStorage.clear()
  })

  it('renders the slim demo notice when isDemo is true', () => {
    render(
      <BannerSlotProvider>
        <DemoBanner isDemo={true} />
      </BannerSlotProvider>
    )

    expect(
      screen.getByText(
        /Demo mode — data resets periodically. Outgoing email, SMS and external integrations are disabled./i
      )
    ).toBeDefined()
    expect(screen.getByRole('button', { name: /Dismiss demo banner/i })).toBeDefined()
    const trialLink = screen.getByRole('link', { name: /Start 14-Day Free Trial/i })
    expect(trialLink).toBeDefined()
    expect(trialLink.getAttribute('href')).toBe('/auth/sign-up')
  })

  it('does not render when isDemo is false', () => {
    const { container } = render(
      <BannerSlotProvider>
        <DemoBanner isDemo={false} />
      </BannerSlotProvider>
    )

    expect(container.firstChild).toBeNull()
  })

  it('dismisses banner on click and saves to sessionStorage', () => {
    render(
      <BannerSlotProvider>
        <DemoBanner isDemo={true} />
      </BannerSlotProvider>
    )

    const dismissBtn = screen.getByRole('button', { name: /Dismiss demo banner/i })
    fireEvent.click(dismissBtn)

    expect(
      screen.queryByText(
        /Demo mode — data resets periodically. Outgoing email, SMS and external integrations are disabled./i
      )
    ).toBeNull()
    expect(sessionStorage.getItem('wrmspro_demo_banner_dismissed')).toBe('true')
  })

  it('respects existing sessionStorage dismissal state on initial load', () => {
    sessionStorage.setItem('wrmspro_demo_banner_dismissed', 'true')

    const { container } = render(
      <BannerSlotProvider>
        <DemoBanner isDemo={true} />
      </BannerSlotProvider>
    )

    expect(container.firstChild).toBeNull()
  })
})
