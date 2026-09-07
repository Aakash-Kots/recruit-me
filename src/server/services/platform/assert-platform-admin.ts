import { PlatformRole } from "@/lib/enums/platform";
import { PlatformAdminRequiredError } from "@/lib/errors/platform";
import type { DbOrTransaction } from "@/server/db/client";
import { findPlatformRole } from "@/server/services/platform/find-platform-role";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssertPlatformAdminInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The first line of every admin action handler. Mirrors assertOrganizationRole,
// but on a platform-wide axis rather than a membership row.
/** Pass when the user holds the platform admin role, otherwise throw. */
export async function assertPlatformAdmin(
  input: AssertPlatformAdminInput,
): Promise<void> {
  const role = await findPlatformRole(input);
  if (role !== PlatformRole.Admin) throw new PlatformAdminRequiredError();
}
