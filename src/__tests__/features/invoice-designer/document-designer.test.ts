import { describe, it, expect } from 'vitest'
import {
  DEFAULT_DOCUMENT_SECTIONS,
  getVisibleSections,
  type DocumentSectionConfig,
} from '@/features/invoice-designer/Lib/documentLayout'

describe('Document Designer Section Engine', () => {
  it('provides 12 default sections covering Australian workshop requirements', () => {
    expect(DEFAULT_DOCUMENT_SECTIONS).toHaveLength(12)
    const sectionIds = DEFAULT_DOCUMENT_SECTIONS.map((s) => s.id)
    expect(sectionIds).toContain('header')
    expect(sectionIds).toContain('workshop_details')
    expect(sectionIds).toContain('customer_details')
    expect(sectionIds).toContain('vehicle_details')
    expect(sectionIds).toContain('line_items')
    expect(sectionIds).toContain('totals_summary')
    expect(sectionIds).toContain('condition_map')
    expect(sectionIds).toContain('warranty_notice')
    expect(sectionIds).toContain('signature_block')
  })

  it('filters out invisible sections and sorts by sortOrder', () => {
    const customConfig: DocumentSectionConfig[] = [
      { id: 'header', title: 'Header', visible: true, sortOrder: 1 },
      { id: 'condition_map', title: 'Map', visible: false, sortOrder: 0 },
      { id: 'workshop_details', title: 'Workshop', visible: true, sortOrder: 0 },
      { id: 'warranty_notice', title: 'Warranty', visible: false, sortOrder: 2 },
    ]

    const visible = getVisibleSections(customConfig)
    expect(visible).toHaveLength(2)
    expect(visible[0].id).toBe('workshop_details')
    expect(visible[1].id).toBe('header')
  })

  it('keeps warranty notice and Australian condition map enabled by default', () => {
    const warranty = DEFAULT_DOCUMENT_SECTIONS.find((s) => s.id === 'warranty_notice')
    const map = DEFAULT_DOCUMENT_SECTIONS.find((s) => s.id === 'condition_map')

    expect(warranty?.visible).toBe(true)
    expect(map?.visible).toBe(true)
  })
})
