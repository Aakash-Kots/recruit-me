import type {
  GithubCommitExclusionReason,
  GithubLinkState,
  GithubSyncStatus,
} from "@/lib/enums/github";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// These mirror columns rather than reusing Drizzle row types: src/lib/ must not
// import schema.ts, and the exclusion rules stay unit-testable without a database.

/** A stored commit as the exclusion rules see it. */
export type CommitExclusionCandidate = {
  githubRepositoryId: string;
  sha: string;
  authoredAt: Date;
  additions: number;
  changedFileCount: number | null;
};

/** One commit the exclusion rules discounted, and why. */
export type CommitExclusion = {
  githubRepositoryId: string;
  sha: string;
  reason: GithubCommitExclusionReason;
};

// Keyed on `login`, not a separate mode field, so credential and query shape
// can never disagree — a platform token on `viewer` silently stores the wrong
// identity.
/** Whose GitHub account to ingest: a linked candidate's own, or a public login. */
export type IngestionSource =
  | { candidateProfileId: string; login: null }
  | { candidateProfileId: string; login: string };

/** A bearer token an ingestion run reads GitHub with. */
export type GithubAccessToken = {
  accessToken: string;
};

/** The identity fields both ingest identity queries select in common. */
export type GithubIdentityNode = {
  id: string;
  databaseId: number | null;
  login: string;
};

// `name` and `avatarUrl` are selectable on `user(login:)` but not on `viewer`,
// which is why only the public branch can populate a profile's display identity.
/** A public GitHub account as `user(login:)` returns it. */
export type GithubPublicIdentityNode = GithubIdentityNode & {
  name: string | null;
  avatarUrl: string;
};

/** A profile's recruiter-facing display identity, derived from GitHub. */
export type CandidateDisplayIdentity = {
  displayName: string;
  avatarUrl: string | null;
};

// Every field is JSON-safe on purpose: this type crosses an Inngest step
// boundary, where a Date would arrive back as a string.
/** The repository fields commit batching and the aliased query need. */
export type RepositoryCommitSyncTarget = {
  githubRepositoryId: string;
  githubRepoId: string;
  ownerLogin: string;
  name: string;
  /**
   * ISO lower bound for `history(since:)`, already backdated by the overlap
   * window. Null on a first sync, which walks history from the beginning.
   */
  historySince: string | null;
};

/** A repository node as GitHub's GraphQL API returns it. */
export type GithubRepositoryNode = {
  databaseId: number | null;
  name: string;
  owner: { login: string };
  description: string | null;
  isFork: boolean;
  isPrivate: boolean;
  isArchived: boolean;
  stargazerCount: number;
  pushedAt: string | null;
  primaryLanguage: { name: string } | null;
  repositoryTopics: { nodes: { topic: { name: string } }[] };
  languages: { edges: { size: number; node: { name: string } }[] };
};

/** A commit node as GitHub's GraphQL API returns it. */
export type GithubCommitNode = {
  oid: string;
  message: string;
  authoredDate: string;
  committedDate: string;
  additions: number;
  deletions: number;
  /** Null when GitHub timed out computing it, which is not the same as zero. */
  changedFilesIfAvailable: number | null;
  author: { user: { databaseId: number | null } | null } | null;
};

/** One language's byte count within a repository, as GitHub reports it. */
export type IngestedRepositoryLanguage = {
  language: string;
  byteCount: number;
};

/** A repository as ingestion read it from GitHub, before it becomes a row. */
export type IngestedRepository = {
  githubRepoId: string;
  ownerLogin: string;
  name: string;
  description: string | null;
  isFork: boolean;
  isPrivate: boolean;
  isArchived: boolean;
  stargazerCount: number;
  primaryLanguage: string | null;
  topics: string[];
  pushedAt: Date | null;
  languages: IngestedRepositoryLanguage[];
};

/** A candidate-authored commit as ingestion read it from GitHub. */
export type IngestedCommit = {
  sha: string;
  message: string;
  authoredAt: Date;
  committedAt: Date;
  additions: number;
  deletions: number;
  changedFileCount: number | null;
};

