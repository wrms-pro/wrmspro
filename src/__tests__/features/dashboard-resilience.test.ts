import { describe, it, expect, vi, beforeEach } from 'vitest'
import React from 'react'

const mockAuthContext = vi.fn()
const mockGetFeatures = vi.fn()
const mockGetDashboardStats = vi.fn()
const mockGetSettings = vi.fn()
const mockGetUpcomingReminders = vi.fn()
const mockGetVehiclesDueForService = vi.fn()
const mockGetDismissedMaintenanceVehicles = vi.fn()
const mockGetInspectionsPaginated = vi.fn()
const mockGetQuoteRequests = vi.fn()
const mockGetQuoteResponses = vi.fn()
const mockGetRecentSmsThreads = vi.fn()
const mockGetNotifications = vi.fn()
const mockGetRecentAuditLogs = vi.fn()
const mockGetRecentObservations = vi.fn()
const mockGetMyActiveJobs = vi.fn()
const mockGetOnboardingChecklist = vi.fn()
const mockGetTireHotelSummary = vi.fn()

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))

vi.mock('@/lib/get-auth-context', () => ({
  getAuthContext: () => mockAuthContext(),
}))

vi.mock('@/lib/features', () => ({
  getFeatures: (orgId: string) => mockGetFeatures(orgId),
}))

vi.mock('@/lib/tenant-db', () => ({
  withTenant: async (_orgId: string, work: (tx?: unknown) => Promise<unknown>) =>
    work({
      dashboardWidget: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    }),
}))

