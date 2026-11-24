/**
 * Every Float column in the schema has been decided on.
 *
 * The Phase 0 audit said "59 money columns", and repeated it in ADR-010. That
 * was the count of `Float` fields, which is not the same claim: seven of them
 * are physical readings -- tread depth, tyre pressure, inspection min/max --
 * where a float is the right type and always was.
 *
 * The other 52 all end up in a price. Thirty-one are amounts; five are
 * percentages that multiply one; two are `discountValue`, which is a percentage
 * or an amount depending on `discountType` and so has to be exact under both;
 * and fourteen are quantities and durations, where `2.3 hours * 95.00` is money
 * the moment it is multiplied.
 *
 * The migration has now landed: the 52 are `Decimal @db.Decimal(19, 4)` and
 * the seven measurements are still `Float`. So the question this asks has
 * inverted. It used to be "is every Float column classified?"; that is answered,
 * and asking it again would report all 52 as stale. What still earns its keep
 * is the other direction -- does the schema declare exactly what the
 * classification said it would, and did the measurements stay out of it.
 *
 * It also still catches a *new* Float column appearing with no decision behind
 * it, which was the original point.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SCHEMA = join(process.cwd(), 'prisma', 'schema.prisma')
const GENERATED = join(process.cwd(), 'prisma', 'manual', 'float-to-decimal.sql')
const GENERATOR = join(process.cwd(), 'scripts', 'generate-money-migration.ts')

/** Columns of one Prisma type, as the schema declares them, `Model.field`. */
function schemaColumns(type: 'Float' | 'Decimal'): string[] {
  const schema = readFileSync(SCHEMA, 'utf8')
  const found: string[] = []
  for (const [, model, body] of schema.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
    for (const line of body.split('\n')) {
      const match = line.match(new RegExp(`^\\s*(\\w+)\\s+${type}\\??(\\s|$)`))
      if (match) found.push(`${model}.${match[1]}`)
    }
  }
  return found.sort()
}

/** CLASSIFICATION split by whether the column was converted. */
function classifiedByKind(): { converted: string[]; measurements: string[] } {
  const block = generatorSource.slice(
    generatorSource.indexOf('const CLASSIFICATION'),
    generatorSource.indexOf('type Column =')
  )
  const converted: string[] = []
  const measurements: string[] = []
  for (const [, column, kind] of block.matchAll(/'([A-Z]\w+\.\w+)':\s*'(\w+)'/g)) {
    ;(kind === 'MEASUREMENT' ? measurements : converted).push(column)
  }
  return { converted: converted.sort(), measurements: measurements.sort() }
}

const generatorSource = readFileSync(GENERATOR, 'utf8')

/** The keys of CLASSIFICATION, read out of the generator's source. */
function classified(): string[] {
  const block = generatorSource.slice(
    generatorSource.indexOf('const CLASSIFICATION'),
    generatorSource.indexOf('type Column =')
  )
  return [...block.matchAll(/'([A-Z]\w+\.\w+)':/g)].map((m) => m[1]).sort()
}

