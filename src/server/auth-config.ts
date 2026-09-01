import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { env } from "@/env";
import { authDatabaseHooks } from "@/server/auth-hooks";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const trustedOrigins = [env.FRONTEND_URL];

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
  // Most developers' GitHub primary email differs from the one they sign up
  // with, so without this an email/password user could never link GitHub. Safe:
  // the link branch derives userId and email from the session, not the request.
  account: {
    accountLinking: {
      allowDifferentEmails: true,
    },
  },
  emailAndPassword: {
    enabled: true,
  },
  // No `scope` array: the provider already requests read:user and user:email,
  // which is everything public-repo ingestion needs.
  socialProviders: {
    github: {
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
    },
  },
  plugins: [bearer()],
  trustedOrigins,
});
