/**
 * Multi-Entity Spreadsheet Data Import Engine
 * Validates, maps, previews, dry-runs, and imports customer, vehicle, and inventory records.
 */

export type ImportEntityType = 'customers' | 'vehicles' | 'inventory'

export interface ColumnSuggestion {
  field: string
  label: string
  required: boolean
}

export const ENTITY_FIELDS: Record<ImportEntityType, ColumnSuggestion[]> = {
  customers: [
    { field: 'name', label: 'Customer Name / Full Name', required: true },
    { field: 'email', label: 'Email Address', required: false },
    { field: 'phone', label: 'Phone / Mobile Number', required: false },
    { field: 'address', label: 'Street Address', required: false },
    { field: 'city', label: 'City / Suburb', required: false },
    { field: 'postcode', label: 'Postcode', required: false },
    { field: 'customerNumber', label: 'Customer Number', required: false },
    { field: 'notes', label: 'Customer Notes', required: false },
  ],
  vehicles: [
    { field: 'make', label: 'Make / Manufacturer', required: true },
    { field: 'model', label: 'Model', required: true },
    { field: 'year', label: 'Year', required: false },
    { field: 'vin', label: 'VIN (Vehicle Identification Number)', required: false },
    { field: 'licensePlate', label: 'Registration Plate / Rego', required: false },
    { field: 'mileage', label: 'Odometer Reading (km)', required: false },
    { field: 'color', label: 'Exterior Color', required: false },
    { field: 'fuelType', label: 'Fuel Type (gasoline/diesel/electric/hybrid)', required: false },
    { field: 'engineSize', label: 'Engine Size', required: false },
  ],
  inventory: [
    { field: 'name', label: 'Part Name / Title', required: true },
    { field: 'partNumber', label: 'Part Number / SKU / OEM Code', required: false },
    { field: 'description', label: 'Description', required: false },
    { field: 'cost', label: 'Cost Price (AUD)', required: false },
    { field: 'unitPrice', label: 'Selling Price (AUD)', required: false },
    { field: 'quantity', label: 'Quantity In Stock', required: false },
    { field: 'category', label: 'Category', required: false },
    { field: 'barcode', label: 'Barcode / EAN', required: false },
  ],
}

/**
 * Automatically guesses field mappings by inspecting CSV header strings.
 */
export function guessColumnMapping(
  headers: string[],
  entityType: ImportEntityType
): Record<string, string> {
  const mapping: Record<string, string> = {}
  const targets = ENTITY_FIELDS[entityType]

  for (const h of headers) {
    const norm = h.toLowerCase().replace(/[^a-z0-9]/g, '')

    for (const t of targets) {
      const fieldNorm = t.field.toLowerCase()
      if (norm === fieldNorm || norm.includes(fieldNorm) || fieldNorm.includes(norm)) {
        if (!Object.values(mapping).includes(t.field)) {
          mapping[h] = t.field
          break
        }
      }

      // Synonyms
      if (
        (t.field === 'licensePlate' && (norm.includes('rego') || norm.includes('plate'))) ||
        (t.field === 'mileage' && (norm.includes('odo') || norm.includes('km'))) ||
        (t.field === 'cost' && norm.includes('cost')) ||
        (t.field === 'unitPrice' && (norm.includes('price') || norm.includes('retail'))) ||
        (t.field === 'quantity' && (norm.includes('stock') || norm.includes('qty'))) ||
        (t.field === 'partNumber' && (norm.includes('sku') || norm.includes('code')))
      ) {
        if (!Object.values(mapping).includes(t.field)) {
          mapping[h] = t.field
          break
        }
      }
    }
  }

  return mapping
}

export interface RowValidationResult {
  rowNumber: number
  valid: boolean
  data: Record<string, unknown>
  errors: string[]
}

/**
 * Validates a single mapped row for an entity.
 */
export function validateRow(
  rawRow: Record<string, string>,
  mapping: Record<string, string>,
  entityType: ImportEntityType,
  rowNumber: number
): RowValidationResult {
  const data: Record<string, unknown> = {}
  const errors: string[] = []

  for (const [csvCol, field] of Object.entries(mapping)) {
    if (!field) continue
    const val = (rawRow[csvCol] ?? '').trim()
    if (val.length > 0) {
      data[field] = val
    }
  }

  const requiredFields = ENTITY_FIELDS[entityType].filter((f) => f.required).map((f) => f.field)
  for (const req of requiredFields) {
    if (!data[req] || String(data[req]).trim().length === 0) {
      errors.push(`Missing required field: ${req}`)
    }
  }

  // Numerical & semantic checks
  if (entityType === 'vehicles') {
    if (data.year) {
      const yearNum = parseInt(String(data.year), 10)
      const currentYear = new Date().getFullYear() + 1
      if (isNaN(yearNum) || yearNum < 1900 || yearNum > currentYear) {
        errors.push(`Invalid vehicle year: ${data.year}`)
      } else {
        data.year = yearNum
      }
    }
    if (data.mileage) {
      const mileageNum = parseInt(String(data.mileage).replace(/[^0-9]/g, ''), 10)
      if (isNaN(mileageNum) || mileageNum < 0) {
        errors.push(`Invalid mileage value: ${data.mileage}`)
      } else {
        data.mileage = mileageNum
      }
    }
  } else if (entityType === 'inventory') {
    if (data.cost) {
      const costNum = parseFloat(String(data.cost).replace(/[^0-9.]/g, ''))
      if (isNaN(costNum) || costNum < 0) {
        errors.push(`Invalid cost price: ${data.cost}`)
      } else {
        data.cost = costNum
      }
    }
    if (data.unitPrice) {
      const priceNum = parseFloat(String(data.unitPrice).replace(/[^0-9.]/g, ''))
      if (isNaN(priceNum) || priceNum < 0) {
        errors.push(`Invalid selling price: ${data.unitPrice}`)
      } else {
        data.unitPrice = priceNum
      }
    }
    if (data.quantity) {
      const qtyNum = parseFloat(String(data.quantity).replace(/[^0-9.]/g, ''))
      if (isNaN(qtyNum) || qtyNum < 0) {
        errors.push(`Invalid quantity: ${data.quantity}`)
      } else {
        data.quantity = qtyNum
      }
    }
  }

  return {
    rowNumber,
    valid: errors.length === 0,
    data,
    errors,
  }
}
