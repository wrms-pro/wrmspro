import { COMMON_DTC_CODES } from '@/features/fault-codes/Lib/dtcDictionary'
import { FaultCodeLookup } from '@/features/fault-codes/Components/FaultCodeLookup'
import { getActiveWorkOrdersAndVehicles } from '@/features/fault-codes/Actions/faultCodeActions'

export default async function FaultCodesPage() {
  const vehiclesRes = await getActiveWorkOrdersAndVehicles()
  const vehicles = vehiclesRes.success && vehiclesRes.data ? vehiclesRes.data : []

  return <FaultCodeLookup initialCodes={COMMON_DTC_CODES} vehicles={vehicles} />
}
