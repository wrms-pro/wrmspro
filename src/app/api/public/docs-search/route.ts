import { createFromSource } from 'fumadocs-core/search/server';
import { rateLimit } from '@/lib/rate-limit';
import { sectionOf } from '@/features/docs/lib/sections';
import { source } from '@/features/docs/lib/source';

/**
 * Documentation search.
 *
 * Each page is indexed with its section as a breadcrumb and tag, and with its
 * `keywords` front matter folded in, so the words workshop staff actually type
 * ("rego", "job card", "tech can't see job") find the right page even when the
 * page itself uses the product term.
 */
const server = createFromSource(source, {
  buildIndex(page) {
    const section = sectionOf(page.url);
    const keywords = page.data.keywords?.join(' ');
    const structuredData = page.data.structuredData;
    return {
      id: page.url,
      url: page.url,
      title: page.data.title,
      description: page.data.description,
      breadcrumbs: section ? [section.title] : undefined,
      tag: section?.slug ?? 'docs',
      structuredData: keywords
        ? {
            ...structuredData,
            contents: [...structuredData.contents, { heading: undefined, content: keywords }],
          }
        : structuredData,
    };
  },
});

type Result = Awaited<ReturnType<typeof server.search>>[number];

/** Search terms, lower-cased, without very short words. */
function terms(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9+%-]+/)
    .filter((t) => t.length > 1);
}

/**
 * How strongly a page's own title and keywords match the query. Full-text
 * relevance alone lets a page that merely mentions "card" outrank the page a
 * "job card" search is really after; a page whose title or keywords carry the
 * phrase should come first.
 */
function pageBoost(url: string, query: string, words: string[]): number {
  const page = source.getPage(
    url
      .replace(/^\/docs\/?/, '')
      .split('/')
      .filter(Boolean),
  );
  if (!page) return 0;
  const title = page.data.title.toLowerCase();
  const keywords = (page.data.keywords ?? []).map((k) => k.toLowerCase());
  const phrase = query.trim().toLowerCase();
  let score = 0;
  if (title === phrase) score += 12;
  else if (title.includes(phrase)) score += 8;
  if (keywords.includes(phrase)) score += 10;
  else if (keywords.some((k) => k.includes(phrase))) score += 5;
  for (const w of words) {
    if (title.includes(w)) score += 2;
    if (keywords.some((k) => k.split(/\s+/).includes(w))) score += 1;
  }
  return score;
}

/**
 * True for a hit on the hidden keyword list rather than on visible text. The
 * keywords help a page be found; they are not a useful excerpt to show.
 */
function isKeywordHit(r: Result): boolean {
  if (r.type !== 'text') return false;
  const page = source.getPage(
    r.url
      .split('#')[0]
      .replace(/^\/docs\/?/, '')
      .split('/')
      .filter(Boolean),
  );
  const keywords = page?.data.keywords?.join(' ');
  return !!keywords && r.content.replace(/<\/?mark>/g, '') === keywords;
}

/** Re-order results page by page, keeping each page's own hits together and in order. */
function rerank(results: Result[], query: string): Result[] {
  const words = terms(query);
  const groups = new Map<string, { rank: number; items: Result[] }>();
  results.forEach((r, i) => {
    const pageUrl = r.url.split('#')[0];
    const g = groups.get(pageUrl);
    if (g) g.items.push(r);
    else groups.set(pageUrl, { rank: i, items: [r] });
  });
  return [...groups.entries()]
    .map(([url, g]) => ({ ...g, score: pageBoost(url, query, words) - g.rank * 0.25 }))
    .sort((a, b) => b.score - a.score)
    .flatMap((g) => {
      const visible = g.items.filter((r) => !isKeywordHit(r));
      // A page found only through its keywords still needs one entry to link to.
      return visible.length > 0 ? visible : g.items.slice(0, 1);
    });
}

export async function GET(request: Request): Promise<Response> {
  // Search runs as you type, so the limit is generous; it only stops scripts.
  const limited = await rateLimit(request, { limit: 120, windowMs: 60_000 });
  if (limited) return limited;
  const url = new URL(request.url);
  const query = url.searchParams.get('query') ?? '';
  if (!query.trim()) return Response.json([]);
  const tag = url.searchParams.get('tag') ?? undefined;
  const results = await server.search(query, { tag: tag ? tag.split(',') : undefined, limit: 60 });
  return Response.json(rerank(results, query));
}
