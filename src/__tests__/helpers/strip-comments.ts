/**
 * Remove comments before searching source, for gates that read files.
 *
 * A gate that greps raw source is searching its own explanation as well as the
 * code. Which way that fails depends on what the gate asserts:
 *
 *   * "this must be ABSENT" -- a comment mentioning the thing fails the build
 *     for no reason. Noisy, but someone looks.
 *   * "this must be PRESENT" -- a comment mentioning the thing passes the
 *     build. Silent, and the gate is now decorative.
 *
 * The second already happened here: `unpermissioned-actions` checked that an
 * action names a permission or a role, and the comment written *above*
 * `deleteContent`'s new guard -- explaining that it previously had no
 * `requiredPermissions` -- satisfied it. Deleting the guard left the gate green.
 *
 * No comment in the tree matches any gate's pattern today; this is here so that
 * stays true when someone writes one.
 */

/** Strip `/* … *\/` and `//` comments. */
export function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*/g, ' ')
}

/** Strip `--` comments, for SQL. */
export function withoutSqlComments(source: string): string {
  return source
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
}
