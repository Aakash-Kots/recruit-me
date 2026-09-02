import { eq } from "drizzle-orm";
import { db, type DbOrTransaction } from "@/server/db/client";
import { candidateProfile } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindProfileSearchabilityInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A user with no profile row yet reads as opted out, which is what the column's
// default says anyway — so the dashboard renders without provisioning anything.
/** Whether the user's profile currently appears in recruiter search. */
export async function findProfileSearchability(
  input: FindProfileSearchabilityInput,
): Promise<boolean> {
  const database = input.database ?? db;

  const [profile] = await database
    .select({ isSearchable: candidateProfile.isSearchable })
    .from(candidateProfile)
    .where(eq(candidateProfile.userId, input.userId))
    .limit(1);

  return profile?.isSearchable ?? false;
}
