'use client'

import { useState } from 'react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import {
  FileSpreadsheet,
  Upload,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Loader2,
  Users,
  Car,
  Package,
} from 'lucide-react'
import {
  createImportBatch,
  executeImportBatch,
  undoImportBatch,
  type ImportPreviewResult,
} from '@/features/import/Actions/importActions'
import type { ImportEntityType } from '@/features/import/Lib/importEngine'

interface ExistingBatch {
  id: string
  entityType: string
  filename: string
  status: string
  totalRows: number
  importedRows: number
  failedRows: number
  createdAt: Date
  _count: { errors: number }
}

export function ImportWizardClient({ initialBatches }: { initialBatches: ExistingBatch[] }) {
  const [batches, setBatches] = useState<ExistingBatch[]>(initialBatches)
  const [entityType, setEntityType] = useState<ImportEntityType>('customers')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null)
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({})
  const [parsing, setParsing] = useState(false)
  const [validating, setValidating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [dryRunResult, setDryRunResult] = useState<{
    totalRows: number
    validCount: number
    errorCount: number
    errors: Array<{ row: number; errors: string[] }>
  } | null>(null)

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0])
      setPreview(null)
      setDryRunResult(null)
    }
  }

  const handleUploadAndPreview = async () => {
    if (!selectedFile) {
      toast.error('Please choose a CSV file first.')
      return
    }

    setParsing(true)
    try {
      const text = await selectedFile.text()
      const res = await createImportBatch(entityType, selectedFile.name, text)
      if (!res.success || !res.data) {
        throw new Error(res.error || 'Failed to parse CSV file.')
      }
      setPreview(res.data)
      setColumnMapping(res.data.suggestedMapping)
      toast.success(`Parsed ${res.data.totalRows} rows from ${selectedFile.name}`)
    } catch (err) {
      toast.error((err as Error).message || 'Failed to parse CSV file.')
    } finally {
      setParsing(false)
    }
  }

  const handleDryRun = async () => {
    if (!preview) return
    setValidating(true)
    try {
      const res = await executeImportBatch(preview.batchId, columnMapping, true)
      if (!res.success || !res.data) {
        throw new Error(res.error || 'Validation failed.')
      }
      if (res.data.dryRun) {
        setDryRunResult({
          totalRows: res.data.totalRows ?? 0,
          validCount: res.data.validCount ?? 0,
          errorCount: res.data.errorCount ?? 0,
          errors: res.data.errors || [],
        })
        if ((res.data.errorCount ?? 0) === 0) {
          toast.success(`All ${res.data.validCount ?? 0} rows passed validation!`)
        } else {
          toast.warning(
            `Validated: ${res.data.validCount ?? 0} valid, ${res.data.errorCount ?? 0} row errors.`
          )
        }
      }
    } catch (err) {
      toast.error((err as Error).message || 'Validation failed.')
    } finally {
      setValidating(false)
    }
  }

  const handleExecuteImport = async () => {
    if (!preview) return
    setImporting(true)
    try {
      const res = await executeImportBatch(preview.batchId, columnMapping, false)
      if (!res.success || !res.data) {
        throw new Error(res.error || 'Import failed.')
      }
      toast.success(`Successfully imported ${res.data.importedCount} ${entityType}!`)
      setPreview(null)
      setSelectedFile(null)
      setDryRunResult(null)
      // Refresh page list
      window.location.reload()
    } catch (err) {
      toast.error((err as Error).message || 'Import failed.')
    } finally {
      setImporting(false)
    }
  }

  const handleUndo = async (batchId: string) => {
    try {
      const res = await undoImportBatch(batchId)
      if (!res.success || !res.data) {
        throw new Error(res.error || 'Failed to rollback import batch.')
      }
      toast.success(`Rolled back ${res.data.removedCount} records successfully.`)
      setBatches((prev) => prev.map((b) => (b.id === batchId ? { ...b, status: 'undone' } : b)))
    } catch (err) {
      toast.error((err as Error).message || 'Failed to rollback import batch.')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight">Spreadsheet Data Import Wizard</h2>
        <p className="text-sm text-muted-foreground">
          Import your customers, vehicle fleets, and inventory parts from CSV spreadsheets with
          auto-mapping, validation, and undo rollback.
        </p>
      </div>

      {/* Step 1: File Upload */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            <CardTitle>Step 1: Select Type & Upload CSV</CardTitle>
          </div>
          <CardDescription>
            Choose what you are importing and upload your comma-separated file.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label
              className={`flex items-center gap-3 p-4 rounded-lg border cursor-pointer transition-colors ${
                entityType === 'customers' ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'
              }`}
              onClick={() => {
                setEntityType('customers')
                setPreview(null)
              }}
            >
              <Users className="h-5 w-5 text-primary" />
              <div>
                <p className="font-medium text-sm">Customers</p>
                <p className="text-xs text-muted-foreground">Names, phones, emails, addresses</p>
              </div>
            </label>

            <label
              className={`flex items-center gap-3 p-4 rounded-lg border cursor-pointer transition-colors ${
                entityType === 'vehicles' ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'
              }`}
              onClick={() => {
                setEntityType('vehicles')
                setPreview(null)
              }}
            >
              <Car className="h-5 w-5 text-primary" />
              <div>
                <p className="font-medium text-sm">Vehicles</p>
                <p className="text-xs text-muted-foreground">Rego, VIN, make, model, year, km</p>
              </div>
            </label>

            <label
              className={`flex items-center gap-3 p-4 rounded-lg border cursor-pointer transition-colors ${
                entityType === 'inventory' ? 'border-primary bg-primary/5' : 'hover:bg-muted/50'
              }`}
              onClick={() => {
                setEntityType('inventory')
                setPreview(null)
              }}
            >
              <Package className="h-5 w-5 text-primary" />
              <div>
                <p className="font-medium text-sm">Inventory Parts</p>
                <p className="text-xs text-muted-foreground">SKU, description, cost, retail AUD</p>
              </div>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-4 pt-2">
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="block w-full text-sm text-muted-foreground file:mr-4 file:rounded-md file:border-0 file:bg-primary/10 file:px-4 file:py-2 file:text-sm file:font-medium file:text-primary hover:file:bg-primary/20"
            />
            <Button
              onClick={handleUploadAndPreview}
              disabled={!selectedFile || parsing}
              className="shrink-0"
            >
              {parsing ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-2 h-4 w-4" />
              )}
              Analyze Spreadsheet
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Step 2: Column Mapping & Sample Preview */}
      {preview && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ArrowRight className="h-5 w-5 text-primary" />
              <CardTitle>Step 2: Map Columns & Preview Data ({preview.totalRows} Rows)</CardTitle>
            </div>
            <CardDescription>
              We automatically matched your CSV headers to WRMS Pro fields. Review or adjust
              mappings below.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {preview.headers.map((header) => (
                <div key={header} className="space-y-1.5 p-3 rounded-md border bg-muted/20">
                  <Label className="text-xs font-mono font-medium truncate block">{header}</Label>
                  <Select
                    value={columnMapping[header] || 'ignore'}
                    onValueChange={(val) =>
                      setColumnMapping((prev) => ({
                        ...prev,
                        [header]: val === 'ignore' ? '' : val,
                      }))
                    }
                  >
                    <SelectTrigger className="h-8 text-xs" aria-label={`Map column ${header}`}>
                      <SelectValue placeholder="Map to field..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ignore">-- Do not import (Skip) --</SelectItem>
                      {preview.availableFields.map((f) => (
                        <SelectItem key={f.field} value={f.field}>
                          {f.label} {f.required && '*'}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>

            {/* First 5 Sample Rows */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">Sample Data Rows Preview</Label>
              <div className="border rounded-md overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {preview.headers.map((h) => (
                        <TableHead key={h} className="text-xs font-mono whitespace-nowrap">
                          {h}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {preview.sampleRows.map((r, i) => (
                      <TableRow key={i}>
                        {preview.headers.map((h) => (
                          <TableCell key={h} className="text-xs whitespace-nowrap">
                            {r[h] || '—'}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>

            {/* Validation & Dry Run */}
            {dryRunResult && (
              <div
                className={`p-4 rounded-lg border ${
                  dryRunResult.errorCount === 0
                    ? 'border-emerald-500/30 bg-emerald-500/5'
                    : 'border-amber-500/30 bg-amber-500/5'
                }`}
              >
                <div className="flex items-center gap-2">
                  {dryRunResult.errorCount === 0 ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="h-5 w-5 text-amber-600" />
                  )}
                  <h4 className="font-semibold text-sm">
                    Dry Run Result: {dryRunResult.validCount} Valid Rows / {dryRunResult.errorCount}{' '}
                    Errors
                  </h4>
                </div>
                {dryRunResult.errorCount > 0 && (
                  <div className="mt-3 space-y-1">
                    <p className="text-xs font-medium text-amber-800 dark:text-amber-300">
                      Sample Validation Errors:
                    </p>
                    <ul className="text-xs text-muted-foreground list-disc list-inside space-y-0.5">
                      {dryRunResult.errors.map((e, idx) => (
                        <li key={idx}>
                          Row {e.row}: {e.errors.join('; ')}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" onClick={handleDryRun} disabled={validating || importing}>
                {validating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Run Validation Dry-Run
              </Button>
              <Button onClick={handleExecuteImport} disabled={importing}>
                {importing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Execute Full Import
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Historical Batches & Undo */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Import Batches</CardTitle>
          <CardDescription>
            Audit log of previously executed imports. You can reverse an import to delete created
            records safely.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {batches.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">
              No spreadsheet import batches executed yet.
            </p>
          ) : (
            <div className="border rounded-md overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Filename</TableHead>
                    <TableHead>Entity</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Imported</TableHead>
                    <TableHead>Errors</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="font-medium text-xs">{b.filename}</TableCell>
                      <TableCell className="text-xs capitalize">{b.entityType}</TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            b.status === 'completed'
                              ? 'default'
                              : b.status === 'undone'
                                ? 'secondary'
                                : 'outline'
                          }
                          className="text-[10px]"
                        >
                          {b.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">{b.importedRows}</TableCell>
                      <TableCell className="text-xs text-destructive">{b.failedRows}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(b.createdAt).toLocaleDateString('en-AU')}
                      </TableCell>
                      <TableCell className="text-right">
                        {b.status === 'completed' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleUndo(b.id)}
                            className="text-xs text-destructive hover:bg-destructive/10"
                          >
                            <RotateCcw className="mr-1 h-3 w-3" />
                            Undo Import
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
