import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { bearer, organization } from "better-auth/plugins";
import { env } from "@/env";
import { authDatabaseHooks } from "@/server/auth-hooks";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const trustedOrigins = [env.FRONTEND_URL];

/** Returned to any caller of the plugin's update endpoint that carries a slug. */
const ORGANIZATION_SLUG_IMMUTABLE_MESSAGE =
  "Workspace URLs cannot change once created";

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
      organization: schema.organization,
      member: schema.member,
      invitation: schema.invitation,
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
  // The plugin owns the invitation lifecycle only. Workspaces and memberships
  // are written by our own services, so its parallel paths are switched off
  // rather than left as a second, unguarded way to create or delete one.
  plugins: [
    bearer(),
    organization({
      allowUserToCreateOrganization: false,
      disableOrganizationDeletion: true,
      organizationHooks: {
        // The update endpoint accepts a slug change; every route under
        // /org/[orgSlug] would silently break for the whole workspace.
        beforeUpdateOrganization: async ({ organization: patch }) => {
          if (patch.slug !== undefined) {
            throw new APIError("BAD_REQUEST", {
              message: ORGANIZATION_SLUG_IMMUTABLE_MESSAGE,
            });
          }
        },
      },
    }),
  ],
  trustedOrigins,
});
