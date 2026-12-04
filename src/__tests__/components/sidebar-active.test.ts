import { describe, expect, it } from 'vitest'
import { isNavItemActive, normalizeNavPath } from '@/lib/sidebar-active'

const BUSINESS_MENU_HREFS = [
  '/dashboard',
  '/customers',
  '/vehicles',
  '/work-orders',
  '/quotes',
  '/billing',
  '/inventory',
  '/inventory/suppliers',
  '/inventory/purchase-orders',
  '/settings',
]

describe('sidebar active-link matching (Mission B)', () => {
  it('highlights ONLY Inventory when on /inventory', () => {
    expect(isNavItemActive('/inventory', '/inventory', BUSINESS_MENU_HREFS)).toBe(true)
    expect(isNavItemActive('/inventory', '/inventory/suppliers', BUSINESS_MENU_HREFS)).toBe(false)
    expect(isNavItemActive('/inventory', '/inventory/purchase-orders', BUSINESS_MENU_HREFS)).toBe(
      false
    )
  })

  it('highlights ONLY Suppliers when on /inventory/suppliers (no double-highlight with Inventory)', () => {
    expect(isNavItemActive('/inventory/suppliers', '/inventory', BUSINESS_MENU_HREFS)).toBe(false)
    expect(
      isNavItemActive('/inventory/suppliers', '/inventory/suppliers', BUSINESS_MENU_HREFS)
    ).toBe(true)
    expect(
      isNavItemActive('/inventory/suppliers', '/inventory/purchase-orders', BUSINESS_MENU_HREFS)
    ).toBe(false)
  })

  it('highlights ONLY Suppliers on nested leaf routes like /inventory/suppliers/sup_123', () => {
    expect(isNavItemActive('/inventory/suppliers/sup_123', '/inventory', BUSINESS_MENU_HREFS)).toBe(
      false
    )
    expect(
      isNavItemActive('/inventory/suppliers/sup_123', '/inventory/suppliers', BUSINESS_MENU_HREFS)
    ).toBe(true)
  })

  it('highlights ONLY Purchase Orders on /inventory/purchase-orders', () => {
    expect(isNavItemActive('/inventory/purchase-orders', '/inventory', BUSINESS_MENU_HREFS)).toBe(
      false
    )
    expect(
      isNavItemActive('/inventory/purchase-orders', '/inventory/suppliers', BUSINESS_MENU_HREFS)
    ).toBe(false)
    expect(
      isNavItemActive(
        '/inventory/purchase-orders',
        '/inventory/purchase-orders',
        BUSINESS_MENU_HREFS
      )
    ).toBe(true)
  })

  it('highlights Inventory for non-child detail pages like /inventory/part_456', () => {
    expect(isNavItemActive('/inventory/part_456', '/inventory', BUSINESS_MENU_HREFS)).toBe(true)
    expect(
      isNavItemActive('/inventory/part_456', '/inventory/suppliers', BUSINESS_MENU_HREFS)
    ).toBe(false)
  })

  it('respects path segment boundaries and trailing slashes / query params', () => {
    expect(normalizeNavPath('/inventory/suppliers/?tab=active#top')).toBe('/inventory/suppliers')
    expect(isNavItemActive('/work-orders', '/work', ['/work', '/work-orders'])).toBe(false)
    expect(isNavItemActive('/admin/blog/edit/1', '/admin', ['/admin', '/admin/blog'])).toBe(false)
    expect(isNavItemActive('/admin/blog/edit/1', '/admin/blog', ['/admin', '/admin/blog'])).toBe(
      true
    )
  })
})
