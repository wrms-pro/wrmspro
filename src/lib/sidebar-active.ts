export function normalizeNavPath(path: string): string {
  const withoutQuery = path.split(/[?#]/)[0] || '/'
  return withoutQuery.length > 1 ? withoutQuery.replace(/\/+$/, '') : withoutQuery
}

/**
 * Determines whether a sidebar/navigation item should be highlighted as active.
 *
 * Rule:
 * - Exact pathname match is always active (`pathname === itemHref`).
 * - Otherwise, a parent segment match (`pathname.startsWith(itemHref + '/')`)
 *   is active ONLY when no more-specific (longer) item in the same navigation
 *   list also matches `pathname`.
 *
 * This prevents parent routes such as `/inventory` from staying highlighted
 * alongside child routes like `/inventory/suppliers` or
 * `/inventory/purchase-orders`.
 */
export function isNavItemActive(
  pathname: string,
  itemHref: string,
  allNavHrefs: readonly string[]
): boolean {
  const current = normalizeNavPath(pathname)
  const target = normalizeNavPath(itemHref)
  if (!target) return false
  if (current === target) return true
  if (target === '/') return false

  if (!current.startsWith(`${target}/`)) {
    return false
  }

  return !allNavHrefs.some((candidateHref) => {
    const candidate = normalizeNavPath(candidateHref)
    if (!candidate || candidate === target || candidate === '/') return false
    if (candidate.length <= target.length) return false
    return current === candidate || current.startsWith(`${candidate}/`)
  })
}
