/**
 * A column cleared by `onDelete: SetNull` must be nullable.
 *
 * Postgres accepts the DDL and then fails at delete time, which is the worst
 * arrangement of the two: the schema looks right, and the first sign of trouble
 * is a user unable to delete something months later.
 *
 *     CREATE TABLE logs (
 *       "organizationId" text NOT NULL REFERENCES orgs(id) ON DELETE SET NULL
 *     );
 *     DELETE FROM orgs WHERE id = 'org-1';
 *     ERROR: null value in column "organizationId" violates not-null constraint
 *     CONTEXT: UPDATE ONLY "logs" SET "organizationId" = NULL WHERE ...
 *
 * This exists because `prisma/manual/backfill-organization-id.sql` proposed
 * `ALTER TABLE audit_logs ALTER COLUMN "organizationId" SET NOT NULL`, and
 * `AuditLog.organization` is declared `onDelete: SetNull`. Applying it would
 * have made organisation deletion impossible. Prisma validates the schema
 * happily -- it is only a contradiction once both halves are read together.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SCHEMA = readFileSync(join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8')

type Relation = { model: string; field: string; scalars: string[] }

/**
 * Every relation field that clears its columns on delete, with those columns.
 *
 * Two spellings count. The explicit one, `onDelete: SetNull`; and the
 * implicit one -- an optional relation (`Type?`) that names no `onDelete` at
 * all, for which Prisma's default referential action on Postgres is SetNull.
 * The schema used to write every one of these out and no longer does, which
 * left this test with nothing to check and its vacuity guard tripping.
 */
function setNullRelations(): Relation[] {
  const found: Relation[] = []
  for (const [, model, body] of SCHEMA.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    for (const line of body.split('\n')) {
      if (!line.includes('@relation(') || !line.includes('fields:')) continue
      const explicit = line.includes('onDelete: SetNull')
      const optionalWithDefault =
        /^\s*\w+\s+\w+\?\s+@relation\(/.test(line) && !line.includes('onDelete:')
      if (!explicit && !optionalWithDefault) continue
      const name = line.match(/^\s*(\w+)\s+/)
      const fields = line.match(/fields:\s*\[([^\]]*)\]/)
      if (!name || !fields) continue
      found.push({
        model,
        field: name[1],
        scalars: fields[1]
          .split(',')
          .map((f) => f.trim())
          .filter(Boolean),
      })
    }
  }
  return found
}

/** Scalar fields of a model that are NOT optional, by name. */
function requiredScalars(model: string): Set<string> {
  const block = SCHEMA.match(new RegExp(String.raw`^model ${model} \{(.*?)^\}`, 'ms'))
  const required = new Set<string>()
  if (!block) return required
  for (const line of block[1].split('\n')) {
    // `name Type` with no `?`, and not a relation line (those carry @relation).
    const match = line.match(/^\s*(\w+)\s+(\w+)(\??)/)
    if (!match || line.includes('@relation')) continue
    if (match[3] !== '?') required.add(match[1])
  }
  return required
}

const relations = setNullRelations()

describe('onDelete: SetNull columns', () => {
  it('found the SetNull relations', () => {
    // Vacuity guard: a schema move, or a change in how the attribute is
    // written, would otherwise leave nothing to check and report a clean run.
    expect(relations.length, 'no SetNull relations parsed from the schema').toBeGreaterThan(5)
  })

  it('are all nullable', () => {
    const contradictions = relations.flatMap((relation) => {
      const required = requiredScalars(relation.model)
      return relation.scalars
        .filter((scalar) => required.has(scalar))
        .map((scalar) => `${relation.model}.${scalar} (cleared by ${relation.field})`)
    })

    expect(
      contradictions,
      'These are set to NULL when their parent is deleted, but the column is ' +
        'not nullable. Postgres accepts the schema and fails on the DELETE, so ' +
        'nothing shows up until someone tries to remove the parent. Either make ' +
        `the column optional or change the referential action:\n${contradictions.join('\n')}`
    ).toEqual([])
  })
})
