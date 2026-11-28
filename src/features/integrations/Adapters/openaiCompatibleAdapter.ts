/**
 * Custom OpenAI-Compatible LLM Adapter
 *
 * Connects WRMS Pro AI assistant to self-hosted or private LLMs (Ollama, vLLM, LM Studio, Azure OpenAI)
 * conforming to the standard `/v1/chat/completions` API schema.
 */

export interface OpenAICompatibleConfig {
  endpointUrl: string
  apiKey?: string
  modelName: string
}

export async function testOpenAICompatibleConnection(
  config: OpenAICompatibleConfig
): Promise<boolean> {
  const url = config.endpointUrl.replace(/\/+$/, '') + '/chat/completions'
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.modelName,
      messages: [{ role: 'user', content: 'Ping' }],
      max_tokens: 5,
    }),
  })

  if (!res.ok) {
    const err = await res.text().catch(() => '')
    throw new Error(`Endpoint returned status ${res.status}: ${err}`)
  }

  return true
}

export async function generateCustomCompletion(
  config: OpenAICompatibleConfig,
  messages: Array<{ role: string; content: string }>,
  temperature = 0.3
): Promise<string> {
  const url = config.endpointUrl.replace(/\/+$/, '') + '/chat/completions'
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.modelName,
      messages,
      temperature,
    }),
  })

  if (!res.ok) {
    throw new Error(`Custom LLM request failed (${res.status}): ${res.statusText}`)
  }

  const data = await res.json()
  return data.choices?.[0]?.message?.content || ''
}