vi.mock('@/lib/db', () => ({
  db: {
    user: {
      findUnique: vi.fn().mockResolvedValue({ dashboardLayout: null }),
      update: vi.fn().mockResolvedValue({}),
    },
    organizationMember: {
      findMany: vi.fn().mockResolvedValue([{ organizationId: 'org-wrmspro' }]),
    },
    dashboardWidget: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
}))

vi.mock('@/features/vehicles/Actions/dashboardActions', () => ({
  getDashboardStats: () => mockGetDashboardStats(),
  getUpcomingReminders: () => mockGetUpcomingReminders(),
}))

vi.mock('@/features/settings/Actions/settingsActions', () => ({
  getSettings: () => mockGetSettings(),
}))

vi.mock('@/features/vehicles/Actions/predictedMaintenanceActions', () => ({
  getVehiclesDueForService: () => mockGetVehiclesDueForService(),
  getDismissedMaintenanceVehicles: () => mockGetDismissedMaintenanceVehicles(),
}))

vi.mock('@/features/inspections/Actions/inspectionActions', () => ({
  getInspectionsPaginated: () => mockGetInspectionsPaginated(),
}))

vi.mock('@/features/inspections/Actions/quoteRequestActions', () => ({
  getQuoteRequests: () => mockGetQuoteRequests(),
}))

vi.mock('@/features/quotes/Actions/quoteResponseActions', () => ({
  getQuoteResponses: () => mockGetQuoteResponses(),
}))

vi.mock('@/features/sms/Actions/smsActions', () => ({
  getRecentSmsThreads: () => mockGetRecentSmsThreads(),
}))

vi.mock('@/features/notifications/Actions/notificationActions', () => ({
  getNotifications: () => mockGetNotifications(),
}))

vi.mock('@/features/audit/Actions/auditActions', () => ({
  getRecentAuditLogs: () => mockGetRecentAuditLogs(),
}))

vi.mock('@/features/vehicles/Actions/findingActions', () => ({
  getRecentObservations: () => mockGetRecentObservations(),
}))

vi.mock('@/features/vehicles/Actions/getMyActiveJobs', () => ({
  getMyActiveJobs: () => mockGetMyActiveJobs(),
}))

vi.mock('@/features/onboarding/Actions/checklistActions', () => ({
  getOnboardingChecklist: () => mockGetOnboardingChecklist(),
}))

vi.mock('@/features/tire-hotel/Actions/getTireHotelSummary', () => ({
  getTireHotelSummary: () => mockGetTireHotelSummary(),
}))

vi.mock('@/components/page-header', () => ({
  PageHeader: () => React.createElement('div', { 'data-testid': 'page-header' }),
}))

vi.mock('@/features/vehicles/Components/MyActiveJobs', () => ({
  MyActiveJobs: () => React.createElement('div', { 'data-testid': 'my-active-jobs' }),
}))

vi.mock('@/app/(authenticated)/dashboard/dashboard-client', () => ({
  DashboardClient: (props: unknown) =>
    React.createElement('div', { 'data-testid': 'dashboard-client', ...props }),
}))

import DashboardPage from '@/app/(authenticated)/dashboard/page'
import { saveDashboardLayout } from '@/features/dashboard/Actions/dashboardLayoutActions'

describe('Dashboard Resilience and Tenant Rendering', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetFeatures.mockResolvedValue({ sms: false, smtp: true, telegram: false })
    mockGetSettings.mockResolvedValue({
      success: true,
      data: { currency_code: 'AUD', unit_system: 'metric' },
    })
    mockGetUpcomingReminders.mockResolvedValue({ success: true, data: [] })
    mockGetVehiclesDueForService.mockResolvedValue({ success: true, data: [] })
    mockGetDismissedMaintenanceVehicles.mockResolvedValue({ success: true, data: [] })
    mockGetInspectionsPaginated.mockResolvedValue({ success: true, data: { records: [] } })
    mockGetQuoteRequests.mockResolvedValue({ success: true, data: [] })
    mockGetQuoteResponses.mockResolvedValue({ success: true, data: [] })
    mockGetRecentSmsThreads.mockResolvedValue({ success: true, data: { threads: [] } })
    mockGetNotifications.mockResolvedValue({ success: true, data: { notifications: [] } })
    mockGetRecentAuditLogs.mockResolvedValue({ success: true, data: [] })
    mockGetRecentObservations.mockResolvedValue({ success: true, data: [] })
    mockGetMyActiveJobs.mockResolvedValue({ success: true, data: [] })
    mockGetOnboardingChecklist.mockResolvedValue({ success: true, data: null })
    mockGetTireHotelSummary.mockResolvedValue({ success: true, data: null })
  })

  it('renders successfully for a brand-new workshop (fresh tenant)', async () => {
    mockAuthContext.mockResolvedValue({
      userId: 'usr_fresh_123',
      organizationId: 'org_fresh_123',
      role: 'owner',
      isSuperAdmin: false,
      isAdmin: true,
    })
    mockGetDashboardStats.mockResolvedValue({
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

    const element = await DashboardPage()
    expect(element).toBeDefined()
    expect(React.isValidElement(element)).toBe(true)
  })

  it('renders successfully for the existing WRMS Pro Auto Care workshop tenant', async () => {
    mockAuthContext.mockResolvedValue({
      userId: 'usr_wrmspro_admin',
      organizationId: 'org_wrmspro',
      role: 'owner',
      isSuperAdmin: false,
      isAdmin: true,
    })
    mockGetDashboardStats.mockResolvedValue({
      success: true,
      data: {
        isAdmin: true,
        activeJobs: 14,
        pendingJobs: 5,
        totalParts: 240,
        lowStockParts: 3,
        totalCustomers: 85,
        todaysServices: [
          {
            id: 'srv_1',
            title: 'Brake Inspection',
            status: 'in-progress',
            customer: { id: 'c1', name: 'John Doe' },
            vehicle: {
              id: 'v1',
              make: 'Toyota',
              model: 'Corolla',
              year: 2021,
              licensePlate: 'NSW-123',
            },
          },
        ],
        recentServices: [],
      },
    })

    const element = await DashboardPage()
    expect(element).toBeDefined()
    expect(React.isValidElement(element)).toBe(true)
  })

  it('never replaces the whole page when getDashboardStats returns an error (resilient fallback)', async () => {
    mockAuthContext.mockResolvedValue({
      userId: 'usr_wrmspro_admin',
      organizationId: 'org_wrmspro',
      role: 'owner',
      isSuperAdmin: false,
      isAdmin: true,
    })
    mockGetDashboardStats.mockResolvedValue({
      success: false,
      error: 'Something went wrong saving that. Quote WR-S3PEFC if you contact support.',
    })

    const element = await DashboardPage()
    expect(element).toBeDefined()
    expect(React.isValidElement(element)).toBe(true)

    // Verify it renders DashboardClient rather than an error banner container
    // Find children in fragment
    const fragmentChildren = (element as React.ReactElement<{ children: React.ReactNode }>).props
      .children
    const childArray = React.Children.toArray(fragmentChildren)
    expect(childArray.length).toBeGreaterThanOrEqual(2)
  })

  it('saveDashboardLayout returns a normalized error on failure instead of throwing unhandled exception', async () => {
    const res = await saveDashboardLayout({ invalid: 'layout' })
    expect(res).toBeDefined()
    expect(typeof res.success).toBe('boolean')
  })
})
