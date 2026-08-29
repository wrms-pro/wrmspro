/**
 * Comment stripping for gates, re-exported from the CI scripts.
 *
 * One implementation, in `scripts/strip-comments.ts`, because the CI gates and
 * the test-side gates need identical behaviour and this has already been wrong
 * twice: once treating `'image/*'` as a block-comment opener and deleting 37%
 * of a file, once moving line numbers so `file:line` pointed elsewhere.
 *
 * `scripts/` is inside the TypeScript project (`include: ['**\/*.ts']`), so
 * both sides can import the same file rather than keeping two copies in step.
 */
export { withoutComments, withoutSqlComments } from '../../../scripts/strip-comments'
