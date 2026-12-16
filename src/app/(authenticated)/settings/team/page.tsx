import { getOrganization } from '@/features/team/Actions/teamActions'
import { getRoles } from '@/features/team/Actions/getRoles'
import { getPendingInvitations } from '@/features/team/Actions/getPendingInvitations'
import { getMemberSeats } from '@/features/team/Actions/getMemberSeats'
import { listStandaloneTechnicians } from '@/features/team/Actions/boardOnlyTechnician'
import { TeamSettings } from './team-settings'

export default async function TeamPage() {
  const [result, rolesResult, invitationsResult, seatsResult, boardTechsResult] = await Promise.all(
    [
      getOrganization(),
      getRoles(),
      getPendingInvitations(),
      getMemberSeats(),
      listStandaloneTechnicians(),
    ]
  )
  const orgData = result.success ? result.data : null
  const roles = rolesResult.success && rolesResult.data ? rolesResult.data : []
  const pendingInvitations =
    invitationsResult.success && invitationsResult.data ? invitationsResult.data : []
  const seats = seatsResult.success && seatsResult.data ? seatsResult.data : null
  const standaloneTechnicians =
    boardTechsResult.success && boardTechsResult.data ? boardTechsResult.data : []

  return (
    <TeamSettings
      organization={orgData?.organization || null}
      currentRole={orgData?.currentRole || null}
      roles={roles}
      pendingInvitations={pendingInvitations}
      seats={seats}
      standaloneTechnicians={standaloneTechnicians}
    />
  )
}
