import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  authContext: vi.fn(),
  getFeatures: vi.fn(),
  getDashboardStats: vi.fn(),
  getUpcomingReminders: vi.fn(),
  getSettings: vi.fn(),
  getVehiclesDueForService: vi.fn(),
  getDismissedMaintenanceVehicles: vi.fn(),
  getInspectionsPaginated: vi.fn(),
  getQuoteRequests: vi.fn(),
  getQuoteResponses: vi.fn(),
  getRecentSmsThreads: vi.fn(),
  getNotifications: vi.fn(),
  getRecentAuditLogs: vi.fn(),
  getRecentObservations: vi.fn(),
  getMyActiveJobs: vi.fn(),
  getOnboardingChecklist: vi.fn(),
  getTireHotelSummary: vi.fn(),
  userFindUnique: vi.fn(),
  widgetFindMany: vi.fn(),
  routerRefresh: vi.fn(),
  errorReset: vi.fn(),
  warnSpy: vi.fn(),
}))

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.routerRefresh, push: vi.fn() }),
  usePathname: () => '/dashboard',
}))

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}))

vi.mock('lucide-react', () => ({
  AlertTriangle: () => <svg data-testid="icon-alert" />,
  RotateCcw: () => <svg data-testid="icon-retry" />,
}))

vi.mock('@/components/ui/button', () => ({
  Button: ({
    children,
    asChild,
    ...props
  }: React.ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean; variant?: string }) =>
    asChild ? <>{children}</> : <button {...props}>{children}</button>,
}))

vi.mock('@/components/page-header', () => ({
  PageHeader: () => React.createElement('div', { 'data-testid': 'page-header' }),
}))

vi.mock('@/features/vehicles/Components/MyActiveJobs', () => ({
  MyActiveJobs: () => React.createElement('div', { 'data-testid': 'my-active-jobs' }),
}))

vi.mock('@/app/(authenticated)/dashboard/dashboard-client', () => ({
  DashboardClient: (props: Record<string, unknown>) =>
    React.createElement('div', {
      'data-testid': 'dashboard-client',
      'data-stats-error': String(props.statsError ?? ''),
      'data-active-jobs': String((props.stats as { activeJobs: number }).activeJobs),
    }),
}))

vi.mock('@/lib/logger', () => ({
  logger: {
    child: () => ({
      warn: mocks.warnSpy,
      info: vi.fn(),
      error: vi.fn(),
    }),
  },
}))

vi.mock('@/lib/get-auth-context', () => ({
  getAuthContext: () => mocks.authContext(),
}))

vi.mock('@/lib/features', () => ({
  getFeatures: (orgId: string) => mocks.getFeatures(orgId),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: async (_orgId: string, work: (tx: unknown) => Promise<unknown>) =>
    work({
      dashboardWidget: {
        findMany: mocks.widgetFindMany,
      },
    }),
}))

vi.mock('@/lib/db', () => ({
  db: {
    user: { findUnique: mocks.userFindUnique },
  },
}))

vi.mock('@/features/vehicles/Actions/dashboardActions', () => ({
  getDashboardStats: () => mocks.getDashboardStats(),
  getUpcomingReminders: () => mocks.getUpcomingReminders(),
}))
vi.mock('@/features/settings/Actions/settingsActions', () => ({
  getSettings: () => mocks.getSettings(),
}))
vi.mock('@/features/vehicles/Actions/predictedMaintenanceActions', () => ({
  getVehiclesDueForService: () => mocks.getVehiclesDueForService(),
  getDismissedMaintenanceVehicles: () => mocks.getDismissedMaintenanceVehicles(),
}))
vi.mock('@/features/inspections/Actions/inspectionActions', () => ({
  getInspectionsPaginated: () => mocks.getInspectionsPaginated(),
}))
vi.mock('@/features/inspections/Actions/quoteRequestActions', () => ({
  getQuoteRequests: () => mocks.getQuoteRequests(),
}))
vi.mock('@/features/quotes/Actions/quoteResponseActions', () => ({
  getQuoteResponses: () => mocks.getQuoteResponses(),
}))
vi.mock('@/features/sms/Actions/smsActions', () => ({
  getRecentSmsThreads: () => mocks.getRecentSmsThreads(),
}))
vi.mock('@/features/notifications/Actions/notificationActions', () => ({
  getNotifications: () => mocks.getNotifications(),
}))
vi.mock('@/features/audit/Actions/auditActions', () => ({
  getRecentAuditLogs: () => mocks.getRecentAuditLogs(),
}))
vi.mock('@/features/vehicles/Actions/findingActions', () => ({
  getRecentObservations: () => mocks.getRecentObservations(),
}))
vi.mock('@/features/vehicles/Actions/getMyActiveJobs', () => ({
  getMyActiveJobs: () => mocks.getMyActiveJobs(),
}))
vi.mock('@/features/onboarding/Actions/checklistActions', () => ({
  getOnboardingChecklist: () => mocks.getOnboardingChecklist(),
}))
vi.mock('@/features/tire-hotel/Actions/getTireHotelSummary', () => ({
  getTireHotelSummary: () => mocks.getTireHotelSummary(),
}))

