/**
 * Robust CSV parser for customer, vehicle, and inventory spreadsheet imports.
 * Handles comma/semicolon/tab delimiters, quoted fields with commas and newlines,
 * leading/trailing whitespace, and empty row stripping.
 */

export interface ParsedCsv {
  headers: string[]
  rows: Record<string, string>[]
  totalRows: number
}

export function detectDelimiter(text: string): string {
  const sample = text.slice(0, 2048)
  const commas = (sample.match(/,/g) || []).length
  const semicolons = (sample.match(/;/g) || []).length
  const tabs = (sample.match(/\t/g) || []).length

  if (tabs > commas && tabs > semicolons) return '\t'
  if (semicolons > commas) return ';'
  return ','
}

export function parseCsvRows(rawText: string, customDelimiter?: string): string[][] {
  const delimiter = customDelimiter || detectDelimiter(rawText)
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentField = ''
  let insideQuotes = false

  const text = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n')

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    const nextChar = text[i + 1]

    if (insideQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentField += '"'
          i++ // skip escaped quote
        } else {
          insideQuotes = false
        }
      } else {
        currentField += char
      }
    } else {
      if (char === '"') {
        insideQuotes = true
      } else if (char === delimiter) {
        currentRow.push(currentField.trim())
        currentField = ''
      } else if (char === '\n') {
        currentRow.push(currentField.trim())
        if (currentRow.some((field) => field.length > 0)) {
          rows.push(currentRow)
        }
        currentRow = []
        currentField = ''
      } else {
        currentField += char
      }
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim())
    if (currentRow.some((field) => field.length > 0)) {
      rows.push(currentRow)
    }
  }

  return rows
}

export function parseCsv(rawText: string, customDelimiter?: string): ParsedCsv {
  const matrix = parseCsvRows(rawText, customDelimiter)
  if (matrix.length === 0) {
    return { headers: [], rows: [], totalRows: 0 }
  }

  const rawHeaders = matrix[0]
  const headers = rawHeaders.map((h, i) => h.trim() || `column_${i + 1}`)
  const dataRows = matrix.slice(1)

  const rows: Record<string, string>[] = []
  for (const row of dataRows) {
    const record: Record<string, string> = {}
    for (let i = 0; i < headers.length; i++) {
      record[headers[i]] = row[i] !== undefined ? row[i] : ''
    }
    rows.push(record)
  }

  return {
    headers,
    rows,
    totalRows: rows.length,
  }
}
