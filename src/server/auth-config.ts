import { oauthProvider } from "@better-auth/oauth-provider";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { bearer, jwt, magicLink, organization } from "better-auth/plugins";
import { env } from "@/env";
import { SIGN_IN_LINK_EXPIRES_IN_MINUTES } from "@/lib/constants/auth";
import {
  WORKSPACE_MCP_ACCESS_TOKEN_TTL_SECONDS,
  WORKSPACE_MCP_ORGANIZATION_CLAIM,
  WORKSPACE_MCP_SCOPES,
} from "@/lib/constants/workspace-mcp";
import { AppRoute } from "@/lib/enums/routes";
import { AppError } from "@/lib/errors/common";
import { hashMagicLinkToken } from "@/lib/helpers/auth/hash-magic-link-token";
import { buildWorkspaceMcpResourceUrl } from "@/lib/helpers/workspace-mcp/build-workspace-mcp-resource-url";
import { authDatabaseHooks } from "@/server/auth-hooks";
import { db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import { sendMagicLink } from "@/server/services/auth/send-magic-link";
import { resolveOAuthConsentWorkspace } from "@/server/services/workspace-mcp/resolve-oauth-consent-workspace";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const trustedOrigins = [env.FRONTEND_URL];

/** Returned to any caller of the plugin's update endpoint that carries a slug. */
const ORGANIZATION_SLUG_IMMUTABLE_MESSAGE =
  "Workspace URLs cannot change once created";

/** The magic-link plugin's issuing endpoint, relative to the auth base path. */
const MAGIC_LINK_SIGN_IN_PATH = "/sign-in/magic-link";

/** The OAuth provider's authorize endpoint, relative to the auth base path. */
const OAUTH_AUTHORIZE_ENDPOINT_PATH = "/oauth2/authorize";

// /token trades a session for a JWT signed with the MCP keys. Clients arrive only
// by dynamic registration, and connections are revoked through our own services.
/** Plugin routes closed over HTTP; auth.api calls never go through disabledPaths. */
const OAUTH_CLOSED_PATHS = [
  "/token",
  "/oauth2/create-client",
  "/oauth2/get-client",
  "/oauth2/get-clients",
  "/oauth2/update-client",
  "/oauth2/client/rotate-secret",
  "/oauth2/delete-client",
  "/oauth2/get-consent",
  "/oauth2/get-consents",
  "/oauth2/update-consent",
  "/oauth2/delete-consent",
];

/** Refresh-token lifetime for MCP connections, in seconds. */
const OAUTH_REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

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
      jwks: schema.jwks,
      oauthClient: schema.oauthClient,
      oauthRefreshToken: schema.oauthRefreshToken,
      oauthAccessToken: schema.oauthAccessToken,
      oauthConsent: schema.oauthConsent,
    },
  }),
  databaseHooks: authDatabaseHooks,
  // Closes the public HTTP route so every sent link passes requestSignInLink's
  // per-email limit; auth.api calls never go through disabledPaths.
  disabledPaths: [MAGIC_LINK_SIGN_IN_PATH, ...OAUTH_CLOSED_PATHS],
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
  hooks: {
    // Each authorize starts with no workspace picked, so a grant never inherits a stale
    // one. Reads the cookie, not getSessionFromCtx, which would cache the old row.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== OAUTH_AUTHORIZE_ENDPOINT_PATH) return;
      const sessionToken = await ctx.getSignedCookie(
        ctx.context.authCookies.sessionToken.name,
        ctx.context.secret,
      );
      if (!sessionToken) return;
      await ctx.context.internalAdapter.updateSession(sessionToken, {
        activeOrganizationId: null,
      });
    }),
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
    // Signing keys for MCP access tokens; the MCP server verifies against /jwks.
    jwt({ disableSettingJwtHeader: true }),
    // OAuth 2.1 for MCP hosts: public clients self-register, and each access token is
    // audience-bound to the MCP endpoint and names the workspace its user picked.
    oauthProvider({
      loginPage: AppRoute.OAuthSignIn,
      consentPage: AppRoute.OAuthConsent,
      postLogin: {
        page: AppRoute.OAuthWorkspace,
        shouldRedirect: ({ session }) => !session.activeOrganizationId,
        consentReferenceId: async ({ user, session }) => {
          try {
            return await resolveOAuthConsentWorkspace({
              userId: user.id,
              activeOrganizationId: session.activeOrganizationId,
            });
          } catch (error) {
            if (error instanceof AppError) {
              throw new APIError("FORBIDDEN", {
                error: "access_denied",
                error_description: error.message,
              });
            }
            throw error;
          }
        },
      },
      scopes: WORKSPACE_MCP_SCOPES,
      clientRegistrationDefaultScopes: WORKSPACE_MCP_SCOPES,
      clientRegistrationAllowedScopes: WORKSPACE_MCP_SCOPES,
      // No client_credentials: every token must act for a person in a workspace.
      grantTypes: ["authorization_code", "refresh_token"],
      validAudiences: [buildWorkspaceMcpResourceUrl(env.NEXT_PUBLIC_API_URL)],
      customAccessTokenClaims: ({ referenceId }) => ({
        [WORKSPACE_MCP_ORGANIZATION_CLAIM]: referenceId,
      }),
      allowDynamicClientRegistration: true,
      allowUnauthenticatedClientRegistration: true,
      accessTokenExpiresIn: WORKSPACE_MCP_ACCESS_TOKEN_TTL_SECONDS,
      refreshTokenExpiresIn: OAUTH_REFRESH_TOKEN_TTL_SECONDS,
      // Served by src/app/.well-known/oauth-authorization-server/api/auth.
      silenceWarnings: { oauthAuthServerConfig: true },
    }),
  ],
  trustedOrigins,
});
