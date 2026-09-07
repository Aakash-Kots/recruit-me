import { eq } from "drizzle-orm";
import { PlatformRole } from "@/lib/enums/platform";
import { db, type DbOrTransaction } from "@/server/db/client";
import { user } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindPlatformRoleInput = {
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Read fresh rather than carried in session state: the column is deliberately
// not a Better Auth additionalField, so a role change takes effect at once
// instead of waiting for a session to turn over.
/** The user's platform role, or null when no such user exists. */
export async function findPlatformRole(
  input: FindPlatformRoleInput,
): Promise<PlatformRole | null> {
  const database = input.database ?? db;
  const [row] = await database
    .select({ platformRole: user.platformRole })
    .from(user)
    .where(eq(user.id, input.userId))
    .limit(1);

  if (row === undefined) return null;

  // The pgEnum constrains the column, so this only bridges Drizzle's string
  // union to the TS enum — and an unrecognised value fails closed as a member.
  return (
    Object.values(PlatformRole).find((entry) => entry === row.platformRole) ??
    PlatformRole.Member
  );
}
