export function assertOwnUploads(value: unknown, organizationId: string): void {
  if (!Array.isArray(value)) return
  for (const url of value) {
    if (typeof url !== 'string') continue
    if (url.startsWith('/uploads/') && !url.startsWith(`/uploads/${organizationId}/`)) {
      throw new Error('Unauthorized upload url')
    }
  }
}
