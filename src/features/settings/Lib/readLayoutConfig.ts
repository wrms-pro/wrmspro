import type { InvoiceLayoutConfig } from '../Schema/invoiceLayoutSchema'
import { logger } from '@/lib/logger'

const log = logger.child({ component: 'layout-config' })

/**
 * Read a stored invoice or quote layout config.
 *
 * Eight places did `JSON.parse(setting.value)` bare: both public share pages,
 * three PDF routes, the invoice PDF builder, and the two settings actions that
 * read the layout back for its own editor. `AppSetting` is a free-text
 * key/value table, so the value is whatever last wrote it -- a backup restore,
 * the Invoice Ninja importer, a half-finished write, someone in psql. A
 * malformed one threw, and two of those six render a page a customer is
 * looking at, with no login. The workshop's own invoice link would 500 for
 * everyone until somebody found the row and fixed it by hand.
 *
 * A layout is a presentational preference. Losing it costs a workshop its
 * column order; throwing costs it the invoice. So an unreadable value falls
 * back to `{}`, which `mergeWithDefaults` turns into the default layout, and
 * the page renders.
 *
 * It is logged rather than swallowed. Falling back silently would leave a
 * workshop staring at a layout they did not choose with nothing to explain
 * it, and nobody would find out from the invoice itself.
 *
 * Valid JSON of the wrong shape is rejected too. `"null"`, `"[]"` and `"7"`
 * all parse, and spreading any of them into the merge produces a layout that
 * is broken further downstream, where the cause is no longer visible.
 */
export function readLayoutConfig(
  value: string | null | undefined,
  settingKey = 'layoutConfig'
): Partial<InvoiceLayoutConfig> {
  if (!value) return {}

  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch (error) {
    log.warn('Stored layout config is not valid JSON; falling back to the default layout', {
      settingKey,
      err: error instanceof Error ? error.message : String(error),
    })
    return {}
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    log.warn('Stored layout config is not an object; falling back to the default layout', {
      settingKey,
      received: Array.isArray(parsed) ? 'array' : typeof parsed,
    })
    return {}
  }

  return parsed as Partial<InvoiceLayoutConfig>
}
