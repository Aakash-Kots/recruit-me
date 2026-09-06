// One-off: seed display_name/avatar_url from the user rows they used to be
// joined to. Run after the migration and before redeploying, or every existing
// candidate renders as the fallback name.
import { and, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { candidateProfile, user } from "@/server/db/schema";

// Guarded on display_name IS NULL so a re-run is free, and so running it after
// imports exist cannot clobber a GitHub-sourced name.
const backfilled = await db
  .update(candidateProfile)
  .set({
    displayName: sql`(SELECT ${user.name} FROM ${user} WHERE ${user.id} = ${candidateProfile.userId})`,
    avatarUrl: sql`(SELECT ${user.image} FROM ${user} WHERE ${user.id} = ${candidateProfile.userId})`,
  })
  .where(
    and(isNotNull(candidateProfile.userId), isNull(candidateProfile.displayName)),
  )
  .returning({ id: candidateProfile.id });

console.log(
  `Backfilled display identity for ${backfilled.length} candidate profile(s).`,
);

const [remaining] = await db
  .select({ id: candidateProfile.id })
  .from(candidateProfile)
  .where(
    and(isNotNull(candidateProfile.userId), isNull(candidateProfile.displayName)),
  )
  .limit(1);

if (remaining) {
  console.error(
    "A profile with a user still has no display name; investigate before redeploying.",
  );
  process.exit(1);
}

export {};
