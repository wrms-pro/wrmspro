/**
 * Build-time environment, baked in by `scripts/generate-env.js`.
 *
 * On Amplify that script writes DATABASE_URL and BETTER_AUTH_SECRET into this
 * file as a plain object literal, so the values are compiled into the bundle
 * rather than read from the environment at runtime. Two consequences worth
 * knowing:
 *
 *   - Changing an environment variable in the Amplify console does nothing
 *     until the next build. A credential rotation is not live until a deploy
 *     completes.
 *   - Anything that reaches this module carries those secrets with it.
 *
 * `server-only` is the guard for the second. Today every importer --
 * lib/db, lib/auth, lib/seo -- is server-side, but nothing enforced that, and
 * a single `'use client'` on a file that transitively imports this would have
 * put the database password in JavaScript served to every visitor. With this
 * import that mistake is a build error instead.
 */
import 'server-only'

export const generatedEnv: Record<string, string> = {};
