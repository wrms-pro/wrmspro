import { listMarkTypes } from '@/features/condition-map/Actions/markTypeActions'
import { MarkTypeSettings } from '@/features/condition-map/Components/MarkTypeSettings'

export default async function ConditionMarksSettingsPage() {
  const result = await listMarkTypes()
  const types = result.success && result.data ? result.data : []
  return <MarkTypeSettings types={types} />
}
