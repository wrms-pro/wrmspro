/**
 * CSV cells and rows, for every export in the app.
 *
 * Two jobs. The RFC 4180 one: a comma, quote or line break inside a value
 * wraps it in quotes and doubles its quotes, or the row splits in two.
 *
 * And formula injection. A spreadsheet treats a cell starting with `=`, `+`,
 * `-` or `@` as a formula, and those cells here are free text somebody typed --
 * a job title, a note on a time entry. `=HYPERLINK(...)` in a note would run
 * on the payroll clerk's machine. Such text gets a leading apostrophe, which
 * spreadsheets display as plain text. Numbers are passed as numbers and never
 * get one, so a genuinely negative figure still reads as a number.
 */

const NEEDS_QUOTING = /[",\r\n]/
const FORMULA_START = /^[=+\-@\t\r]/

export type CsvValue = string | number | null | undefined

export function csvCell(value: CsvValue): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  const text = FORMULA_START.test(value) ? `'${value}` : value
  return NEEDS_QUOTING.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Rows joined with CRLF, which is what the format specifies and Excel expects. */
export function toCsv(rows: CsvValue[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n')
}
