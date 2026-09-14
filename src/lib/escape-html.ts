/**
 * Text that is about to be placed inside HTML.
 *
 * Names -- a person's, a workshop's, a vehicle's -- are typed by users and end
 * up in the HTML of emails the platform sends from its own address. Every one
 * of them used to be interpolated as-is, so a workshop named
 * `<a href="https://...">` produced a working link in the invitation mail
 * that a stranger received from us.
 */
export function escapeHtml(value: string | null | undefined): string {
  if (value == null) return ''
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
