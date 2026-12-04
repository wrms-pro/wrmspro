import { z } from 'zod'

export const BLOG_AI_KEYS = {
  PROVIDER: 'blog.ai.provider',
  BASE_URL: 'blog.ai.baseUrl',
  API_KEY: 'blog.ai.apiKey',
  MODEL: 'blog.ai.model',
  AUTO_PUBLISH: 'blog.ai.autoPublish',
  KEYWORDS: 'blog.ai.keywords',
  EXECUTION_HISTORY: 'blog.ai.executionHistory',
} as const

export const ALL_BLOG_AI_KEYS = [
  BLOG_AI_KEYS.PROVIDER,
  BLOG_AI_KEYS.BASE_URL,
  BLOG_AI_KEYS.API_KEY,
  BLOG_AI_KEYS.MODEL,
  BLOG_AI_KEYS.AUTO_PUBLISH,
  BLOG_AI_KEYS.KEYWORDS,
] as const

export const BLOG_AI_PROVIDERS = [
  { id: 'openai', label: 'OpenAI (Official)', defaultBaseUrl: 'https://api.openai.com/v1' },
  {
    id: 'openai-compatible',
    label: 'OpenAI-Compatible Endpoint (OpenRouter, Azure, Groq, etc.)',
    defaultBaseUrl: 'https://api.openai.com/v1',
  },
] as const

export type BlogAiProvider = (typeof BLOG_AI_PROVIDERS)[number]['id']

export const DEFAULT_BLOG_AI_BASE_URL = 'https://api.openai.com/v1'
export const DEFAULT_BLOG_AI_MODEL = 'gpt-4o-mini'
export const BLOG_CRON_TIMEZONE = 'Australia/Sydney'

export const blogAutomationSettingsSchema = z.object({
  provider: z.enum(['openai', 'openai-compatible']).default('openai'),
  baseUrl: z
    .string()
    .trim()
    .url('Please enter a valid HTTPS API base URL')
    .refine((u) => /^https?:\/\//i.test(u), 'API base URL must start with http:// or https://'),
  apiKey: z.string().trim().max(500).optional(),
  clearApiKey: z.boolean().optional(),
  model: z.string().trim().min(1, 'Model name is required').max(120),
  autoPublish: z.boolean(),
  keywords: z.string().trim().max(500).optional(),
})

export type BlogAutomationSettingsInput = z.infer<typeof blogAutomationSettingsSchema>
