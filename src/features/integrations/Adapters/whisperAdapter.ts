/**
 * Speech-to-Text Audio Dictation Adapter (Whisper)
 *
 * Transcribes audio recordings (voice notes, inspection findings, road test reports)
 * using OpenAI Whisper or an OpenAI-compatible self-hosted Whisper endpoint.
 */

import { isDemoContext } from '@/lib/api-demo-guard'

export interface WhisperConfig {
  apiKey: string
  endpointUrl?: string // Default 'https://api.openai.com/v1/audio/transcriptions'
  model?: string // Default 'whisper-1'
}

export async function transcribeAudio(
  config: WhisperConfig,
  audioBuffer: Buffer,
  fileName = 'recording.webm',
  mimeType = 'audio/webm'
): Promise<string> {
  if (await isDemoContext()) {
    return 'Demo mode: audio transcription simulated.'
  }

  const endpoint = config.endpointUrl || 'https://api.openai.com/v1/audio/transcriptions'
  const model = config.model || 'whisper-1'

  const formData = new FormData()
  const blob = new Blob([audioBuffer as unknown as BlobPart], { type: mimeType })
  formData.append('file', blob, fileName)
  formData.append('model', model)
  formData.append('language', 'en') // Default Australian English
  formData.append('response_format', 'text')

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: formData,
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Whisper transcription failed (${res.status}): ${errText || res.statusText}`)
  }

  const result = await res.text()
  return result.trim()
}
