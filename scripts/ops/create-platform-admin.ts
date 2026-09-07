// Bootstrap a platform admin. There is no UI that grants the role, and building
// one to create the first admin would be circular, so this is the only way in.
// Re-running only re-asserts the role, which also makes it the promote path.
import { eq } from "drizzle-orm";
import { PlatformRole } from "@/lib/enums/platform";
import { auth } from "@/server/auth-config";
import { db } from "@/server/db/client";
import { user } from "@/server/db/schema";

const [email, password, name] = process.argv.slice(2);

if (email === undefined || password === undefined) {
  console.error(
    "usage: bun scripts/ops/create-platform-admin.ts <email> <password> [name]",
  );
  process.exit(1);
}

const [existing] = await db
  .select({ id: user.id, platformRole: user.platformRole })
  .from(user)
  .where(eq(user.email, email))
  .limit(1);

if (existing === undefined) {
  // Through Better Auth rather than a direct insert: signing in needs an
  // `account` row carrying its own password hash, which cannot be forged by
  // hand. This also fires the user.create.after hook, so the admin is given a
  // candidate profile like any other signup — harmless, but surprising.
  await auth.api.signUpEmail({
    body: { email, password, name: name ?? email },
  });
  console.log(`Created account ${email}.`);
} else {
  console.log(
    `Account ${email} already exists as ${existing.platformRole}; leaving its password alone.`,
  );
}

const [promoted] = await db
  .update(user)
  .set({ platformRole: PlatformRole.Admin })
  .where(eq(user.email, email))
  .returning({ id: user.id });

if (promoted === undefined) {
  console.error(`Could not find ${email} to promote after creating it.`);
  process.exit(1);
}

console.log(`${email} is now a platform admin (user ${promoted.id}).`);
