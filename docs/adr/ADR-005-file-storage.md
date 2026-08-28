# ADR-005: File storage strategy

- **Status:** Accepted (local driver implemented; S3 driver pending AWS)
- **Date:** 2026-08-28

## Context

Uploads went to local disk under `data/uploads/<orgId>/<category>/<filename>` through direct
`fs/promises` calls, spread across **seven upload routes and five serving routes**, each rebuilding
the same path by hand and each carrying its own copy of the extension-to-MIME map.

Three consequences:

- **It pins the application to one machine.** Two instances behind a load balancer do not share a
  filesystem, so an image uploaded to one is a 404 on the other. A replaced container loses
  everything unless a volume happens to be mounted.
- **The duplicated MIME maps drifted.** All five served `svg` as `image/svg+xml`, inline. Combined
  with an upload route taking its extension from the user's own filename, that was a stored-XSS
  chain reachable unauthenticated through `api/public/logo/[orgId]`.
- **Authorisation is tenant-level only.** Any authenticated member can fetch any file in their
  organisation given the URL. Filenames are UUIDs, so it is not enumerable, but there is no
  record-level check.

## Decision

**A `StorageDriver` interface, with local disk as the only implementation for now.**

- **The key is a type, not a path string.** `{ organizationId, category, filename }` — a key cannot
  be constructed without naming its tenant, so storage isolation becomes a property of the type
  rather than of whoever remembered the right variable.
- **The local driver preserves the existing layout exactly**, so no installation needs a data
  migration. This half is deliberately behaviour-preserving.
- **Deletes go through the driver too**, via `parseStorageUrl`. This matters more than it looks:
  `unlink(resolveUploadPath(url))` is a filesystem call that would silently stop deleting anything
  once storage moved, accumulating orphaned objects nobody notices until a bucket bill arrives.
- **`signedUrl` returns `null` for local disk.** Callers fall back to the authenticated route,
  which is the path every caller already uses.
- **`STORAGE_DRIVER=s3` throws** rather than falling back. A deployment that asked for S3 and
  quietly got local disk would look healthy right up until it lost files.

## Alternatives considered

**Keep direct `fs` calls and add S3 later.** Rejected — "later" means editing twelve routes under
time pressure, which is how the MIME maps drifted in the first place.

**Adopt S3 now.** Rejected: `@aws-sdk/client-s3` is not a dependency and there is no AWS account to
test against. Writing it blind produces code nobody has run, on the path holding customer documents.

**A shared volume (EFS/NFS) instead of object storage.** Would unblock multiple instances without
changing code. Rejected as the primary answer — it keeps per-file latency, offers no lifecycle
policies or signed URLs, and costs more than S3 at this size. Still a reasonable stopgap if
horizontal scaling is needed before the S3 driver exists.

## Consequences

**Good.** Moving to S3 becomes a driver plus a config change rather than an edit to twelve routes.
The MIME map exists once. Path traversal is checked in one place (`resolveWithinDir`) instead of
five.

**Costs.** One more indirection. `signedUrl` returning `null` means callers must handle the
fallback — acceptable, because that is the well-trodden path today.

**Not addressed here.** Record-level authorisation, malware scanning, and lifecycle policies. The
first is the most valuable follow-up: a mechanic with no `customers.read` permission can currently
fetch a customer document if they have its URL.

## What an S3 driver must provide

- Keys laid out as `<orgId>/<category>/<filename>`, matching local, so an existing `data/uploads`
  tree can be copied up unchanged.
- A genuine presigned GET from `signedUrl` — that is the point of moving, since it takes file
  serving off the application entirely.
- A bucket policy denying public access. Authorisation stays with the application, not the bucket.
