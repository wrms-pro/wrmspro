import { listImportBatches } from '@/features/import/Actions/importActions'
import { ImportWizardClient } from './import-wizard-client'

export default async function DataImportPage() {
  const res = await listImportBatches()
  const batches = res.success && res.data ? res.data : []
  return <ImportWizardClient initialBatches={batches} />
}
