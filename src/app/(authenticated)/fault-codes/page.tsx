import { COMMON_DTC_CODES } from '@/features/fault-codes/Lib/dtcDictionary'
import { FaultCodeLookup } from '@/features/fault-codes/Components/FaultCodeLookup'

export default function FaultCodesPage() {
  return <FaultCodeLookup initialCodes={COMMON_DTC_CODES} />
}
