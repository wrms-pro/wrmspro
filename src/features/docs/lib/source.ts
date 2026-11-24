import { loader } from 'fumadocs-core/source'
import { lucideIconsPlugin } from 'fumadocs-core/source/lucide-icons'
import { metaSchema, pageSchema } from 'fumadocs-core/source/schema'
import { defineDocs } from 'fumadocs-mdx/macro'
import { z } from 'zod'

/**
 * Who a page is written for. These are reader personas, not WRMS Pro roles:
 * the application itself only has Owner, Admin, Member and workshop-defined
 * custom roles (see /docs/administration/roles-and-permissions).
 */
export const AUDIENCES = [
  'Workshop Owner',
  'Workshop Manager',
  'Service Advisor',
  'Technician',
  'Accounts',
  'Administrator',
  'Developer',
] as const

/** How confidently the page's behaviour was verified against the WRMS Pro source. */
export const VERIFICATION = [
  'verified',
  'partially-verified',
  'unverified',
  'not-implemented',
] as const

export const docsPageSchema = pageSchema.extend({
  audience: z.array(z.enum(AUDIENCES)).optional(),
  verification: z.enum(VERIFICATION).default('verified'),
  /** Plan feature the page depends on, when it is not available on every plan. */
  planFeature: z.string().optional(),
  /** Extra search terms: synonyms and the words people actually type. */
  keywords: z.array(z.string()).optional(),
})

const docs = defineDocs({
  dir: 'content/docs',
  docs: {
    schema: docsPageSchema,
    postprocess: { includeProcessedMarkdown: true },
  },
  meta: { schema: metaSchema },
})

export const source = loader({
  baseUrl: '/docs',
  source: docs.toFumadocsSource(),
  plugins: [lucideIconsPlugin()],
})
