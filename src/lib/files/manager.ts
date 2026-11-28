import { deleteStoredFile } from '@/lib/storage'

export async function releaseFiles(
  urls: string[],
  _options?: { organizationId?: string; reason?: string }
): Promise<{ removed: string[] }> {
  const removed: string[] = []
  if (!Array.isArray(urls)) return { removed }
  for (const url of urls) {
    try {
      if (typeof url === 'string') {
        await deleteStoredFile(url)
        removed.push(url)
      }
    } catch {
      // ignore
    }
  }
  return { removed }
}
