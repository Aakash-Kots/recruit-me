import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { user } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClearOnboardingTourDismissedInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Which steps were seen lives in the browser, which the caller clears; this
// only brings back the tour and, for a hiring user, the progressive sidebar.
/** Undo a dismissed guided tour for this user. */
export async function clearOnboardingTourDismissed({
  userId,
  database = db,
}: ClearOnboardingTourDismissedInput): Promise<void> {
  await database
    .update(user)
    .set({ onboardingTourDismissedAt: null })
    .where(eq(user.id, userId));
}
