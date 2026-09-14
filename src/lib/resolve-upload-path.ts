import path from "path";
import { resolveWithinDir } from "./safe-path";

/**
 * Resolves a file URL stored in the database to an absolute file path on disk.
 *
 * Handles three URL formats:
 *  - New: /api/protected/files/[orgId]/[category]/[filename] → data/uploads/[orgId]/[category]/[filename]
 *  - Old: /api/files/[orgId]/[category]/[filename] → data/uploads/[orgId]/[category]/[filename]
 *  - Legacy: /uploads/[category]/[filename] → public/uploads/[category]/[filename]
 *
 * Every result is confined to its upload root. The legacy branch used to be
 * `path.join(cwd, "public", fileUrl)` on a value a client had supplied, so a
 * stored attachment URL of `/../.env` resolved to the application's own
 * files -- and the callers unlink what this returns.
 *
 * @throws when the URL is not one of the three shapes, or climbs out of its root.
 */
export function resolveUploadPath(fileUrl: string): string {
  let root: string;
  let relative: string;

  if (fileUrl.startsWith("/api/protected/files/")) {
    root = path.join(process.cwd(), "data", "uploads");
    relative = fileUrl.slice("/api/protected/files/".length);
  } else if (fileUrl.startsWith("/api/files/")) {
    root = path.join(process.cwd(), "data", "uploads");
    relative = fileUrl.slice("/api/files/".length);
  } else if (fileUrl.startsWith("/uploads/")) {
    root = path.join(process.cwd(), "public", "uploads");
    relative = fileUrl.slice("/uploads/".length);
  } else {
    throw new Error(`Not a stored file URL: ${fileUrl}`);
  }

  // Only the path: a query string or fragment is not part of a file name.
  relative = relative.split(/[?#]/, 1)[0];
  // An empty remainder would resolve to the directory itself, which is never
  // a file to read or unlink. (Checked on the string rather than by comparing
  // resolved paths: a `path.resolve` on a runtime value here makes Turbopack
  // trace the entire project into the server bundle.)
  if (!relative || relative === "." || relative.endsWith("/")) {
    throw new Error(`Stored file URL names no file: ${fileUrl}`);
  }
  const resolved = resolveWithinDir(root, relative);
  if (!resolved) {
    throw new Error(`Stored file URL escapes its upload directory: ${fileUrl}`);
  }
  return resolved;
}