describe('money migration coverage', () => {
  const floats = schemaColumns('Float')
  const decimals = schemaColumns('Decimal')
  const { converted, measurements } = classifiedByKind()

  it('found both sets of columns', () => {
    // Vacuity guard: a schema move, or a rename of CLASSIFICATION, would
    // otherwise empty these and every comparison below would pass.
    expect(decimals.length, 'no Decimal columns found in the schema').toBeGreaterThan(45)
    expect(converted.length, 'no converted columns in CLASSIFICATION').toBeGreaterThan(45)
    expect(measurements.length, 'no measurement columns in CLASSIFICATION').toBeGreaterThanOrEqual(
      7
    )
  })

  it('declares every converted column as Decimal', () => {
    const notConverted = converted.filter((c) => !decimals.includes(c))
    expect(
      notConverted,
      'CLASSIFICATION says these hold money, but the schema still declares ' +
        `them Float. The migration did not reach them:\n${notConverted.join('\n')}`
    ).toEqual([])
  })

  it('leaves the physical measurements as floats', () => {
    // Tread depth and tyre pressure are readings, not prices. Converting them
    // would be churn with no correctness argument behind it.
    const wronglyConverted = measurements.filter((m) => decimals.includes(m))
    expect(wronglyConverted, 'a measurement was converted').toEqual([])
    const missing = measurements.filter((m) => !floats.includes(m))
    expect(missing, 'a measurement is no longer a Float column').toEqual([])
  })

  it('classifies every Float column that remains', () => {
    // The original point, and still the one that matters going forward: a new
    // Float column cannot appear without someone deciding what it is.
    const unclassified = floats.filter((f) => !classified().includes(f))
    expect(
      unclassified,
      'A Float column has no entry in CLASSIFICATION. Decide what it is: an ' +
        'amount, a rate, a quantity that multiplies into one, or a physical ' +
        'measurement. Only the last stays a float.'
    ).toEqual([])
  })

  it('classifies every Decimal column too', () => {
    const unclassified = decimals.filter((d) => !classified().includes(d))
    expect(
      unclassified,
      'A Decimal column with no entry in CLASSIFICATION. Money columns are ' +
        `listed there so the migration SQL and the schema cannot drift:\n${unclassified.join('\n')}`
    ).toEqual([])
  })
})

describe('the generated SQL matches the classification', () => {
  const sql = readFileSync(GENERATED, 'utf8')

  it('is marked generated, so nobody hand-edits it', () => {
    expect(sql).toContain('GENERATED by scripts/generate-money-migration.ts')
  })

  it('runs in one transaction', () => {
    // A half-applied type change across 17 tables is the worst outcome here.
    expect(sql).toContain('BEGIN;')
    expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true)
  })

  it('converts exactly the columns marked for conversion', () => {
    const kinds = generatorSource.slice(
      generatorSource.indexOf('const CLASSIFICATION'),
      generatorSource.indexOf('type Column =')
    )
    const converting = [...kinds.matchAll(/'([A-Z]\w+\.\w+)':\s*'(\w+)'/g)].filter(
      ([, , kind]) => kind !== 'MEASUREMENT'
    )
    expect((sql.match(/ALTER COLUMN/g) ?? []).length).toBe(converting.length)
  })

  it('leaves the physical measurements alone', () => {
    // Converting a tyre pressure reading would be churn with no argument
    // behind it, and the column names are distinctive enough to assert on.
    for (const column of ['treadDepthMm', 'pressureBar', 'measuredValue']) {
      expect(sql, `${column} should not be converted`).not.toContain(`"${column}"`)
    }
  })

  it('touches exactly the columns the classification marks for conversion', () => {
    // The drift check. Comparing content rather than re-running the generator:
    // spawning `npx tsx` from a test is slow enough to time out once the whole
    // suite is running, and a gate that fails on load reads as noise and gets
    // ignored. This asserts the same property -- the checked-in SQL and the
    // classification cannot disagree -- without a subprocess.
    const schema = readFileSync(SCHEMA, 'utf8')
    const tableOf = new Map<string, string>()
    for (const [, model, body] of schema.matchAll(/^model (\w+) \{(.*?)^\}/gms)) {
      tableOf.set(model, body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model)
    }

    const expected = [...generatorSource.matchAll(/'([A-Z]\w+)\.(\w+)':\s*'(\w+)'/g)]
      .filter((match) => match[3] !== 'MEASUREMENT')
      .map((match) => `${tableOf.get(match[1])}.${match[2]}`)
      .sort()

    // Every ALTER COLUMN, paired with the table its ALTER TABLE opened.
    const actual: string[] = []
    let table: string | null = null
    for (const line of sql.split('\n')) {
      const opened = line.match(/^ALTER TABLE "([^"]+)"/)
      if (opened) {
        table = opened[1]
        continue
      }
      const altered = line.match(/^\s*ALTER COLUMN "([^"]+)"/)
      if (altered && table) actual.push(`${table}.${altered[1]}`)
    }

    expect(actual.sort()).toEqual(expected)
  })
})
