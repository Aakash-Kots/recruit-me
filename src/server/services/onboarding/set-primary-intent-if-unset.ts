import { and, eq, isNull } from "drizzle-orm";
import type { UserPrimaryIntent } from "@/lib/enums/onboarding";
import { db, type DbOrTransaction } from "@/server/db/client";
import { user } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetPrimaryIntentIfUnsetInput = {
  userId: string;
  intent: UserPrimaryIntent;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// An inferred intent never overrides one the user chose, and leaves the tour
// flag alone because a teammate joining a workspace isn't tour-eligible.
/** Record an intent inferred from what the user did, only if they haven't answered yet. */
export async function setPrimaryIntentIfUnset({
  userId,
  intent,
  database = db,
}: SetPrimaryIntentIfUnsetInput): Promise<void> {
  await database
    .update(user)
    .set({ primaryIntent: intent })
    .where(and(eq(user.id, userId), isNull(user.primaryIntent)));
}
