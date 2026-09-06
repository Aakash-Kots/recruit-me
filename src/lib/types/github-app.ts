import type {
  GithubAccountType,
  GithubInstallationStatus,
} from "@/lib/enums/github-app";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// Deliberately not keyed on a permission enum: GitHub adds permission names and
// levels without notice, and jsonb().$type<T>() validates nothing at runtime, so
// a narrower type would be a claim the column cannot keep.
/** What GitHub granted an installation, as `{ contents: "write" }`. */
export type GithubGrantedPermissions = Record<string, string>;

/** The payload of a `state` round-tripped through GitHub's installation flow. */
export type GithubInstallState = {
  /** Bumped when the payload shape changes, so old states fail closed. */
  version: number;
  organizationId: string;
  /** Whose click started the flow; the return must be the same person. */
  userId: string;
  nonce: string;
  expiresAt: number;
};

/** What the settings panel renders about a workspace's installation. */
export type GithubInstallationSummary = {
  installationId: string;
  accountLogin: string;
  accountType: GithubAccountType;
  status: GithubInstallationStatus;
  grantedPermissions: GithubGrantedPermissions;
  connectedAt: Date;
};

/** What GitHub reports about an installation, as the connect flow reads it. */
export type GithubInstallationFacts = {
  accountLogin: string;
  accountType: GithubAccountType;
  grantedPermissions: GithubGrantedPermissions;
};

// Built server-side rather than composed in the browser: the App slug is not a
// NEXT_PUBLIC_ value, and the same call has to sign the state and set its cookie.
/** Where the browser is sent to start an installation. */
export type GithubInstallStart = {
  installUrl: string;
};

/** A repository's `owner/repo` full name split into the parts a REST call needs. */
export type RepositoryCoordinates = {
  ownerLogin: string;
  repositoryName: string;
};
