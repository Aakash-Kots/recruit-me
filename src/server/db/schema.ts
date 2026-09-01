import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////
// DB-backed enums get a pgEnum here AND a matching TS enum in
// src/lib/enums/<domain>.ts. Keep both string arrays identical.

export const githubSyncStatusEnum = pgEnum("github_sync_status", [
  "pending",
  "syncing",
  "synced",
  "failed",
]);

export const githubCommitExclusionReasonEnum = pgEnum(
  "github_commit_exclusion_reason",
  ["bulk_import", "implausible_cadence"],
);

// /////////////////////////////////////////////
/* Auth tables (Better Auth) */
// /////////////////////////////////////////////

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  // Better Auth writes this on every linkAccount, including the "credential"
  // row made at email signup. Omitting it fails the insert, leaving a user with
  // no account row who can never sign in.
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  idToken: text("id_token"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// /////////////////////////////////////////////
/* Domain tables */
// /////////////////////////////////////////////

// One row per user, created at signup — every user is a candidate, so no role
// column exists. isSearchable is the only gate on the search index: opt-in only.
export const candidateProfile = pgTable("candidate_profile", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  headline: text("headline"),
  location: text("location"),
  yearsExperience: integer("years_experience"),
  isSearchable: boolean("is_searchable").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  // Unlike the Better Auth tables above, nothing sets updated_at for us here.
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

// /////////////////////////////////////////////
/* GitHub ingestion tables */
// /////////////////////////////////////////////

// githubUserNodeId is the GraphQL node ID that history(author:) filters on;
// githubUserDatabaseId is the numeric id Better Auth stores in account.accountId.
// Neither substitutes for the other, so both are kept.
export const githubAccount = pgTable("github_account", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  candidateProfileId: text("candidate_profile_id")
    .notNull()
    .unique()
    .references(() => candidateProfile.id, { onDelete: "cascade" }),
  githubUserNodeId: text("github_user_node_id").notNull(),
  githubUserDatabaseId: text("github_user_database_id").notNull(),
  login: text("login").notNull(),
  syncStatus: githubSyncStatusEnum("sync_status").notNull().default("pending"),
  // Makes a run that died before its failure handler could reach it detectable;
  // without it a stuck "syncing" row is indistinguishable from a live one.
  syncStartedAt: timestamp("sync_started_at"),
  lastSyncedAt: timestamp("last_synced_at"),
  lastSyncError: text("last_sync_error"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const githubRepository = pgTable(
  "github_repository",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    githubAccountId: text("github_account_id")
      .notNull()
      .references(() => githubAccount.id, { onDelete: "cascade" }),
    githubRepoId: text("github_repo_id").notNull(),
    ownerLogin: text("owner_login").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    isFork: boolean("is_fork").notNull().default(false),
    isPrivate: boolean("is_private").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    stargazerCount: integer("stargazer_count").notNull().default(0),
    primaryLanguage: text("primary_language"),
    topics: text("topics").array().notNull().default([]),
    // pushedAt decides whether to resync; commitsSyncedThroughAt decides from when.
    // Conflating them lets a half-failed run silently skip commits it never fetched.
    pushedAt: timestamp("pushed_at"),
    commitsSyncedThroughAt: timestamp("commits_synced_through_at"),
    totalCommitCount: integer("total_commit_count").notNull().default(0),
    candidateCommitCount: integer("candidate_commit_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("github_repository_account_repo_idx").on(
      table.githubAccountId,
      table.githubRepoId,
    ),
  ],
);

// Byte counts are computed by GitHub over the whole repository at HEAD, not over
// the candidate's commits, so they are weak evidence on their own.
export const githubRepositoryLanguage = pgTable(
  "github_repository_language",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    githubRepositoryId: text("github_repository_id")
      .notNull()
      .references(() => githubRepository.id, { onDelete: "cascade" }),
    language: text("language").notNull(),
    byteCount: integer("byte_count").notNull(),
  },
  (table) => [
    uniqueIndex("github_repository_language_repo_lang_idx").on(
      table.githubRepositoryId,
      table.language,
    ),
  ],
);

// Every row here is candidate-authored: ingestion filters server-side with
// history(author:) and asserts the author id before writing, so no column records it.
export const githubCommit = pgTable(
  "github_commit",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    githubRepositoryId: text("github_repository_id")
      .notNull()
      .references(() => githubRepository.id, { onDelete: "cascade" }),
    sha: text("sha").notNull(),
    message: text("message").notNull(),
    authoredAt: timestamp("authored_at").notNull(),
    committedAt: timestamp("committed_at").notNull(),
    additions: integer("additions").notNull().default(0),
    deletions: integer("deletions").notNull().default(0),
    // Nullable because GitHub returns null when it times out computing this. A
    // real zero and an unknown must stay distinct or the bulk-import rule misfires.
    changedFileCount: integer("changed_file_count"),
    // Discounted commits are marked, never deleted, so a disputed verdict can be
    // shown exactly what was excluded and why.
    exclusionReason: githubCommitExclusionReasonEnum("exclusion_reason"),
  },
  (table) => [
    uniqueIndex("github_commit_repo_sha_idx").on(
      table.githubRepositoryId,
      table.sha,
    ),
    // Evidence queries scope to a repository set first, then a date range.
    index("github_commit_repo_authored_at_idx").on(
      table.githubRepositoryId,
      table.authoredAt,
    ),
  ],
);
