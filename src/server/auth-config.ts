import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { authDatabaseHooks } from "@/server/auth-hooks";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const trustedOrigins = [
  process.env.FRONTEND_URL ?? "http://localhost:3000",
].filter(Boolean);

// /////////////////////////////////////////////
/* Auth */
// /////////////////////////////////////////////

/** Better Auth instance. Owns sessions on the Drizzle-backed Postgres tables. */
export const auth = betterAuth({
  // Leave `transaction` off: Better Auth's transaction lives in an AsyncLocalStorage
  // only its adapter reads, so hooks using `db` would fail the FK on an uncommitted user.
  database: drizzleAdapter(db, {
    provider: "pg",
    // Better Auth's model registry — domain tables are ours, not listed here.
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  databaseHooks: authDatabaseHooks,
  emailAndPassword: {
    enabled: true,
  },
  socialProviders: {
    github: {
      clientId: process.env.GITHUB_CLIENT_ID ?? "",
      clientSecret: process.env.GITHUB_CLIENT_SECRET ?? "",
    },
  },
  plugins: [bearer()],
  trustedOrigins,
});
