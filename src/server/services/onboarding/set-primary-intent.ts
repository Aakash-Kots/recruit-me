import { eq } from "drizzle-orm";
import type { UserPrimaryIntent } from "@/lib/enums/onboarding";
import type { SetPrimaryIntentResult } from "@/lib/types/onboarding";
import { db, type DbOrTransaction } from "@/server/db/client";
import { user } from "@/server/db/schema";
import { listUserOrganizations } from "@/server/services/organizations/list-user-organizations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetPrimaryIntentInput = {
  userId: string;
  intent: UserPrimaryIntent;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The tour walks someone through setting up their first workspace; a member of
// one already would get every milestone's spotlight replayed at once.
/** Save the user's answer to the /welcome picker, dismissing the tour for existing members; reports whether they have a workspace. */
export async function setPrimaryIntent({
  userId,
  intent,
  database = db,
}: SetPrimaryIntentInput): Promise<SetPrimaryIntentResult> {
  const workspaces = await listUserOrganizations({ userId, database });
  const hasWorkspace = workspaces.length > 0;

  await database
    .update(user)
    .set({
      primaryIntent: intent,
      ...(hasWorkspace ? { onboardingTourDismissedAt: new Date() } : {}),
    })
    .where(eq(user.id, userId));

  return { hasWorkspace };
}
