import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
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
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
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
