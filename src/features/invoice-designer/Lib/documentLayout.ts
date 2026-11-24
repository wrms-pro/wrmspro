/**
 * Document Designer Layout Definitions & Section Configuration
 */

export type DocumentSectionId =
  | 'header'
  | 'workshop_details'
  | 'customer_details'
  | 'vehicle_details'
  | 'line_items'
  | 'totals_summary'
  | 'condition_map'
  | 'warranty_notice'
  | 'technician_notes'
  | 'bank_details'
  | 'signature_block'
  | 'footer'

export interface DocumentSectionConfig {
  id: DocumentSectionId
  title: string
  visible: boolean
  sortOrder: number
}

export const DEFAULT_DOCUMENT_SECTIONS: DocumentSectionConfig[] = [
  { id: 'header', title: 'Document Header & Logo', visible: true, sortOrder: 0 },
  { id: 'workshop_details', title: 'Workshop Address & ABN', visible: true, sortOrder: 1 },
  { id: 'customer_details', title: 'Customer Contact Info', visible: true, sortOrder: 2 },
  {
    id: 'vehicle_details',
    title: 'Vehicle Identification & Odometer',
    visible: true,
    sortOrder: 3,
  },
  { id: 'line_items', title: 'Labor & Parts Line Items', visible: true, sortOrder: 4 },
  { id: 'totals_summary', title: 'Tax & Totals Summary', visible: true, sortOrder: 5 },
  { id: 'condition_map', title: 'Vehicle Condition Diagram', visible: true, sortOrder: 6 },
  { id: 'warranty_notice', title: 'ACL Statutory Warranty Notice', visible: true, sortOrder: 7 },
  { id: 'technician_notes', title: 'Technician Advice & Notes', visible: true, sortOrder: 8 },
  { id: 'bank_details', title: 'Payment & Bank Transfer Details', visible: true, sortOrder: 9 },
  { id: 'signature_block', title: 'Customer Acceptance Signature', visible: true, sortOrder: 10 },
  { id: 'footer', title: 'Legal Notices & Page Numbering', visible: true, sortOrder: 11 },
]

export function getVisibleSections(sections: DocumentSectionConfig[]): DocumentSectionConfig[] {
  return [...sections].filter((s) => s.visible).sort((a, b) => a.sortOrder - b.sortOrder)
}
