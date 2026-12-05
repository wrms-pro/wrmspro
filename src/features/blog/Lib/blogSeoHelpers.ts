export interface ExtractedFaq {
  q: string
  a: string
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function escapeHtmlText(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const INTERNAL_LINK_TARGETS: Array<{
  keywords: string[]
  href: string
  title: string
}> = [
  {
    keywords: ['billing', 'invoic', 'ato', 'gst', 'tax', 'payment'],
    href: '/use-cases/billing-invoicing',
    title: 'ATO-Compliant Workshop Billing Software',
  },
  {
    keywords: ['dvi', 'inspection', 'servicing', 'logbook', 'warranty', 'acl'],
    href: '/use-cases/servicing-inspections',
    title: 'Digital Vehicle Inspection Compliance',
  },
  {
    keywords: ['fleet', 'commercial', 'corporate portal', 'ute'],
    href: '/use-cases/fleet-maintenance',
    title: 'Fleet Maintenance Logbook Servicing',
  },
  {
    keywords: ['tyre', 'tire', 'wheel', 'tread'],
    href: '/use-cases/tyre-shops',
    title: 'WRMS Pro Tyre Shop & Hotel Management',
  },
  {
    keywords: ['part', 'inventory', 'stock', 'supplier'],
    href: '/use-cases/parts-inventory-management',
    title: 'WRMS Pro Parts & Inventory Control',
  },
  {
    keywords: ['customer', 'portal', 'booking', 'reminder', 'crm'],
    href: '/use-cases/customer-management',
    title: 'WRMS Pro Customer Portal & CRM',
  },
]

function resolveInternalLinkTarget(label: string): { href: string; title: string } {
  const lower = label.toLowerCase()
  for (const entry of INTERNAL_LINK_TARGETS) {
    if (entry.keywords.some((kw) => lower.includes(kw))) {
      return { href: entry.href, title: entry.title }
    }
  }
  return {
    href: '/use-cases/auto-repair-workshops',
    title: 'WRMS Pro Workshop Management Software',
  }
}

/**
 * Converts any `[Internal Link: ...]` placeholders into real semantic HTML anchor
 * links pointing to WRMS Pro feature pages so crawlers follow and index them.
 */
export function convertInternalLinkPlaceholders(content: string): string {
  if (!content || typeof content !== 'string') return ''

  return content.replace(/\[Internal Link:\s*([^\]]+?)\s*\]/gi, (_match, rawLabel: string) => {
    const label = rawLabel.trim()
    if (!label) return ''
    const { href, title } = resolveInternalLinkTarget(label)
    return `<a href="${href}" title="${escapeHtmlText(title)}" class="font-semibold text-brand-text underline underline-offset-4">${escapeHtmlText(label)}</a>`
  })
}

/**
 * Extracts Q&A pairs from HTML or Markdown blog content so `BlogPostPage` can
 * automatically emit Google-compatible `FAQPage` JSON-LD structured data.
 */
export function extractBlogFaqs(content: string): ExtractedFaq[] {
  if (!content || typeof content !== 'string') return []

  const faqs: ExtractedFaq[] = []
  const seenQuestions = new Set<string>()

  const pushPair = (rawQ: string, rawA: string) => {
    const q = stripTags(rawQ)
    const a = stripTags(rawA)
    if (!q || !a || q.length < 8 || a.length < 15) return
    const key = q.toLowerCase()
    if (seenQuestions.has(key)) return
    seenQuestions.add(key)
    faqs.push({ q, a })
  }

  // Pattern 1: HTML Q/A paragraphs (<p><strong>Q:</strong> ...</p><p><strong>A:</strong> ...</p>)
  // or single paragraph containing both Q: and A: separated by <br>
  const htmlQaParagraphsRe =
    /<p[^>]*>\s*(?:<(?:strong|b)[^>]*>)?\s*Q:\s*(?:<\/(?:strong|b)>)?\s*([\s\S]*?)<\/p>\s*<p[^>]*>\s*(?:<(?:strong|b)[^>]*>)?\s*A:\s*(?:<\/(?:strong|b)>)?\s*([\s\S]*?)<\/p>/gi
  for (const match of content.matchAll(htmlQaParagraphsRe)) {
    pushPair(match[1], match[2])
  }

  // Pattern 2: HTML Q + <br> + A inside the same <p>
  if (faqs.length === 0) {
    const htmlSamePRe =
      /<p[^>]*>\s*(?:<(?:strong|b)[^>]*>)?\s*Q:\s*(?:<\/(?:strong|b)>)?\s*([\s\S]*?)<br\s*\/?>\s*(?:<(?:strong|b)[^>]*>)?\s*A:\s*(?:<\/(?:strong|b)>)?\s*([\s\S]*?)<\/p>/gi
    for (const match of content.matchAll(htmlSamePRe)) {
      pushPair(match[1], match[2])
    }
  }

  // Pattern 3: Markdown **Q:** ... \n **A:** ...
  if (faqs.length === 0) {
    const mdQaRe =
      /(?:^|\n)\*\*Q:\*\*\s*([^\n]+)\s*\n+\*\*A:\*\*\s*([\s\S]*?)(?=\n+\*\*Q:\*\*|\n+#|\s*$)/gi
    for (const match of content.matchAll(mdQaRe)) {
      pushPair(match[1], match[2])
    }
  }

  // Pattern 4: HTML <h3>Question?</h3><p>Answer</p> within an FAQ <h2> section
  if (faqs.length === 0) {
    const faqSectionMatch =
      /<h2[^>]*>[^<]*(?:Frequently Asked Questions|FAQ)[^<]*<\/h2>([\s\S]*?)(?=<h2\b|<aside\b|$)/i.exec(
        content
      )
    if (faqSectionMatch) {
      const headingQaRe = /<h3[^>]*>([\s\S]*?)<\/h3>\s*<p[^>]*>([\s\S]*?)<\/p>/gi
      for (const match of faqSectionMatch[1].matchAll(headingQaRe)) {
        pushPair(match[1], match[2])
      }
    }
  }

  return faqs.slice(0, 10)
}
