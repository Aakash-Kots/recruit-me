import { eq } from "drizzle-orm";
import { UserPrimaryIntent } from "@/lib/enums/onboarding";
import type { UserOnboardingState } from "@/lib/types/onboarding";
import { db, type DbOrTransaction } from "@/server/db/client";
import { user } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindUserOnboardingStateInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A signed-in user whose row is gone reads as unanswered; the auth gate, not
// this service, decides what a missing account means.
const UNANSWERED_ONBOARDING_STATE: UserOnboardingState = {
  primaryIntent: null,
  tourDismissedAt: null,
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The user's stored intent and tour-dismissed time. */
export async function findUserOnboardingState({
  userId,
  database = db,
}: FindUserOnboardingStateInput): Promise<UserOnboardingState> {
  const [row] = await database
    .select({
      primaryIntent: user.primaryIntent,
      tourDismissedAt: user.onboardingTourDismissedAt,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row) return UNANSWERED_ONBOARDING_STATE;

  return {
    // Narrowed by lookup rather than cast, so a pgEnum value the TS enum lacks
    // reads as unanswered instead of a string masquerading as the enum.
    primaryIntent:
      Object.values(UserPrimaryIntent).find(
        (intent) => intent === row.primaryIntent,
      ) ?? null,
    tourDismissedAt: row.tourDismissedAt,
  };
}
