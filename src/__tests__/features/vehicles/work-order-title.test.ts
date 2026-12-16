import { describe, expect, it } from 'vitest'
import {
  DEFAULT_WORK_ORDER_TITLE_TEMPLATE,
  FALLBACK_WORK_ORDER_TITLE,
  MAX_WORK_ORDER_TITLE_LENGTH,
  resolveWorkOrderTitle,
  SAMPLE_WORK_ORDER_TITLE_VALUES,
  unknownTokensIn,
  workOrderTitleTemplateFrom,
  workOrderTitleValues,
} from '@/features/vehicles/Lib/workOrderTitle'

describe('workOrderTitle (Australian workshop title templating)', () => {
  it('resolves template tags with clean Australian values', () => {
    expect(
      resolveWorkOrderTitle(DEFAULT_WORK_ORDER_TITLE_TEMPLATE, SAMPLE_WORK_ORDER_TITLE_VALUES)
    ).toBe('2026-1042 - NSW123')

    expect(
      resolveWorkOrderTitle(
        '{order_number} · {license_plate} · {customer_name}',
        workOrderTitleValues({
          orderNumber: 'WO-109',
          vehicle: { licensePlate: 'VIC888', make: 'Ford', model: 'Ranger', year: 2023 },
          customerName: 'Sam Taylor',
        })
      )
    ).toBe('WO-109 · VIC888 · Sam Taylor')
  })

  it('strips empty tags and their adjoining separator cleanly', () => {
    expect(
      resolveWorkOrderTitle('{order_number} - {license_plate}', {
        order_number: '2026-105',
        license_plate: null,
      })
    ).toBe('2026-105')

    expect(resolveWorkOrderTitle('', SAMPLE_WORK_ORDER_TITLE_VALUES)).toBe(
      FALLBACK_WORK_ORDER_TITLE
    )
    expect(resolveWorkOrderTitle('{unknown_tag}', SAMPLE_WORK_ORDER_TITLE_VALUES)).toBe(
      FALLBACK_WORK_ORDER_TITLE
    )
  })

  it('supports AU aliases like {rego} and caps titles at max length', () => {
    expect(resolveWorkOrderTitle('{rego}', { license_plate: 'QLD420' })).toBe('QLD420')
    expect(unknownTokensIn('{order_number} {bogus} {bogus}')).toEqual(['{bogus}'])
    expect(
      resolveWorkOrderTitle('{customer_name}', { customer_name: 'A'.repeat(150) }).length
    ).toBe(MAX_WORK_ORDER_TITLE_LENGTH)
  })

  it('reads defaults when unset and honours explicitly cleared templates', () => {
    const key = 'workshop.workOrderTitleTemplate'
    expect(workOrderTitleTemplateFrom({}, key)).toBe(DEFAULT_WORK_ORDER_TITLE_TEMPLATE)
    expect(workOrderTitleTemplateFrom({ [key]: '' }, key)).toBe('')
    expect(workOrderTitleTemplateFrom({ [key]: '{plate}' }, key)).toBe('{plate}')
  })
})
