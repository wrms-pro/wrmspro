import type * as React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const mockPush = vi.fn()
const mockRefresh = vi.fn()
const mockGet = vi.fn()

vi.mock('next/navigation', () => ({
  useSearchParams: () => ({ get: mockGet }),
  useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
  usePathname: () => '/',
}))

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} data-next-link="true" {...props}>
      {children}
    </a>
  ),
}))

vi.mock('lucide-react', () => ({
  ArrowRight: () => <svg data-testid="icon-arrow-right" />,
  Car: () => <svg data-testid="icon-car" />,
  ClipboardCheck: () => <svg data-testid="icon-clipboard-check" />,
  FileQuestion: () => <svg data-testid="icon-file-question" />,
  FileText: () => <svg data-testid="icon-file-text" />,
  LayoutDashboard: () => <svg data-testid="icon-layout-dashboard" />,
  Loader2: () => <svg data-testid="icon-loader" />,
  LogOut: () => <svg data-testid="icon-logout" />,
  Mail: () => <svg data-testid="icon-mail" />,
  Menu: () => <svg data-testid="icon-menu" />,
  Shield: () => <svg data-testid="icon-shield" />,
  Wrench: () => <svg data-testid="icon-wrench" />,
  XCircle: () => <svg data-testid="icon-xcircle" />,
}))

vi.mock('@/components/auth-logo', () => ({
  AuthLogo: ({ alt }: { alt: string }) => <span data-testid="auth-logo">{alt}</span>,
}))

vi.mock('@/components/ui/button', () => ({
  Button: ({
    children,
    asChild,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
    asChild?: boolean
    variant?: string
    size?: string
  }) => (asChild ? <>{children}</> : <button {...props}>{children}</button>),
}))

vi.mock('@/components/ui/input', () => ({
  Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
}))

vi.mock('@/components/ui/label', () => ({
  Label: ({ children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) => (
    <label {...props}>{children}</label>
  ),
}))

vi.mock('@/components/ui/checkbox', () => ({
  Checkbox: ({
    checked,
    onCheckedChange,
    id,
  }: {
    checked?: boolean
    onCheckedChange?: (checked: boolean) => void
    id?: string
  }) => (
    <input
      id={id}
      type="checkbox"
      checked={Boolean(checked)}
      onChange={(e) => onCheckedChange?.(e.target.checked)}
    />
  ),
}))

vi.mock('@/components/ui/card', () => ({
  Card: ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
  CardHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CardTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
  CardDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  CardContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('@/components/ui/tabs', () => ({
  Tabs: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TabsList: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  TabsTrigger: ({ children }: { children: React.ReactNode }) => (
    <button type="button">{children}</button>
  ),
  TabsContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

vi.mock('@/components/ui/sheet', () => ({
  Sheet: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SheetContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SheetHeader: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SheetTitle: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SheetTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

const mockVerifyTotp = vi.fn()
const mockVerifyBackupCode = vi.fn()
const mockUseSession = vi.fn()

vi.mock('@/lib/auth-client', () => ({
  authClient: {
    twoFactor: {
      verifyTotp: (...args: unknown[]) => mockVerifyTotp(...args),
      verifyBackupCode: (...args: unknown[]) => mockVerifyBackupCode(...args),
    },
  },
  useSession: () => mockUseSession(),
}))

import VerifyTwoFactorPage from '@/app/(public)/auth/verify-2fa/page'
import { AuthButtons } from '@/app/(public)/auth-buttons'
import { PortalLoginForm } from '@/features/portal/Components/PortalLoginForm'
import { PortalHeader } from '@/features/portal/Components/PortalHeader'

const realLocation = window.location
const realFetch = global.fetch
let navigatedTo = ''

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
  global.fetch = realFetch
})

describe('Post-login routing & hydration regression guards', () => {
  it('VerifyTwoFactorPage uses a full page load after TOTP verification instead of router.push', async () => {
    mockGet.mockImplementation((key: string) => (key === 'redirect' ? '/work-orders/wo-1' : null))
    mockVerifyTotp.mockResolvedValue({ data: { status: true }, error: null })

    render(<VerifyTwoFactorPage />)

    await userEvent.type(screen.getByLabelText(/Authentication Code/i), '123456')
    fireEvent.submit(screen.getByLabelText(/Authentication Code/i).closest('form')!)

    await waitFor(() => {
      expect(mockVerifyTotp).toHaveBeenCalledWith({ code: '123456', trustDevice: false })
      expect(navigatedTo).toBe('/work-orders/wo-1')
    })
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('VerifyTwoFactorPage falls back to /dashboard for unsafe redirect params on backup verification', async () => {
    mockGet.mockImplementation((key: string) =>
      key === 'redirect' ? 'https://evil.example/steal' : null
    )
    mockVerifyBackupCode.mockResolvedValue({ data: { status: true }, error: null })

    render(<VerifyTwoFactorPage />)

    await userEvent.click(screen.getByRole('button', { name: /Use a backup code/i }))
    await userEvent.type(screen.getByLabelText(/Backup Code/i), 'backup-code-1')
    fireEvent.submit(screen.getByLabelText(/Backup Code/i).closest('form')!)

    await waitFor(() => {
      expect(mockVerifyBackupCode).toHaveBeenCalledWith({
        code: 'backup-code-1',
        trustDevice: false,
      })
      expect(navigatedTo).toBe('/dashboard')
    })
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('AuthButtons renders a native anchor to /dashboard so public marketing pages never prefetch stale unauth Router Cache', () => {
    mockUseSession.mockReturnValue({
      data: { user: { id: 'u1', email: 'owner@workshop.com' } },
      isPending: false,
    })

    render(<AuthButtons />)

    const dashboardLink = screen.getByRole('link', { name: /Dashboard/i })
    expect(dashboardLink).toHaveAttribute('href', '/dashboard')
    expect(dashboardLink).not.toHaveAttribute('data-next-link', 'true')
  })

  it('PortalLoginForm performs a full navigation to /portal/[orgId]/dashboard after SMS verification', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) })
    global.fetch = mockFetch as unknown as typeof fetch

    render(<PortalLoginForm orgId="org-123" smsEnabled defaultCountryCode="+61" />)

    const phoneInput = document.getElementById('sms-phone') as HTMLInputElement
    await userEvent.type(phoneInput, '412345678')
    fireEvent.submit(phoneInput.closest('form')!)

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/public/portal/org-123/auth/sms-request',
        expect.objectContaining({ method: 'POST' })
      )
      expect(document.getElementById('sms-code')).toBeInTheDocument()
    })

    const codeInput = document.getElementById('sms-code') as HTMLInputElement
    await userEvent.type(codeInput, '654321')
    fireEvent.submit(codeInput.closest('form')!)

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        '/api/public/portal/org-123/auth/sms-verify',
        expect.objectContaining({ method: 'POST' })
      )
      expect(navigatedTo).toBe('/portal/org-123/dashboard')
    })
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('PortalHeader clears Router Cache with a full navigation to login on sign-out', async () => {
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) })
    global.fetch = mockFetch as unknown as typeof fetch

    render(<PortalHeader orgId="org-123" orgName="Apex Auto" customerName="Jane" />)

    const signOutButtons = screen.getAllByRole('button', { name: /Sign out/i })
    await userEvent.click(signOutButtons[0])

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/public/portal/org-123/auth/logout', {
        method: 'POST',
      })
      expect(navigatedTo).toBe('/portal/org-123/auth/login')
    })
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockRefresh).not.toHaveBeenCalled()
  })
})
