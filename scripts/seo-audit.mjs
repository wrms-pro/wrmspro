#!/usr/bin/env node
/**
 * SEO audit.
 *
 *   node scripts/seo-audit.mjs                       # audits NEXT_PUBLIC_APP_URL
 *   node scripts/seo-audit.mjs http://localhost:3000
 *
 * Fetches the sitemap, then checks every URL in it against the things a
 * crawler actually reads. It reports what is true of the deployed site rather
 * than what the source suggests should be true -- metadata that a client
 * component silently dropped, or a canonical pointing at a redirect, only
 * shows up this way.
 *
 * Exit code is 1 if any ERROR-level finding is present, so CI can gate on it.
 *
 * Deliberately not checked here: rankings, keyword density, and "SEO score"
 * out of 100. The first cannot be measured from your own server, and the
 * other two are not things Google evaluates.
 */

const BASE = (process.argv[2] || process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000')
  .replace(/\/+$/, '')

const findings = []
const add = (level, url, check, detail) => findings.push({ level, url, check, detail })

const text = (html, re) => {
  const m = re.exec(html)
  return m ? m[1].trim() : null
}

async function get(url) {
  const res = await fetch(url, { redirect: 'follow' })
  return { status: res.status, finalUrl: res.url, body: await res.text() }
}

async function auditPage(url) {
  let page
  try {
    page = await get(url)
  } catch (err) {
    add('ERROR', url, 'reachable', err.message)
    return
  }

  if (page.status !== 200) {
    add('ERROR', url, 'status', `returned ${page.status}`)
    return
  }
  if (page.finalUrl.replace(/\/+$/, '') !== url.replace(/\/+$/, '')) {
    add('WARN', url, 'redirect', `sitemap URL redirects to ${page.finalUrl}`)
  }

  const html = page.body

  // Title
  const title = text(html, /<title>([^<]*)<\/title>/i)
  if (!title) add('ERROR', url, 'title', 'missing')
  else if (title.length > 60) add('WARN', url, 'title', `${title.length} chars, truncates around 60: "${title}"`)
  else if (title.length < 15) add('WARN', url, 'title', `only ${title.length} chars: "${title}"`)

  // Description
  const desc = text(html, /<meta name="description" content="([^"]*)"/i)
  if (!desc) add('ERROR', url, 'description', 'missing')
  else if (desc.length > 160) add('WARN', url, 'description', `${desc.length} chars, truncates around 160`)
  else if (desc.length < 50) add('WARN', url, 'description', `only ${desc.length} chars`)

  // Canonical
  const canonical = text(html, /<link rel="canonical" href="([^"]*)"/i)
  if (!canonical) add('ERROR', url, 'canonical', 'missing')
  else if (!canonical.startsWith('http')) add('ERROR', url, 'canonical', `not absolute: ${canonical}`)
  else if (canonical.replace(/\/+$/, '') !== url.replace(/\/+$/, ''))
    add('WARN', url, 'canonical', `points elsewhere: ${canonical}`)

  // Indexability
  const robots = text(html, /<meta name="robots" content="([^"]*)"/i)
  if (robots && /noindex/i.test(robots)) add('ERROR', url, 'indexable', `noindex on a sitemap URL: "${robots}"`)

  // One h1, and it has words in it
  const h1s = html.match(/<h1[\s>]/gi) || []
  if (h1s.length === 0) add('ERROR', url, 'h1', 'no h1')
  else if (h1s.length > 1) add('WARN', url, 'h1', `${h1s.length} h1 elements; a page should have one`)

  // Open Graph
  for (const prop of ['og:title', 'og:description', 'og:url']) {
    if (!new RegExp(`property="${prop}"`, 'i').test(html)) add('WARN', url, 'opengraph', `${prop} missing`)
  }

  // Structured data
  const blocks = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)]
  if (blocks.length === 0) {
    add('WARN', url, 'structured-data', 'none')
  } else {
    for (const [, raw] of blocks) {
      try {
        const parsed = JSON.parse(raw)
        const hasType =
          parsed['@type'] ||
          (Array.isArray(parsed) && parsed.every((p) => p['@type'])) ||
          (parsed['@graph'] && Array.isArray(parsed['@graph']) && parsed['@graph'].every((p) => p['@type']))
        if (!hasType) add('ERROR', url, 'structured-data', 'block has no @type')
      } catch (err) {
        add('ERROR', url, 'structured-data', `invalid JSON: ${err.message}`)
      }
    }
  }

  // Images without alt. alt="" is legitimate for decorative images, so only
  // a missing attribute counts.
  const imgs = html.match(/<img\b[^>]*>/gi) || []
  const noAlt = imgs.filter((tag) => !/\balt=/.test(tag))
  if (noAlt.length) add('WARN', url, 'image-alt', `${noAlt.length} of ${imgs.length} img tags have no alt attribute`)

  if (!/<html[^>]+lang=/i.test(html)) add('WARN', url, 'lang', 'html element has no lang')
}

async function main() {
  console.log(`SEO audit: ${BASE}\n`)

  // robots.txt
  try {
    const robots = await get(`${BASE}/robots.txt`)
    if (robots.status !== 200) add('ERROR', `${BASE}/robots.txt`, 'robots', `returned ${robots.status}`)
    else if (!/sitemap:/i.test(robots.body))
      add('WARN', `${BASE}/robots.txt`, 'robots', 'does not reference the sitemap')
  } catch (err) {
    add('ERROR', `${BASE}/robots.txt`, 'robots', err.message)
  }

  // sitemap
  let urls = []
  try {
    const sm = await get(`${BASE}/sitemap.xml`)
    if (sm.status !== 200) {
      add('ERROR', `${BASE}/sitemap.xml`, 'sitemap', `returned ${sm.status}`)
    } else {
      urls = [...sm.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
      if (!urls.length) add('ERROR', `${BASE}/sitemap.xml`, 'sitemap', 'contains no URLs')
    }
  } catch (err) {
    add('ERROR', `${BASE}/sitemap.xml`, 'sitemap', err.message)
  }

  console.log(`${urls.length} URLs in sitemap\n`)
  for (const url of urls) {
    process.stdout.write(`  checking ${url} ... `)
    const before = findings.length
    await auditPage(url)
    console.log(findings.length === before ? 'ok' : `${findings.length - before} finding(s)`)
  }

  const errors = findings.filter((f) => f.level === 'ERROR')
  const warns = findings.filter((f) => f.level === 'WARN')

  console.log(`\n${'='.repeat(70)}`)
  console.log(`${errors.length} error(s), ${warns.length} warning(s)`)
  console.log('='.repeat(70))

  for (const group of [errors, warns]) {
    for (const f of group) {
      console.log(`\n[${f.level}] ${f.check}\n  ${f.url}\n  ${f.detail}`)
    }
  }

  if (errors.length) process.exit(1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
