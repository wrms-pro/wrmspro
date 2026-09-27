import { resolvePortalOrg } from "@/lib/portal-slug";
import { notFound } from "next/navigation";
import { PublicBookingWidget } from "@/features/portal/Components/PublicBookingWidget";
import { isPortalOpen } from "@/features/portal/Lib/portalAccess";

export default async function PublicBookingPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId: orgParam } = await params;

  // The workshop's portal slug or its id, like the portal itself, so the link
  // a workshop shares can be /book/harbour-city-motors rather than an id.
  const org = await resolvePortalOrg(orgParam);
  const orgId = org?.id ?? orgParam;

  // Not found, rather than a "closed" notice: a workshop that has not opened
  // its portal should not be discoverable through this URL at all.
  if (!org || !(await isPortalOpen(orgId))) {
    notFound();
  }

  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  return (
    <div className="min-h-screen bg-muted/30 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        <div className="text-center mb-10">
          <h1 className="text-4xl font-extrabold tracking-tight text-foreground">
            {org.name}
          </h1>
          <p className="mt-4 text-lg text-muted-foreground">
            Online Booking Portal
          </p>
        </div>

        <PublicBookingWidget 
          orgId={orgId} 
          orgName={org.name} 
          turnstileSiteKey={turnstileSiteKey} 
        />
      </div>
    </div>
  );
}
