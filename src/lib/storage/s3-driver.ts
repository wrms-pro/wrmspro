import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  NotFound,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { isDemoContext } from '@/lib/api-demo-guard'
import { logger } from '@/lib/logger'
import {
  type ByteRange,
  type ObjectMetadata,
  StorageError,
  type StorageDriver,
  type SignedUrlResponseHeaders,
  type StorageKey,
  type StoredObject,
  type StoredStream,
} from './types'

/**
 * AWS S3 Storage Driver
 */
export class S3StorageDriver implements StorageDriver {
  readonly name = 's3'

  private readonly client: S3Client
  private readonly bucket: string

  constructor(bucket: string, region: string) {
    if (!bucket) throw new Error('S3_BUCKET_NAME is required for S3StorageDriver')
    this.bucket = bucket

    // AWS Amplify reserves the AWS_* prefix for environment variables.
    // If the user set AMPLIFY_AWS_ACCESS_KEY_ID, we explicitly pass it.
    const accessKeyId = process.env.AMPLIFY_AWS_ACCESS_KEY_ID || process.env.AWS_ACCESS_KEY_ID
    const secretAccessKey =
      process.env.AMPLIFY_AWS_SECRET_ACCESS_KEY || process.env.AWS_SECRET_ACCESS_KEY

    // S3_ENDPOINT points the driver at an S3-compatible service (MinIO in
    // local testing, or R2 and the like); path-style addressing is what those
    // expect. Unset, this is plain AWS S3 as before.
    const endpoint = process.env.S3_ENDPOINT || undefined

    this.client = new S3Client({
      region: region || 'us-east-1',
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
      ...(accessKeyId && secretAccessKey
        ? {
            credentials: {
              accessKeyId,
              secretAccessKey,
            },
          }
        : {}),
    })
  }

  private resolve(key: StorageKey): string {
    return `${key.organizationId}/${key.category}/${key.filename}`
  }

  async put(key: StorageKey, bytes: Uint8Array, contentType?: string): Promise<void> {
    if (await isDemoContext(key.organizationId)) {
      logger.info('Demo guard: skipped S3 putObject', { organizationId: key.organizationId })
      return
    }
    const target = this.resolve(key)
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: target,
          Body: bytes,
          ...(contentType ? { ContentType: contentType } : {}),
        })
      )
    } catch (error) {
      throw new StorageError('Could not write object to S3', { key, cause: error })
    }
  }

  async get(key: StorageKey): Promise<StoredObject | null> {
    const target = this.resolve(key)
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: target,
        })
      )

      if (!response.Body) return null

      const bytes = await response.Body.transformToByteArray()
      return { bytes, size: bytes.byteLength }
    } catch (error) {
      if (error instanceof NotFound || (error as any).name === 'NoSuchKey') return null
      throw new StorageError('Could not read stored object from S3', { key, cause: error })
    }
  }

  async getStream(key: StorageKey, range?: ByteRange): Promise<StoredStream | null> {
    const target = this.resolve(key)
    const rangeHeader = range ? `bytes=${range.start}-${range.end}` : undefined

    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: target,
          Range: rangeHeader,
        })
      )

      if (!response.Body) return null

      const totalSize = response.ContentRange
        ? parseInt(response.ContentRange.split('/')[1])
        : (response.ContentLength ?? 0)

      // response.Body in Node.js is a Readable stream which has toWeb() if imported from stream/web
      // but transformToWebStream is directly available on the SDK object in recent versions
      const webStream = response.Body.transformToWebStream() as ReadableStream<Uint8Array>

      return {
        body: webStream,
        start: range?.start ?? 0,
        end: range?.end ?? (totalSize > 0 ? totalSize - 1 : 0),
        totalSize,
      }
    } catch (error) {
      if (error instanceof NotFound || (error as any).name === 'NoSuchKey') return null
      throw new StorageError('Could not stream object from S3', { key, cause: error })
    }
  }

  async stat(key: StorageKey): Promise<ObjectMetadata | null> {
    const target = this.resolve(key)
    try {
      const response = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: target,
        })
      )
      return {
        size: response.ContentLength ?? 0,
        modifiedAt: response.LastModified ?? new Date(),
      }
    } catch (error) {
      if (error instanceof NotFound || (error as any).name === 'NoSuchKey') return null
      throw new StorageError('Could not stat object from S3', { key, cause: error })
    }
  }

  async delete(key: StorageKey): Promise<void> {
    if (await isDemoContext(key.organizationId)) {
      logger.info('Demo guard: skipped S3 deleteObject', { organizationId: key.organizationId })
      return
    }
    const target = this.resolve(key)
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: target,
        })
      )
    } catch (error) {
      if (error instanceof NotFound || (error as any).name === 'NoSuchKey') return
      throw new StorageError('Could not delete object from S3', { key, cause: error })
    }
  }

  async signedUploadUrl(
    key: StorageKey,
    contentType: string,
    expiresInSeconds: number
  ): Promise<string> {
    if (await isDemoContext(key.organizationId)) {
      logger.info('Demo guard: skipped S3 signedUploadUrl', {
        organizationId: key.organizationId,
      })
      return `/api/protected/files/${key.organizationId}/${key.category}/${key.filename}`
    }
    try {
      // ContentType is signed in, so the browser must send exactly this type.
      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.resolve(key),
        ContentType: contentType,
      })
      return await getSignedUrl(this.client, command, { expiresIn: expiresInSeconds })
    } catch (error) {
      throw new StorageError('Could not generate signed upload URL for S3', { key, cause: error })
    }
  }

  async signedUrl(
    key: StorageKey,
    expiresInSeconds: number,
    response?: SignedUrlResponseHeaders
  ): Promise<string | null> {
    const target = this.resolve(key)
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: target,
        // Signed into the URL, so S3 serves the object with the same type and
        // inline/attachment decision the application route would have used.
        ...(response?.contentType ? { ResponseContentType: response.contentType } : {}),
        ...(response?.contentDisposition
          ? { ResponseContentDisposition: response.contentDisposition }
          : {}),
        ...(response?.cacheControl ? { ResponseCacheControl: response.cacheControl } : {}),
      })
      // The signing time is aligned to half the lifetime, so the same object
      // gets the same URL for that half -- a browser can then cache the file
      // instead of seeing a new URL (and downloading again) on every request.
      // Every URL still stays valid for at least half its lifetime after it
      // is handed out, and never longer than the full lifetime.
      const windowMs = (expiresInSeconds * 1000) / 2
      const signingDate = new Date(Math.floor(Date.now() / windowMs) * windowMs)
      const url = await getSignedUrl(this.client, command, {
        expiresIn: expiresInSeconds,
        signingDate,
      })
      return url
    } catch (error) {
      throw new StorageError('Could not generate signed URL for S3', { key, cause: error })
    }
  }
}
