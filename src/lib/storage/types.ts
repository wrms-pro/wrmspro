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

export type ObjectMetadata = {
  size: number
  modifiedAt: Date
}

export interface StorageDriver {
  /** Human-readable, for logs and health checks. */
  readonly name: string

  put(key: StorageKey, bytes: Uint8Array): Promise<void>

  /** Null rather than throwing when absent: missing is an expected outcome. */
  get(key: StorageKey): Promise<StoredObject | null>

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
  signedUrl(key: StorageKey, expiresInSeconds: number): Promise<string | null>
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
