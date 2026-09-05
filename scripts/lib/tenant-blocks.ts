/**
 * Finding `withTenant(...)` blocks in TypeScript source, by bracket matching.
 *
 * Shared by the two gates that need to ask "is this line inside a tenant
 * transaction?" — `check-network-in-tx.ts` and `check-tenant-escape.ts`. It
 * lives here rather than being written twice because the first version of this
 * logic was written twice, the two copies disagreed, and the disagreement is
 * how four real violations sat in the tree with the test suite green.
 *
 * This is deliberately not a parser. It matches brackets over a mask of what
 * is actually code, which is enough to answer the one question asked of it and
 * small enough to be obviously right.
 */

/**
 * Which characters are real code, as opposed to string, template or comment
 * content.
 *
 * Needed because bracket matching without it is wrong in the direction that
 * looks fine: an unbalanced brace inside a template literal shifts every
 * subsequent count in the file. That has already cost this project a destroyed
 * file and a gate that reported a call nine lines outside the block it named.
 *
 * Template interpolations count as string content rather than code. A
 * `withTenant(` inside a `${}` would therefore be missed; a stray bracket
 * inside a template — which is the thing that actually occurs — will not throw
 * the count off.
 */
export function codeMask(src: string): boolean[] {
  const mask = new Array<boolean>(src.length).fill(true)
  let i = 0
  while (i < src.length) {
    const ch = src[i]
    const next = src[i + 1]

    if (ch === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') mask[i++] = false
      continue
    }
    if (ch === '/' && next === '*') {
      mask[i++] = false
      mask[i++] = false
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) mask[i++] = false
      mask[i++] = false
      mask[i++] = false
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch
      mask[i++] = false
      while (i < src.length) {
        if (src[i] === '\\') {
          mask[i++] = false
          mask[i++] = false
          continue
        }
        if (src[i] === quote) {
          mask[i++] = false
          break
        }
        mask[i++] = false
      }
      continue
    }
    i++
  }
  return mask
}

/**
 * Character ranges spanned by each `withTenant(...)` call, as [start, end].
 *
 * Nested calls produce overlapping ranges, which is correct: an inner
 * `withTenant` joins the outer transaction rather than opening a second one,
 * so a line inside either is inside a transaction.
 *
 * Returns what it found so far and reports on an unbalanced call rather than
 * guessing at a range.
 */
export function withTenantRanges(
  src: string,
  mask: boolean[],
  onUnbalanced?: () => void
): [number, number][] {
  const ranges: [number, number][] = []
  const call = /\bwithTenant\s*\(/g
  let m: RegExpExecArray | null
  while ((m = call.exec(src)) !== null) {
    if (!mask[m.index]) continue
    let depth = 0
    let i = m.index + m[0].length - 1 // the opening paren
    for (; i < src.length; i++) {
      if (!mask[i]) continue
      if (src[i] === '(') depth++
      else if (src[i] === ')') {
        depth--
        if (depth === 0) break
      }
    }
    if (depth !== 0) {
      onUnbalanced?.()
      return ranges
    }
    ranges.push([m.index, i])
  }
  return ranges
}

/** Every `.ts`/`.tsx` file under `dir`, excluding tests and build output. */
export function sourceFiles(
  dir: string,
  fs: { readdirSync: (p: string) => string[]; statSync: (p: string) => { isDirectory(): boolean } },
  join: (...parts: string[]) => string
): string[] {
  const results: string[] = []
  for (const entry of fs.readdirSync(dir)) {
    const full = join(dir, entry)
    if (fs.statSync(full).isDirectory()) {
      // __tests__ is excluded: a test may construct exactly the shape a gate
      // bans in order to prove the gate sees it.
      if (entry === 'node_modules' || entry === '.next' || entry === '__tests__') continue
      results.push(...sourceFiles(full, fs, join))
    } else if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
      results.push(full)
    }
  }
  return results
}

/** 1-indexed line number of a character offset. */
export function lineOf(src: string, offset: number): number {
  let line = 1
  for (let i = 0; i < offset; i++) if (src[i] === '\n') line++
  return line
}
