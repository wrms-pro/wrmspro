/**
 * Object storage boundary.
 *
 * Every upload currently goes to local disk under
 * `data/uploads/<orgId>/<category>/<filename>` via direct `fs/promises` calls,
 * spread across seven upload routes and five serving routes. That is what
 * pins the application to a single machine: two app instances behind a load
 * balancer do not share a filesystem, so an image uploaded to one is a 404 on
 * the other, and a replaced container loses the lot unless a volume happens to
 * be mounted.
 *
 * The interface exists so that moving to S3 is a driver swap and a config
 * change rather than an edit to twelve routes. It is deliberately small --
 * exactly the operations the application already performs, and nothing
 * speculative.
 */

/**
 * Where an object lives.
 *
 * `organizationId` is a required field rather than part of a free-form path
 * string, so a key cannot be constructed without naming its tenant. Tenant
 * isolation in storage is then a property of the type rather than of whoever
 * remembered to interpolate the right variable.
 */
export type StorageKey = {
  organizationId: string
  /** Bucket-within-tenant: vehicles, logos, services, quotes, inventory... */
  category: string
  /** Generated, never taken from the uploaded filename. See lib/uploads.ts. */
  filename: string
}

export type StoredObject = {
  bytes: Uint8Array
  size: number
}

/** A half-open byte range, as an HTTP `Range` header means it: both inclusive. */
export type ByteRange = {
  start: number
  /** Inclusive, matching `Range: bytes=start-end`. */
  end: number
}

/**
 * An object as a stream, plus what the response needs to describe it.
 *
 * `totalSize` is the whole object even when `body` is one slice of it, because
 * `Content-Range: bytes start-end/total` needs both and a caller that had to
 * `stat` separately would be reading the file's length twice.
 */
export type StoredStream = {
  body: ReadableStream<Uint8Array>
  /** First byte of `body` within the object. 0 unless a range was asked for. */
  start: number
  /** Last byte, inclusive. */
  end: number
  totalSize: number
}

export type ObjectMetadata = {
  size: number
  modifiedAt: Date
}

export interface StorageDriver {
  /** Human-readable, for logs and health checks. */
  readonly name: string

  put(key: StorageKey, bytes: Uint8Array, contentType?: string): Promise<void>

  /** Null rather than throwing when absent: missing is an expected outcome. */
  get(key: StorageKey): Promise<StoredObject | null>

  /**
   * The object as a stream, optionally one byte range of it.
   *
   * `get` reads the whole object into memory, which is fine for a 40KB logo
   * and is not fine for the serving route: uploads are allowed up to 500MB,
   * and a handful of concurrent downloads of a service video would put every
   * byte of each on the heap at once, on an instance also serving requests for
   * other tenants.
   *
   * The range parameter is not speculative either. Videos are served through
   * the same route, and a browser cannot seek in a `<video>` without a 206
   * response -- so without this the only way to reach the middle of a
   * ten-minute walkaround is to download all of it.
   *
   * Returns null when the object is absent, like `get`. A range whose `start`
   * is past the end of the object is the caller's error to detect; drivers
   * report the object's real length in `totalSize` so it can.
   */
  getStream(key: StorageKey, range?: ByteRange): Promise<StoredStream | null>

  stat(key: StorageKey): Promise<ObjectMetadata | null>

  /** Idempotent: deleting something already gone is a success, not an error. */
  delete(key: StorageKey): Promise<void>

  /**
   * A time-limited direct URL, when the driver can issue one.
   *
   * Returns null for local disk, which has no way to serve a file except
   * through the application. Callers must handle null by falling back to the
   * authenticated route -- which is what every caller does today, so the
   * fallback path is the well-tested one.
   */
  signedUrl(
    key: StorageKey,
    expiresInSeconds: number,
    response?: SignedUrlResponseHeaders
  ): Promise<string | null>

  /**
   * A time-limited URL the browser can PUT the object to directly.
   *
   * Optional: only object stores have one. It exists for video, which is too
   * large to pass through the serverless function (its request body limit is
   * a few megabytes). Callers fall back to the ordinary upload route when a
   * driver does not implement it.
   */
  signedUploadUrl?(key: StorageKey, contentType: string, expiresInSeconds: number): Promise<string>
}

/**
 * Headers a signed URL makes the storage service send with the object, so a
 * file fetched directly from the bucket is labelled exactly as the
 * application's own serving route labels it (type, and inline vs attachment).
 */
export type SignedUrlResponseHeaders = {
  contentType?: string
  contentDisposition?: string
  cacheControl?: string
}

/** Thrown for storage faults that are not "not found". */
export class StorageError extends Error {
  readonly key: StorageKey | undefined

  constructor(message: string, options?: { key?: StorageKey; cause?: unknown }) {
    super(message)
    this.name = 'StorageError'
    this.key = options?.key
    if (options?.cause !== undefined) this.cause = options.cause
  }
}
