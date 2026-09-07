import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { PlatformRole } from "@/lib/enums/platform";
import { requireUser } from "@/server/auth";
import { findPlatformRole } from "@/server/services/platform/find-platform-role";

// /////////////////////////////////////////////
/* Platform */
// /////////////////////////////////////////////

/** Whether the signed-in user is a platform admin, memoized per render. */
export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  const user = await requireUser();
  const role = await findPlatformRole({ userId: user.id });
  return role === PlatformRole.Admin;
});

// A 404 rather than a 403, for the same reason requireWorkspace uses one: a
// staff-only surface is not something a stranger gets to confirm exists.
/** The signed-in admin, 404ing anyone who does not hold the role. */
export async function requirePlatformAdmin() {
  const user = await requireUser();
  if (!(await isPlatformAdmin())) notFound();
  return user;
}