/** One repository's alias inside an aliased commit query. */
export type RepositoryCommitsQueryAlias = {
  alias: string;
  githubRepositoryId: string;
};

/** An aliased multi-repository commit query, with the mapping back to each row. */
export type RepositoryCommitsQuery = {
  query: string;
  variables: Record<string, string | number | null>;
  aliases: RepositoryCommitsQueryAlias[];
};

// Selects `login` rather than `databaseId`, because an assessment repository
// knows the candidate by the login it invited, and `parents` because a merge
// commit's diff is computed against its first parent and would double-count.
/** A commit node on one walked assessment ref, as GitHub's GraphQL API returns it. */
export type AssessmentCommitNode = {
  oid: string;
  message: string;
  authoredDate: string;
  committedDate: string;
  additions: number;
  deletions: number;
  /** Null when GitHub timed out computing it, which is not the same as zero. */
  changedFilesIfAvailable: number | null;
  parents: { totalCount: number };
  author: { user: { login: string } | null } | null;
};

/** One page of one ref's commit history, ready to send. */
export type AssessmentCommitsQuery = {
  query: string;
  variables: Record<string, string | number | null>;
};

/** A GraphQL error scoped to one field, which the caller may absorb and continue past. */
export type GithubGraphqlPathError = {
  path: string;
  type: string;
  message: string;
};

/**
 * GitHub answers 200 with a partial `data` and an `errors` array, so a failed
 * repository must be surfaced separately rather than failing the whole query.
 */
export type GithubGraphqlResult<TResponse> = {
  data: TResponse;
  skipped: GithubGraphqlPathError[];
  /** Present when the query selected `rateLimit`, for preflighting the next one. */
  rateLimit: GithubRateLimitStatus | null;
};

/** GitHub's own accounting for the query just spent, used to preflight the next one. */
export type GithubRateLimitStatus = {
  cost: number;
  remaining: number;
  resetAt: string;
  nodeCount: number;
};

// Linking and ingesting happen at different times: the github_account row is
// written by the workflow's start-sync step, so every sync field is null in
// the window between the OAuth callback and the first successful run.
/** A candidate with GitHub attached, and how far its ingestion got. */
export type LinkedGithubConnection = {
  state: GithubLinkState.Linked;
  login: string | null;
  syncStatus: GithubSyncStatus | null;
  syncStartedAt: Date | null;
  lastSyncedAt: Date | null;
};

/** A candidate with no GitHub OAuth account attached. */
export type UnlinkedGithubConnection = {
  state: GithubLinkState.NotLinked;
};

/** A candidate's GitHub connection as the dashboard reads it. */
export type GithubConnection =
  LinkedGithubConnection | UnlinkedGithubConnection;

/** One repository highlighted on the candidate's own profile. */
export type GithubProfileRepository = {
  /** `owner/name`, matching how a citation already labels a repository. */
  nameWithOwner: string;
  url: string;
  description: string | null;
  primaryLanguage: string | null;
  stargazerCount: number;
  /** Commits by this candidate, never the repository's total. */
  candidateCommitCount: number;
};

// Public, non-fork repositories only, mirroring what recruiter search counts, so
// a candidate sees the same footprint a recruiter would.
/** A candidate's GitHub footprint as their own profile summarizes it. */
export type GithubProfileSummary = {
  login: string;
  repositoryCount: number;
  candidateCommitCount: number;
  topLanguages: string[];
  topRepositories: GithubProfileRepository[];
};

/** What one pasted block of GitHub logins resolved to. */
export type ParsedGithubLogins = {
  /** Valid logins, deduped case-insensitively, in first-occurrence order. */
  logins: string[];
  /** Tokens that are not logins, deduped and truncated, kept so a batch records them. */
  unrecognized: string[];
  /** Tokens dropped because an earlier line already carried them. */
  duplicateCount: number;
  /** Lines dropped as comments. */
  commentCount: number;
};
