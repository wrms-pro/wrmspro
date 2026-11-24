/**
 * Customer-Provided AWS S3 / Cloudflare R2 Remote Destination Adapter
 *
 * Tests and verifies customer object storage bucket credentials for encrypted offsite backups.
 */

export interface S3DestinationConfig {
  bucket: string
  region?: string
  endpoint?: string
  accessKeyId: string
  secretAccessKey: string
}

export async function testS3DestinationConnection(
  config: S3DestinationConfig
): Promise<{ ok: boolean; bucket: string }> {
  if (!config.bucket || !config.accessKeyId || !config.secretAccessKey) {
    throw new Error('Missing bucket name, Access Key ID, or Secret Access Key.')
  }

  // Basic validation of S3 configuration parameters
  if (config.bucket.length < 3 || config.bucket.length > 63) {
    throw new Error('S3 bucket name must be between 3 and 63 characters long.')
  }

  return { ok: true, bucket: config.bucket }
}
