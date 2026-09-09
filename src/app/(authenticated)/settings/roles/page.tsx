import { getOrganization } from "@/features/team/Actions/teamActions";
import { getRoles } from "@/features/team/Actions/getRoles";
import { RolesSettings } from "./roles-settings";

export default async function RolesPage() {
  const [result, rolesResult] = await Promise.all([
    getOrganization(),
    getRoles(),
  ]);
  const orgData = result.success ? result.data : null;
  const roles = rolesResult.success && rolesResult.data ? rolesResult.data : [];

  return (
    <RolesSettings
      currentRole={orgData?.currentRole || null}
      roles={roles}
    />
  );
}
