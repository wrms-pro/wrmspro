/**
 * The request-correlation header name, and nothing else.
 *
 * Its own module because the middleware needs it, and the middleware runs on
 * the Edge runtime. Importing it from request-context.ts would drag
 * `next/headers` into the Edge bundle, where it does not exist.
 */
export const REQUEST_ID_HEADER = 'x-request-id'
