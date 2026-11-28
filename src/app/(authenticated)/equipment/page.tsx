import { listEquipment } from '@/features/equipment/Actions/equipmentActions'
import { EquipmentList } from '@/features/equipment/Components/EquipmentList'

export default async function EquipmentPage() {
  const result = await listEquipment()
  const equipment = result.success && result.data ? result.data : []

  return <EquipmentList initialEquipment={equipment} />
}