import DashboardPage from '@/app/(authenticated)/dashboard/page'
import DashboardError from '@/app/(authenticated)/dashboard/error'

describe('Mission 1 — Dashboard empty-state, read fallback & Try again recovery', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.authContext.mockResolvedValue({
      userId: 'usr-new-owner',
      organizationId: 'org-empty-workshop',
      role: 'owner',
      isSuperAdmin: false,
      isAdmin: true,
    })
    mocks.getFeatures.mockResolvedValue({ sms: false, smtp: true, telegram: false })
    mocks.getDashboardStats.mockResolvedValue({
      success: true,
      data: {
        isAdmin: true,
        activeJobs: 0,
        pendingJobs: 0,
        totalParts: 0,
        lowStockParts: 0,
        totalCustomers: 0,
        todaysServices: [],
        recentServices: [],
      },
    })
    mocks.getSettings.mockResolvedValue({ success: true, data: {} })
    mocks.getUpcomingReminders.mockResolvedValue({ success: true, data: [] })
    mocks.getVehiclesDueForService.mockResolvedValue({ success: true, data: [] })
    mocks.getDismissedMaintenanceVehicles.mockResolvedValue({ success: true, data: [] })
    mocks.getInspectionsPaginated.mockResolvedValue({ success: true, data: { records: [] } })
    mocks.getQuoteRequests.mockResolvedValue({ success: true, data: [] })
    mocks.getQuoteResponses.mockResolvedValue({ success: true, data: [] })
    mocks.getNotifications.mockResolvedValue({ success: true, data: { notifications: [] } })
    mocks.getRecentAuditLogs.mockResolvedValue({ success: true, data: [] })
    mocks.getRecentObservations.mockResolvedValue({ success: true, data: [] })
    mocks.getMyActiveJobs.mockResolvedValue({ success: true, data: [] })
    mocks.getOnboardingChecklist.mockResolvedValue({ success: true, data: null })
    mocks.getTireHotelSummary.mockResolvedValue({ success: true, data: null })
    mocks.userFindUnique.mockResolvedValue({ dashboardLayout: null })
    mocks.widgetFindMany.mockResolvedValue([])
  })

  it('renders clean empty-state for a valid new workshop without throwing into error boundary', async () => {
    const el = await DashboardPage()
    render(el)

    const client = screen.getByTestId('dashboard-client')
    expect(client).toHaveAttribute('data-active-jobs', '0')
    expect(client).toHaveAttribute('data-stats-error', '')
    expect(screen.queryByText(/Failed to load dashboard/i)).not.toBeInTheDocument()
  })

  it('never throws to error boundary when multiple dashboard reads fail/reject (migration drift resilience)', async () => {
    mocks.getFeatures.mockRejectedValueOnce(new Error('column missing'))
    mocks.getDashboardStats.mockRejectedValueOnce(new Error('P2022 service_records.shopFeeAmount'))
    mocks.getOnboardingChecklist.mockRejectedValueOnce(new Error('P2022 service_records.sharedAt'))
    mocks.widgetFindMany.mockRejectedValueOnce(
      new Error('relation dashboard_widgets does not exist')
    )
    mocks.userFindUnique.mockRejectedValueOnce(new Error('DB transient timeout'))

    const el = await DashboardPage()
    render(el)

    const client = screen.getByTestId('dashboard-client')
    expect(client).toHaveAttribute('data-active-jobs', '0')
    expect(client).toHaveAttribute('data-stats-error', '')
    expect(mocks.warnSpy).toHaveBeenCalledWith(
      'dashboard query failed, falling back to safe empty state',
      expect.objectContaining({
        code: 'READ_FAILED',
        refId: expect.stringMatching(/^WR-/),
      })
    )
  })

  it('DashboardError re-runs reads cleanly via router.refresh() + reset() on Try again click', () => {
    const error = Object.assign(new Error('Connection refused'), { digest: 'WR-9K2P4M' })
    render(<DashboardError error={error} reset={mocks.errorReset} />)

    expect(screen.getByText('Failed to load dashboard')).toBeInTheDocument()
    expect(screen.getByText(/Reference: WR-9K2P4M/)).toBeInTheDocument()
    expect(screen.queryByText(/temporary network issue/i)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Try again/i }))
    expect(mocks.routerRefresh).toHaveBeenCalledTimes(1)
    expect(mocks.errorReset).toHaveBeenCalledTimes(1)
  })
})
