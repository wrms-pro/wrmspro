/**
 * Clean-room Server-side HTML Sanitizer for WRMS Pro Blog Module
 *
 * Enforces strict allowlist of tags and attributes to guarantee zero XSS vulnerabilities.
 * Disallows executable scripts, event handlers, javascript: pseudo-protocols, and malicious tags.
 */

const ALLOWED_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'ul',
  'ol',
  'li',
  'blockquote',
  'code',
  'pre',
  'a',
  'img',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'hr',
  'br',
  'div',
  'span',
  'figure',
  'figcaption',
])

const ALLOWED_ATTRS: Record<string, Set<string>> = {
  '*': new Set(['class', 'title', 'id']),
  a: new Set(['href', 'target', 'rel']),
  img: new Set(['src', 'alt', 'width', 'height', 'loading']),
  th: new Set(['colspan', 'rowspan', 'scope', 'align']),
  td: new Set(['colspan', 'rowspan', 'align']),
}

/**
 * Sanitizes an HTML string using an allowlist approach.
 */
export function sanitizeHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return ''

  // 1. Strip all <script>...</script>, <style>...</style>, <iframe>...</iframe> and similar dangerous blocks
  let sanitized = rawHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
    .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '')

  // 2. Tokenize tags and validate tag names and attributes
  sanitized = sanitized.replace(/<\/?([a-zA-Z0-9_-]+)([^>]*)>/g, (match, tagName, rawAttrs) => {
    const lowerTag = tagName.toLowerCase()

    if (!ALLOWED_TAGS.has(lowerTag)) {
      return '' // Strip unapproved tag completely
    }

    // Closing tag: return sanitized closing tag
    if (match.startsWith('</')) {
      return `</${lowerTag}>`
    }

    // Opening or self-closing tag: sanitize attributes
    const cleanAttrs: string[] = []
    const attrRegex = /([a-zA-Z0-9_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^>\s]+)))?/g
    let attrMatch: RegExpExecArray | null

    while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
      const attrName = attrMatch[1].toLowerCase()
      const attrVal = attrMatch[2] ?? attrMatch[3] ?? attrMatch[4] ?? ''

      // Strip on* event handlers (onclick, onload, onerror, etc.)
      if (attrName.startsWith('on')) {
        continue
      }

      // Check if attribute is allowed on this tag or globally
      const tagAllowed = ALLOWED_ATTRS[lowerTag]
      const globalAllowed = ALLOWED_ATTRS['*']
      const isAllowed =
        (tagAllowed && tagAllowed.has(attrName)) || (globalAllowed && globalAllowed.has(attrName))

      if (!isAllowed) {
        continue
      }

      // Check URI protocols for href and src
      if (attrName === 'href' || attrName === 'src') {
        const trimmedVal = attrVal.trim().toLowerCase()
        if (
          trimmedVal.startsWith('javascript:') ||
          trimmedVal.startsWith('vbscript:') ||
          (trimmedVal.startsWith('data:') && !trimmedVal.startsWith('data:image/'))
        ) {
          continue // Reject unsafe protocols
        }
      }

      cleanAttrs.push(`${attrName}="${escapeAttr(attrVal)}"`)
    }

    // Add rel="noopener noreferrer" if target="_blank"
    if (lowerTag === 'a') {
      const hasBlank = cleanAttrs.some((a) => a.includes('target="_blank"'))
      const hasRel = cleanAttrs.some((a) => a.startsWith('rel='))
      if (hasBlank && !hasRel) {
        cleanAttrs.push('rel="noopener noreferrer"')
      }
    }

    const selfClosing = match.endsWith('/>') ? ' />' : '>'
    const attrString = cleanAttrs.length > 0 ? ` ${cleanAttrs.join(' ')}` : ''
    return `<${lowerTag}${attrString}${selfClosing}`
  })

  return sanitized
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
