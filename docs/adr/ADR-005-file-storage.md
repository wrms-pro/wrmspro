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
- **Reads and deletes go through the driver too**, via `readStoredFile` and `deleteStoredFile`.
  This matters more than it looks: `unlink(resolveUploadPath(url))` is a filesystem call that
  would keep reporting success under S3 while deleting nothing, accumulating orphaned objects
  nobody notices until a bucket bill arrives, and one of those call sites is the
  organisation-erasure path.

  **This bullet originally claimed more than the code did.** When it was written only the two
  upload routes deleted through the driver; fourteen other delete sites and fourteen read sites
  still called `fs` directly, so an S3 driver would have left every invoice PDF without its
  attachments and every inspection certificate without its photos. All of them now go through
  `readStoredFile` / `deleteStoredFile`, which keep the same split the upload routes made: the
  driver for a URL that carries an organisation, the filesystem for legacy
  `/uploads/<category>/<file>` paths that predate per-tenant directories and cannot be expressed
  as a key.

- **Two bypasses remain, deliberately.** `api/protected/backup/export` enumerates the upload
  directories to build its archive, and `StorageDriver` has no list operation — inventing one to
  serve a single caller is speculative, and whoever writes the S3 driver has to decide what a
  backup means there anyway. `api/public/whatsapp-media/[token]` resolves the claimed path and
  checks it lands inside the claiming organisation's own directory before reading a byte; going
  through the driver would be *stronger*, since a parsed key carries its organisation
  structurally, but it is a public signed-link endpoint with no test coverage and rewriting a
  traversal guard blind is not a refactor.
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

**Good.** Moving to S3 becomes a driver plus a config change rather than an edit to twelve routes
-- which is now true of reads and deletes as well as writes, and was not when this was first
written. The MIME map exists once. Path traversal is checked in one place (`resolveWithinDir`)
instead of five. The two bypasses above are the whole remaining surface, and both are recorded in
the deployment runbook rather than left to be discovered by the driver swap.

**Costs.** One more indirection. `signedUrl` returning `null` means callers must handle the
fallback — acceptable, because that is the well-trodden path today.

**Not addressed here.** Record-level authorisation, malware scanning, and lifecycle policies. The
first is the most valuable follow-up: a mechanic with no `customers.read` permission can currently
fetch a customer document if they have its URL.

## Uploads are still buffered in memory — open

Every upload route holds the whole file in memory. Measured on this machine with
a 50MB upload:

| Step | External memory |
|---|---|
| `request.formData()` | ~100 MB |
| `file.arrayBuffer()` | ~100 MB more |
| Peak RSS | ~400 MB |

Two copies of a 50MB file, and the routes' limits range up to **500MB**
(`service-files`), with `proxyClientMaxBodySize: '2gb'` in front. A handful of
concurrent large uploads is enough to exhaust a container.

**What was fixed:** the size limit used to be checked inside `validateUpload`,
which needs the bytes — so an oversized file was fully read before anything
refused it. `checkUploadSize` now runs before `arrayBuffer()` in all seven
routes, and a source-level test enforces that ordering so a new route copied
from an old one cannot lose it. That removes the second copy for a file that
was going to be rejected: about a gigabyte per refused request at the 500MB
limit.

**What was not fixed:** `request.formData()` has already buffered the body by
the time route code holds a `File`, so the first copy is spent before any
application code runs, and a *legitimate* large upload still costs both copies.
Bounding that needs streaming multipart parsing straight to the storage driver,
which the App Router does not offer directly. That is an architectural change,
not a guard, and it is not attempted here.

Two things should happen before this is considered handled, and both are
product decisions rather than code:

1. **Is 500MB a real requirement?** It is the largest limit in the codebase by a
   factor of thirty. If workshops are uploading dashcam footage, streaming is
   mandatory. If the real ceiling is a few photos, lowering the limit closes
   most of the exposure for free.
2. **`proxyClientMaxBodySize: '2gb'`** lets the proxy accept four times what any
   route will store, so the body is transferred and buffered before being
   refused. It should be no larger than the largest route limit.

## What an S3 driver must provide

- Keys laid out as `<orgId>/<category>/<filename>`, matching local, so an existing `data/uploads`
  tree can be copied up unchanged.
- A genuine presigned GET from `signedUrl` — that is the point of moving, since it takes file
  serving off the application entirely.
- A bucket policy denying public access. Authorisation stays with the application, not the bucket.
