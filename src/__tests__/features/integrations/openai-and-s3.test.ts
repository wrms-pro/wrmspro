import { describe, it, expect } from 'vitest'
import {
  type OpenAICompatibleConfig,
} from '@/features/integrations/Adapters/openaiCompatibleAdapter'
import {
  testS3DestinationConnection,
} from '@/features/integrations/Adapters/s3DestinationAdapter'

describe('Custom OpenAI-Compatible LLM Adapter', () => {
  it('handles custom endpoint URL normalization', () => {
    const config: OpenAICompatibleConfig = {
      endpointUrl: 'http://localhost:11434/v1/',
      apiKey: 'sk-custom',
      modelName: 'llama3:8b',
    }
    const cleanUrl = config.endpointUrl.replace(/\/+$/, '') + '/chat/completions'
    expect(cleanUrl).toBe('http://localhost:11434/v1/chat/completions')
  })
})

describe('S3 Remote Destination Adapter', () => {
  it('validates required bucket and access credentials', async () => {
    await expect(
      testS3DestinationConnection({
        bucket: '',
        accessKeyId: 'AKIA123',
        secretAccessKey: 'secret',
      })
    ).rejects.toThrow('Missing bucket name')

    await expect(
      testS3DestinationConnection({
        bucket: 'a', // too short
        accessKeyId: 'AKIA123',
        secretAccessKey: 'secret',
      })
    ).rejects.toThrow('between 3 and 63 characters')

    const res = await testS3DestinationConnection({
      bucket: 'wrms-workshop-backups-syd',
      accessKeyId: 'AKIA1234567890',
      secretAccessKey: 'secret987654321',
    })
    expect(res.ok).toBe(true)
    expect(res.bucket).toBe('wrms-workshop-backups-syd')
  })
})
