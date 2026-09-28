import { createAppAuth } from "@octokit/auth-app";
import { Octokit } from "@octokit/rest";
import { GithubAppConfigurationError } from "@/lib/errors/github";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateInstallationTokenInput = {
  installationId: string;
  /** Bare repository names, never `owner/repo`; omitted for an account-wide token. */
  repositoryNames?: string[];
  /** Narrower than the installation's own grant, e.g. read-only contents; omitted for the full grant. */
  permissions?: Record<string, string>;
};

type CreateUserOctokitInput = {
  /** The `code` GitHub returns when OAuth-during-installation is enabled. */
  code: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Decoded lazily rather than at module scope: `next build` collects page data
// with SKIP_ENV_VALIDATION set, where every GITHUB_APP_* value is undefined.
let privateKey: string | null = null;

function readPrivateKey(): string {
  if (privateKey !== null) return privateKey;

  const decoded = Buffer.from(env.GITHUB_APP_PRIVATE_KEY, "base64").toString(
    "utf8",
  );
  // Pasting the raw PEM instead of its base64 is the likeliest operator mistake,
  // and it otherwise surfaces as an unreadable error from the crypto layer.
  if (!decoded.startsWith("-----BEGIN")) {
    throw new GithubAppConfigurationError(
      "GITHUB_APP_PRIVATE_KEY must be the App's PEM private key, base64-encoded",
    );
  }

  privateKey = decoded;
  return decoded;
}

// One shared auth instance so its per-process token cache is actually shared:
// a fresh instance per call would re-mint on every request. The cache key
// already includes the repository narrowing, so a narrowed token never serves
// an account-wide caller.
let appAuth: ReturnType<typeof createAppAuth> | null = null;

function readAppAuth(): ReturnType<typeof createAppAuth> {
  if (appAuth !== null) return appAuth;

  appAuth = createAppAuth({
    appId: env.GITHUB_APP_ID,
    privateKey: readPrivateKey(),
    clientId: env.GITHUB_APP_CLIENT_ID,
    clientSecret: env.GITHUB_APP_CLIENT_SECRET,
  });
  return appAuth;
}

// /////////////////////////////////////////////
/* App auth */
// /////////////////////////////////////////////

/** An Octokit authenticated as the App itself, for installation metadata only. */
export function createAppOctokit(): Octokit {
  return new Octokit({
    authStrategy: createAppAuth,
    auth: {
      appId: env.GITHUB_APP_ID,
      privateKey: readPrivateKey(),
    },
  });
}

// A token must never cross an Inngest step boundary, and must never be returned
// from a step: step output is checkpointed into run state and readable from the
// dashboard. Callers that need one mint it themselves, inside the activity.
/** A raw installation token, for the GraphQL client Octokit does not cover. */
export async function createInstallationToken({
  installationId,
  repositoryNames,
  permissions,
}: CreateInstallationTokenInput): Promise<string> {
  const authentication = await readAppAuth()({
    type: "installation",
    installationId,
    ...(repositoryNames === undefined ? {} : { repositoryNames }),
    ...(permissions === undefined ? {} : { permissions }),
  });

  return authentication.token;
}

// Built on the token rather than on the auth strategy so that both callers share
// one cache: a strategy instance per Octokit would re-mint on every request.
/** An Octokit acting as one installation, optionally narrowed to some repositories. */
export async function createInstallationOctokit(
  input: CreateInstallationTokenInput,
): Promise<Octokit> {
  return new Octokit({ auth: await createInstallationToken(input) });
}

// Revocation lags this cache by up to an hour per process, so a token that still
// works is never evidence an installation is live. Read the installation row's
// status before acting on a workspace's behalf.
/** An Octokit acting as the person who just authorized during installation. */
export async function createUserOctokit({
  code,
}: CreateUserOctokitInput): Promise<Octokit> {
  const authentication = await readAppAuth()({ type: "oauth-user", code });

  return new Octokit({ auth: authentication.token });
}
