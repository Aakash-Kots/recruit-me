import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { bearer, magicLink, organization } from "better-auth/plugins";
import { env } from "@/env";
import { SIGN_IN_LINK_EXPIRES_IN_MINUTES } from "@/lib/constants/auth";
import { hashMagicLinkToken } from "@/lib/helpers/auth/hash-magic-link-token";
import { authDatabaseHooks } from "@/server/auth-hooks";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { sendMagicLink } from "@/server/services/auth/send-magic-link";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const trustedOrigins = [env.FRONTEND_URL];

/** Returned to any caller of the plugin's update endpoint that carries a slug. */
const ORGANIZATION_SLUG_IMMUTABLE_MESSAGE =
  "Workspace URLs cannot change once created";

/** The magic-link plugin's issuing endpoint, relative to the auth base path. */
const MAGIC_LINK_SIGN_IN_PATH = "/sign-in/magic-link";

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
  // Closes the public HTTP route so every sent link passes requestSignInLink's
  // per-email limit; auth.api calls never go through disabledPaths.
  disabledPaths: [MAGIC_LINK_SIGN_IN_PATH],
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
    magicLink({
      // Seconds, not minutes.
      expiresIn: SIGN_IN_LINK_EXPIRES_IN_MINUTES * 60,
      // Verify refuses to create a user, so links only ever reach existing accounts.
      disableSignUp: true,
      // A hasher we own, so our code can compute a link's stored identifier.
      storeToken: { type: "custom-hasher", hash: hashMagicLinkToken },
      sendMagicLink,
    }),
  ],
  trustedOrigins,
});
