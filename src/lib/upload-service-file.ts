/**
 * Browser-side upload of a service attachment, with progress.
 *
 * Video goes straight to object storage when the server allows it (see
 * api/protected/upload/direct), because the serverless function in front of
 * the ordinary route refuses request bodies larger than a few megabytes.
 * Everything else, and video when direct upload is off, uses the ordinary
 * multipart route.
 *
 * Errors are thrown with a message fit for a toast: the server's own reason
 * when it gave one, and a size hint when the request was refused for size
 * before it reached the application (that response is not JSON).
 */

export type UploadedServiceFile = {
  url: string
  fileName: string
  fileType: string
  fileSize: number
}

const VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov']

function isVideo(file: File): boolean {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return VIDEO_EXTENSIONS.includes(ext) || file.type.startsWith('video/')
}

function errorFrom(status: number, responseText: string, fallback: string): Error {
  try {
    const body = JSON.parse(responseText)
    if (body && typeof body.error === 'string') return new Error(body.error)
  } catch {
    /* not JSON: refused before it reached the route */
  }
  if (status === 413) return new Error('This file is too large to upload')
  return new Error(fallback)
}

function send(
  method: 'POST' | 'PUT',
  url: string,
  body: XMLHttpRequestBodyInit,
  onProgress?: (percent: number) => void,
  headers: Record<string, string> = {}
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    })
    xhr.addEventListener('load', () => resolve({ status: xhr.status, text: xhr.responseText }))
    xhr.addEventListener('error', () => reject(new Error('Network error while uploading')))
    xhr.open(method, url)
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v)
    xhr.send(body)
  })
}

async function postJson(body: unknown): Promise<{ status: number; data: Record<string, unknown> }> {
  const res = await fetch('/api/protected/upload/direct', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, data }
}

async function uploadDirect(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedServiceFile | null> {
  const start = await postJson({ action: 'start', fileName: file.name, size: file.size })
  if (start.status !== 200) {
    throw new Error(typeof start.data.error === 'string' ? start.data.error : 'Upload failed')
  }
  if (!start.data.direct) return null

  const put = await send('PUT', start.data.uploadUrl as string, file, onProgress, {
    'Content-Type': start.data.contentType as string,
  })
  if (put.status < 200 || put.status >= 300) throw new Error('Upload to storage failed')

  const finish = await postJson({
    action: 'finish',
    filename: start.data.filename,
    fileName: file.name,
  })
  if (finish.status !== 200) {
    throw new Error(typeof finish.data.error === 'string' ? finish.data.error : 'Upload failed')
  }
  return finish.data as unknown as UploadedServiceFile
}

export async function uploadServiceFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedServiceFile> {
  if (isVideo(file)) {
    const direct = await uploadDirect(file, onProgress)
    if (direct) return direct
  }

  const formData = new FormData()
  formData.append('file', file)
  const res = await send('POST', '/api/protected/upload/service-files', formData, onProgress)
  if (res.status < 200 || res.status >= 300) {
    throw errorFrom(res.status, res.text, `Failed to upload ${file.name}`)
  }
  return JSON.parse(res.text) as UploadedServiceFile
}
