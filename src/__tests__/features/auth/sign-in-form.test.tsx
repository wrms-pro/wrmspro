/**
 * The sign-in form as it is today: email and password, and Google.
 *
 * This file was `passkey-signin.test.tsx`. Passkey sign-in was removed from
 * the form (commit b51fe33) and the tests stayed behind, failing on every run
 * since -- eight red tests that nobody could act on, hiding any real one.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

// Mock next/navigation
const mockPush = vi.fn()
const mockRefresh = vi.fn()
const mockGet = vi.fn()
vi.mock('next/navigation', () => ({
  useSearchParams: () => ({ get: mockGet }),
  useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
  usePathname: () => '/auth/sign-in',
}))

// Mock next/link
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

// Mock lucide-react icons
vi.mock('lucide-react', () => ({
  Eye: () => <svg data-testid="icon-eye" />,
  EyeOff: () => <svg data-testid="icon-eye-off" />,
  Fingerprint: () => <svg data-testid="icon-fingerprint" />,
  Gauge: () => <svg data-testid="icon-gauge" />,
  Loader2: () => <svg data-testid="icon-loader" />,
  PlayCircle: () => <svg data-testid="icon-play-circle" />,
  XCircle: () => <svg data-testid="icon-xcircle" />,
}))

// Mock UI components
vi.mock('@/components/ui/button', () => ({
  Button: ({
    children,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: string
  }) => <button {...props}>{children}</button>,
}))
vi.mock('@/components/ui/input', () => ({
  Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}))
vi.mock('@/components/ui/label', () => ({
  Label: ({ children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) => (
    <label {...props}>{children}</label>
  ),
}))
vi.mock('@/components/ui/separator', () => ({
  Separator: () => <hr />,
}))

// Mock authClient
const mockSignInEmail = vi.fn()
const mockSignInSocial = vi.fn()
const mockUseSession = vi.fn()
vi.mock('@/lib/auth-client', () => ({
  signIn: {
    email: (...args: unknown[]) => mockSignInEmail(...args),
    social: (...args: unknown[]) => mockSignInSocial(...args),
  },
  authClient: {},
  useSession: () => mockUseSession(),
}))

import { SignInForm } from '@/app/(public)/auth/sign-in/sign-in-form'

// A successful sign-in leaves with a full page load (window.location), not the
// client router, so the authenticated layout reads the new session cookie
// rather than a router cache from before it existed. jsdom cannot navigate, so
// location is replaced with a plain object whose href records the destination.
const realLocation = window.location
let navigatedTo: string
beforeEach(() => {
  vi.resetAllMocks()
  mockGet.mockReturnValue(null)
  mockUseSession.mockReturnValue({ data: null, isPending: false })
  navigatedTo = ''
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      ...realLocation,
      get href() {
        return navigatedTo ? new URL(navigatedTo, realLocation.origin).href : realLocation.href
      },
      set href(value: string) {
        navigatedTo = value
      },
    },
  })
})
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation })
})

async function signInWithPassword() {
  await userEvent.type(screen.getByLabelText('Email'), 'user@test.com')
  await userEvent.type(screen.getByLabelText('Password'), 'password123')
  await userEvent.click(screen.getByText('Sign In'))
}

describe('SignInForm — email and password', () => {
  it('signs in and goes to the dashboard', async () => {
    mockSignInEmail.mockResolvedValue({ error: null })
    render(<SignInForm registrationDisabled={false} />)

    await signInWithPassword()

    await waitFor(() => {
      expect(mockSignInEmail).toHaveBeenCalledWith({
        email: 'user@test.com',
        password: 'password123',
      })
    })
    // `/dashboard`, not `/`: the root is the public landing page.
    expect(navigatedTo).toBe('/dashboard')
  })

  it('honours an in-app ?redirect= after signing in', async () => {
    mockGet.mockImplementation((key: string) => (key === 'redirect' ? '/vehicles/abc' : null))
    mockSignInEmail.mockResolvedValue({ error: null })
    render(<SignInForm registrationDisabled={false} />)

    await signInWithPassword()

    await waitFor(() => expect(navigatedTo).toBe('/vehicles/abc'))
  })

  it('refuses to follow an off-site ?redirect=', async () => {
    // The open redirect: a phishing mail links to the real sign-in page with
    // ?redirect=https://evil.example, and the victim lands there signed in.
    mockGet.mockImplementation((key: string) =>
      key === 'redirect' ? 'https://evil.example/' : null
    )
    mockSignInEmail.mockResolvedValue({ error: null })
    render(<SignInForm registrationDisabled={false} />)

    await signInWithPassword()

    await waitFor(() => expect(navigatedTo).not.toBe(''))
    expect(navigatedTo).toBe('/dashboard')
    expect(navigatedTo).not.toContain('evil')
  })

  it('shows the error a wrong password produces', async () => {
    mockSignInEmail.mockResolvedValue({
      error: { status: 401, message: 'Invalid email or password' },
    })
    render(<SignInForm registrationDisabled={false} />)

    await signInWithPassword()

    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument()
    expect(navigatedTo).toBe('')
  })

  it('tells an unverified user a new link was sent and offers the verify page', async () => {
    // Tester report issues 1-3: an account whose first mail never arrived was
    // told only "email not verified", with no way to get another.
    mockSignInEmail.mockResolvedValue({
      error: { status: 403, code: 'EMAIL_NOT_VERIFIED', message: 'Email not verified' },
    })
    render(<SignInForm registrationDisabled={false} />)

    await signInWithPassword()

    expect(await screen.findByText(/sent a new verification link/i)).toBeInTheDocument()
    expect(screen.getByText(/resend the verification email/i).closest('a')).toHaveAttribute(
      'href',
      '/auth/verify-email'
    )
    expect(sessionStorage.getItem('wrms:pending-verification-email')).toBe('user@test.com')
    expect(navigatedTo).toBe('')
  })
})

describe('SignInForm — Google', () => {
  it('renders the Google button', () => {
    render(<SignInForm registrationDisabled={false} />)
    expect(screen.getByText(/continue with google/i)).toBeInTheDocument()
  })

  it('starts the Google flow with a safe callback and an error return address', async () => {
    mockSignInSocial.mockResolvedValue({})
    render(<SignInForm registrationDisabled={false} />)

    await userEvent.click(screen.getByText(/continue with google/i))

    await waitFor(() => {
      expect(mockSignInSocial).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: 'google',
          callbackURL: '/dashboard',
          errorCallbackURL: '/auth/sign-in',
        })
      )
    })
  })

  it('explains a Google sign-up refused because registration is closed', () => {
    // Better Auth returns to errorCallbackURL with ?error=<code>. Before the
    // form read it, this case ended on Better Auth's own bare error page.
    mockGet.mockImplementation((key: string) => (key === 'error' ? 'unable_to_create_user' : null))
    render(<SignInForm registrationDisabled={true} />)

    expect(screen.getByText(/by invitation only/i)).toBeInTheDocument()
  })

  it('shows a generic message for any other Google failure', () => {
    mockGet.mockImplementation((key: string) => (key === 'error' ? 'access_denied' : null))
    render(<SignInForm registrationDisabled={false} />)

    expect(screen.getByText(/could not sign in with google/i)).toBeInTheDocument()
  })
})

describe('SignInForm — already signed in', () => {
  it('leaves for the dashboard without showing the form', async () => {
    mockUseSession.mockReturnValue({ data: { user: { id: 'u1' } }, isPending: false })
    render(<SignInForm registrationDisabled={false} />)

    await waitFor(() => expect(navigatedTo).toBe('/dashboard'))
  })
})
