"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { setActiveOrgCookie } from "@/lib/active-org-cookie";

export async function switchOrganization(organizationId: string) {
  const session = await auth.api.getSession({
    headers: new Headers(await headers()),
  });

  if (!session?.user?.id) {
    return { success: false, error: "Unauthorized" };
  }

  const membership = await db.organizationMember.findFirst({
    where: { userId: session.user.id, organizationId },
    select: { organizationId: true },
  });

  if (!membership) {
    return { success: false, error: "You are not a member of this organization" };
  }

  await setActiveOrgCookie(organizationId)

  revalidatePath("/");
  return { success: true };
}
