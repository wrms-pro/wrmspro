import { getWarrantySettings } from '@/features/settings/Actions/warrantyActions'
import { WarrantySettings } from './warranty-settings'

export default async function WarrantySettingsPage() {
  const result = await getWarrantySettings()
  const data = result.success && result.data ? result.data : null

  const initial = data?.defaults ?? {
    status: null,
    defaultMonths: null,
    defaultMileage: null,
    includedTerms: '',
    notIncludedText: '',
    applyToQuotes: true,
    applyToWorkOrders: true,
  }

  const unitSystem = data?.unitSystem ?? 'metric'

  return <WarrantySettings initial={initial} unitSystem={unitSystem} />
}
