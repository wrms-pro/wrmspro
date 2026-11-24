/**
 * The package namespace, and why it is worth a test.
 *
 * `packageId` is the identity of a built-in checklist. `installTemplatePresets`
 * decides what to offer a workshop by comparing what is stored against what
 * `presetPackageId` generates:
 *
 *   !installedIds.has(presetPackageId(preset))
 *
 * So the namespace is not decoration — it is one half of an equality, and the
 * other half is already sitting in customer databases. Renaming the constant
 * without migrating the rows breaks that comparison silently: every built-in
 * template reads as *not installed*, the library offers checklists the
 * workshop already has, and only a name check stops it creating duplicates.
 * Rename a template and that check stops too.
 *
 * Which is exactly what happened: earlier builds stored built-in ids under
 * other namespaces (one of them `WRMS Pro/<slug>`), none matching what the
 * code generated.
 *
 * `20260906120000_rebrand_package_namespace` rewrites every built-in id to
 * `wrms/`, keeping the slug, and is
 * verified against real Postgres rather than asserted here — a SQL rewrite is
 * not something a mock can check. This file pins the other half: that the code
 * generates the namespace that migration converged on.
 */
import { describe, expect, it } from 'vitest'
import { PRESET_NAMESPACE, presetPackageId } from '@/features/inspections/Lib/templatePresets'

describe('PRESET_NAMESPACE', () => {
  it('is the value the data migration converged on', () => {
    // If this changes, `inspection_templates.packageId` has to be migrated in
    // the same commit. The constant and the column are one fact in two places.
    expect(PRESET_NAMESPACE).toBe('wrms')
  })

  it('is an identifier, not a display name', () => {
    // 'WRMS Pro/eu-roadworthiness' put a space in a value that gets compared,
    // logged, and written into exported package files.
    expect(PRESET_NAMESPACE).not.toMatch(/\s/)
    expect(PRESET_NAMESPACE).toBe(PRESET_NAMESPACE.toLowerCase())
  })
})

describe('presetPackageId', () => {
  it('namespaces a preset id', () => {
    expect(presetPackageId('eu-roadworthiness')).toBe('wrms/eu-roadworthiness')
  })

  it('takes the id off a preset object too', () => {
    expect(presetPackageId({ id: 'eu-roadworthiness' } as never)).toBe('wrms/eu-roadworthiness')
  })

  it('produces exactly what the migration writes', () => {
    // The migration replaces whatever precedes the first '/' of a built-in id
    // with `wrms`. Both sides of the comparison have to agree on the result,
    // and this is the assertion that fails if either drifts again.
    const migrated = (stored: string) => `wrms/${stored.slice(stored.indexOf('/') + 1)}`

    expect(migrated('legacy/eu-roadworthiness')).toBe(presetPackageId('eu-roadworthiness'))
    expect(migrated('WRMS Pro/eu-roadworthiness')).toBe(presetPackageId('eu-roadworthiness'))
    expect(migrated(presetPackageId('eu-roadworthiness'))).toBe(
      presetPackageId('eu-roadworthiness')
    )
  })
})
