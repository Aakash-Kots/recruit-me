import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from "drizzle-orm/pg-core";
import { CHUNK_EMBEDDING_DIMENSIONS } from "@/lib/constants/chunks";
import { CandidateProfileOrigin } from "@/lib/enums/candidate-profile";
import { ClaimVerdictSource } from "@/lib/enums/claims";
import type { ParsedResume, ResumeRevisionDraft } from "@/lib/schemas";
import type { ClaimEvidenceBundle } from "@/lib/types/claims";
import type { GithubGrantedPermissions } from "@/lib/types/github-app";
import type { ResumeTextDiagnostics } from "@/lib/types/resume";
import type { ResumeRevisionAnalysis } from "@/lib/types/resume-revision";
import type { WebhookDeliveryPayload } from "@/lib/types/webhooks";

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

export const resumeParseStatusEnum = pgEnum("resume_parse_status", [
  "pending",
  "extracting",
  "parsing",
  "parsed",
  "failed",
]);

export const resumeExtractionMethodEnum = pgEnum("resume_extraction_method", [
  "programmatic",
  "multimodal",
]);

export const resumeRevisionStatusEnum = pgEnum("resume_revision_status", [
  "draft",
  "applied",
  "discarded",
]);

export const claimTypeEnum = pgEnum("claim_type", [
  "technology",
  "role_seniority",
  "ownership",
  "scale",
  "outcome",
  "domain",
]);

export const claimVerifiabilityEnum = pgEnum("claim_verifiability", [
  "verifiable",
  "partially_verifiable",
  "not_verifiable",
]);

export const claimVerdictEnum = pgEnum("claim_verdict", [
  "corroborated",
  "partially_corroborated",
  "unsupported",
  "contradicted",
  "not_verifiable",
]);

export const claimVerdictSourceEnum = pgEnum("claim_verdict_source", [
  "model",
  "rule",
]);

export const chunkTypeEnum = pgEnum("chunk_type", [
  "resume_experience",
  "resume_summary",
  "repo_summary",
  "commit_cluster",
  "claim_statement",
]);

export const candidateProfileOriginEnum = pgEnum("candidate_profile_origin", [
  "self_registered",
  "imported",
]);

export const organizationRoleEnum = pgEnum("organization_role", [
  "owner",
  "admin",
  "member",
]);

export const pipelineStatusEnum = pgEnum("pipeline_status", [
  "open",
  "closed",
]);

export const pipelineStageKindEnum = pgEnum("pipeline_stage_kind", [
  "sourced",
  "screening",
  "call",
  "assessment",
  "offer",
  "custom",
]);

export const leadStatusEnum = pgEnum("lead_status", [
  "active",
  "hired",
  "rejected",
  "withdrawn",
]);

export const leadSourceEnum = pgEnum("lead_source", ["search", "manual"]);

export const callKindEnum = pgEnum("call_kind", [
  "intro",
  "technical",
  "founder",
  "final",
  "custom",
]);

export const callStatusEnum = pgEnum("call_status", [
  "scheduled",
  "rescheduled",
  "completed",
  "cancelled",
  "no_show",
]);

export const callLinkKindEnum = pgEnum("call_link_kind", [
  "zoom",
  "google_meet",
  "microsoft_teams",
  "cal_com",
  "calendly",
  "other",
]);

export const callBookingSourceEnum = pgEnum("call_booking_source", [
  "manual",
  "cal_com",
]);

export const calUnmatchedReasonEnum = pgEnum("cal_unmatched_reason", [
  "ref_missing",
  "ref_unknown",
  "invite_revoked",
  "lead_deleted",
]);

export const llmCallStageEnum = pgEnum("llm_call_stage", [
  "resume_parse",
  "resume_skill_classification",
  "claim_extraction",
  "commit_summary",
  "claim_adjudication",
  "query_understanding",
  "chunk_embedding",
  "query_embedding",
  "candidate_rerank",
  "claim_rerank",
  "resume_analysis",
  "model_bakeoff",
]);

export const githubAccountTypeEnum = pgEnum("github_account_type", [
  "user",
  "organization",
]);

export const githubInstallationStatusEnum = pgEnum(
  "github_installation_status",
  ["active", "suspended", "removed"],
);

export const assessmentBriefStatusEnum = pgEnum("assessment_brief_status", [
  "draft",
  "active",
  "archived",
]);

export const assessmentStatusEnum = pgEnum("assessment_status", [
  "invited",
  "accepted",
  "in_progress",
  "submitted",
  "completed",
  "declined",
  "expired",
  "cancelled",
]);

export const assessmentRepositoryStatusEnum = pgEnum(
  "assessment_repository_status",
  ["provisioned", "collaborator_accepted", "frozen", "archived"],
);

export const pullRequestStateEnum = pgEnum("pull_request_state", [
  "open",
  "closed",
  "merged",
]);

export const pullRequestReviewStateEnum = pgEnum("pull_request_review_state", [
  "approved",
  "changes_requested",
  "commented",
  "dismissed",
]);

export const checkRunStatusEnum = pgEnum("check_run_status", [
  "queued",
  "in_progress",
  "completed",
]);

export const checkRunConclusionEnum = pgEnum("check_run_conclusion", [
  "success",
  "failure",
  "neutral",
  "cancelled",
  "timed_out",
  "action_required",
  "skipped",
  "stale",
]);

export const webhookProviderEnum = pgEnum("webhook_provider", [
  "github",
  "cal_com",
]);

export const webhookDeliveryStatusEnum = pgEnum("webhook_delivery_status", [
  "pending",
  "processed",
  "ignored",
  "failed",
]);

export const integrationProviderEnum = pgEnum("integration_provider", [
  "cal_com",
]);

export const integrationStatusEnum = pgEnum("integration_status", [
  "pending_verification",
  "active",
  "invalid_credentials",
  "disabled",
]);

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
  // Written by the organization plugin when an invitation is accepted. Nothing
  // of ours reads it: the workspace a page belongs to comes from its URL.
  activeOrganizationId: text("active_organization_id"),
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

// Column names follow the organization plugin's model exactly, because its
// adapter writes `invitation` rows and reads all three tables by field name.
// Our services own every organization and member write; the plugin's own
// create/delete endpoints are switched off in auth-config.ts.
export const organization = pgTable("organization", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  metadata: text("metadata"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

// `role` is plain text rather than the pgEnum because the plugin declares the
// column as a string and its accept-invitation path writes it directly.
export const member = pgTable(
  "member",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("member_org_user_idx").on(table.organizationId, table.userId),
    index("member_user_idx").on(table.userId),
  ],
);

export const invitation = pgTable(
  "invitation",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role").notNull(),
    status: text("status").notNull().default("pending"),
    // The plugin writes both on every invite even with teams disabled, and the
    // adapter insert fails on a column it cannot find.
    teamId: text("team_id"),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("invitation_org_status_idx").on(table.organizationId, table.status),
    index("invitation_email_idx").on(table.email),
  ],
);

// /////////////////////////////////////////////
/* Domain tables */
// /////////////////////////////////////////////

// One row per candidate. Self-registered rows are created at signup; imported
// rows carry no user until the person signs up and claims one. isSearchable is
// the only gate on the search index: opt-in only.
export const candidateProfile = pgTable("candidate_profile", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  // Nullable so an imported profile can exist with no account behind it.
  // Postgres treats every NULL as distinct, so the unique constraint still
  // holds one profile per real user while permitting many unclaimed rows.
  userId: text("user_id")
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  origin: candidateProfileOriginEnum("origin")
    .notNull()
    .default(CandidateProfileOrigin.SelfRegistered),
  // Display identity lives here rather than being joined from `user`, because
  // an imported profile has no user row to join to.
  displayName: text("display_name"),
  avatarUrl: text("avatar_url"),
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

// Ours rather than the plugin's: its invitations are bound to one email, and a
// link anyone can follow needs a token that outlives a single recipient.
export const organizationJoinLink = pgTable(
  "organization_join_link",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    token: text("token")
      .notNull()
      .unique()
      .$defaultFn(() => crypto.randomUUID()),
    role: organizationRoleEnum("role").notNull(),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at"),
    revokedAt: timestamp("revoked_at"),
    useCount: integer("use_count").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("organization_join_link_org_idx").on(table.organizationId),
  ],
);

// /////////////////////////////////////////////
/* Pipeline tables */
// /////////////////////////////////////////////

// The CRM layer: a workspace's hiring process, its named stages, and the people
// moving through them. Every table hangs off `organization`, so leaving a
// workspace takes its pipelines with it.
export const pipeline = pgTable(
  "pipeline",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    status: pipelineStatusEnum("status").notNull().default("open"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("pipeline_org_idx").on(table.organizationId)],
);

// `position` is spaced in steps rather than kept contiguous, so a reorder
// rewrites the moved rows rather than every row after them.
export const pipelineStage = pgTable(
  "pipeline_stage",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    pipelineId: text("pipeline_id")
      .notNull()
      .references(() => pipeline.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: pipelineStageKindEnum("kind").notNull(),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("pipeline_stage_position_idx").on(
      table.pipelineId,
      table.position,
    ),
  ],
);

// organizationId is denormalized off pipeline so every workspace-scoped read
// filters on the lead row itself rather than joining to prove ownership.
// currentStageId restricts: a stage holding leads cannot be deleted out from
// under them, which is what forces the reassignment step in the stage editor.
export const lead = pgTable(
  "lead",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    pipelineId: text("pipeline_id")
      .notNull()
      .references(() => pipeline.id, { onDelete: "cascade" }),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    currentStageId: text("current_stage_id")
      .notNull()
      .references(() => pipelineStage.id, { onDelete: "restrict" }),
    status: leadStatusEnum("status").notNull().default("active"),
    source: leadSourceEnum("source").notNull(),
    ownerUserId: text("owner_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("lead_pipeline_candidate_idx").on(
      table.pipelineId,
      table.candidateProfileId,
    ),
    index("lead_org_status_idx").on(table.organizationId, table.status),
    index("lead_candidate_idx").on(table.candidateProfileId),
    index("lead_pipeline_stage_idx").on(table.pipelineId, table.currentStageId),
  ],
);

// Both stage columns are nullable and set null on delete: a removed stage must
// neither block the history nor erase it, and the timeline renders a null side
// as "a removed stage". leadStatus records what the lead was after the move, so
// a row whose from and to are equal reads as "marked hired while in Offer"
// rather than as a move that went nowhere.
export const leadStageTransition = pgTable(
  "lead_stage_transition",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    leadId: text("lead_id")
      .notNull()
      .references(() => lead.id, { onDelete: "cascade" }),
    fromStageId: text("from_stage_id").references(() => pipelineStage.id, {
      onDelete: "set null",
    }),
    toStageId: text("to_stage_id").references(() => pipelineStage.id, {
      onDelete: "set null",
    }),
    leadStatus: leadStatusEnum("lead_status").notNull().default("active"),
    movedByUserId: text("moved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    movedAt: timestamp("moved_at").notNull().defaultNow(),
  },
  (table) => [index("lead_stage_transition_lead_idx").on(table.leadId)],
);

export const leadNote = pgTable(
  "lead_note",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    leadId: text("lead_id")
      .notNull()
      .references(() => lead.id, { onDelete: "cascade" }),
    authorUserId: text("author_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("lead_note_lead_idx").on(table.leadId)],
);

// /////////////////////////////////////////////
/* Call tables */
// /////////////////////////////////////////////

// The saved links a workspace reuses. A call copies the url rather than
// pointing here, so editing one of these never retargets a booked candidate.
export const organizationCallLink = pgTable(
  "organization_call_link",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    url: text("url").notNull(),
    kind: callLinkKindEnum("kind").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    // Per link rather than per workspace: the hidden booking question belongs
    // to one Cal.com event type, so verifying one link proves nothing about
    // another. Null blocks sending, because an unverified link loses bookings
    // silently rather than failing.
    bookingFieldVerifiedAt: timestamp("booking_field_verified_at"),
    // Named on a booking that proves the round trip works. Separate from a lead
    // invite because verifying a link cannot require an invite minted from it.
    bookingFieldVerificationToken: text("booking_field_verification_token")
      .unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("organization_call_link_org_idx").on(table.organizationId),
    // One default link per workspace, enforced here rather than in application
    // code so two admins racing each other fail loudly instead of both winning.
    uniqueIndex("organization_call_link_single_default_idx")
      .on(table.organizationId)
      .where(sql`is_default`),
  ],
);

// One minted booking link for one lead. The token is what a Cal.com booking
// carries back, so this row is the only thing that can attribute one.
export const callBookingInvite = pgTable(
  "call_booking_invite",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    leadId: text("lead_id")
      .notNull()
      .references(() => lead.id, { onDelete: "cascade" }),
    // Prefixed so the extractor can reject a non-token without a database read,
    // and so an operator reading a booking in Cal.com's own UI knows what it is.
    token: text("token").notNull().unique(),
    callLinkId: text("call_link_id").references(
      () => organizationCallLink.id,
      { onDelete: "set null" },
    ),
    kind: callKindEnum("kind").notNull(),
    // Copied at mint for the same reason a call copies its meeting url: the
    // candidate was sent this exact URL and an edited link must not move them.
    bookingUrl: text("booking_url").notNull(),
    bookingCount: integer("booking_count").notNull().default(0),
    expiresAt: timestamp("expires_at").notNull(),
    revokedAt: timestamp("revoked_at"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("call_booking_invite_lead_idx").on(table.leadId)],
);

// organizationId is denormalized off the lead so the workspace-wide list is one
// predicate on one table, exactly as it is for leads.
export const call = pgTable(
  "call",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    leadId: text("lead_id")
      .notNull()
      .references(() => lead.id, { onDelete: "cascade" }),
    kind: callKindEnum("kind").notNull(),
    status: callStatusEnum("status").notNull().default("scheduled"),
    scheduledAt: timestamp("scheduled_at").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    // Copied from the saved link at creation, never joined: the candidate was
    // sent this exact URL and an edited default must not retarget them.
    meetingUrl: text("meeting_url").notNull(),
    summary: text("summary"),
    // Null on every row 03 wrote, which is why it reads as manual: an
    // unconnected workspace must keep behaving exactly as it did.
    bookingSource: callBookingSourceEnum("booking_source"),
    bookingInviteId: text("booking_invite_id").references(
      () => callBookingInvite.id,
      { onDelete: "set null" },
    ),
    externalBookingUid: text("external_booking_uid"),
    bookedAt: timestamp("booked_at"),
    cancelledAt: timestamp("cancelled_at"),
    // The meeting ending is a fact; completing the call is a human act. This
    // records the first and never performs the second.
    meetingEndedAt: timestamp("meeting_ended_at"),
    rescheduledFromCallId: text("rescheduled_from_call_id").references(
      (): AnyPgColumn => call.id,
      { onDelete: "set null" },
    ),
    // What the row already knows, so a delivery that arrives out of order can
    // be dropped rather than resurrecting a cancelled call.
    lastSyncedAt: timestamp("last_synced_at"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("call_lead_scheduled_idx").on(table.leadId, table.scheduledAt),
    index("call_org_scheduled_idx").on(table.organizationId, table.scheduledAt),
    // Partial so the manual path is unconstrained: a redelivered create cannot
    // produce a second call, and rows with no booking never collide.
    uniqueIndex("call_org_external_booking_idx")
      .on(table.organizationId, table.externalBookingUid)
      .where(sql`external_booking_uid is not null`),
  ],
);

// userId cascades rather than setting null: a participant row naming nobody
// says nothing, unlike a note whose text outlives its author.
export const callParticipant = pgTable(
  "call_participant",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    callId: text("call_id")
      .notNull()
      .references(() => call.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("call_participant_call_user_idx").on(
      table.callId,
      table.userId,
    ),
  ],
);

// /////////////////////////////////////////////
/* GitHub ingestion tables */
// /////////////////////////////////////////////

// githubUserNodeId is the GraphQL node ID that history(author:) filters on;
// githubUserDatabaseId is the numeric id Better Auth stores in account.accountId.
// Neither substitutes for the other, so both are kept.
export const githubAccount = pgTable(
  "github_account",
  {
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
    // GitHub still had repository pages left when the page guard stopped paging.
    // Recorded because evidence must be able to say "capped", and a bundle that
    // cannot tell a cap from an absence invites a verdict of contradicted.
    repositoryListTruncated: boolean("repository_list_truncated")
      .notNull()
      .default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    // GitHub's numeric id, not the login: logins can be renamed, ids cannot.
    // Without this, importing a login that already exists silently produces two
    // profiles for one human, and a recruiter sees them twice.
    uniqueIndex("github_account_user_database_id_idx").on(
      table.githubUserDatabaseId,
    ),
  ],
);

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
    // History was cut at the per-repository cap, so the stored commits are a
    // floor rather than the whole record. Inferring this from the count alone
    // cannot separate a capped repository from one with exactly that many.
    commitHistoryTruncated: boolean("commit_history_truncated")
      .notNull()
      .default(false),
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

// /////////////////////////////////////////////
/* GitHub App tables */
// /////////////////////////////////////////////

// The workspace's own integration, not candidate ingestion: the company installs
// the App on its account and the platform acts as the installation, never as a
// person. The row is never deleted — assessments will reference it.
export const githubAppInstallation = pgTable("github_app_installation", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  organizationId: text("organization_id")
    .notNull()
    .unique()
    .references(() => organization.id, { onDelete: "cascade" }),
  installationId: text("installation_id").notNull().unique(),
  accountLogin: text("account_login").notNull(),
  accountType: githubAccountTypeEnum("account_type").notNull(),
  status: githubInstallationStatusEnum("status").notNull().default("active"),
  // What GitHub granted, not what the App asked for: the two diverge when an
  // App's permission set is widened and an installation has not re-accepted.
  grantedPermissions: jsonb("granted_permissions")
    .$type<GithubGrantedPermissions>()
    .notNull(),
  connectedByUserId: text("connected_by_user_id").references(() => user.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

// /////////////////////////////////////////////
/* Assessment tables */
// /////////////////////////////////////////////

// What a workspace asks candidates to build: authored once, issued many times.
// Editing a brief that has been issued bumps `version` rather than rewriting
// what an assessment was sent with.
export const assessmentBrief = pgTable(
  "assessment_brief",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    expectedHours: integer("expected_hours").notNull(),
    deadlineDays: integer("deadline_days").notNull(),
    stackTags: text("stack_tags").array().notNull().default([]),
    // Validated against the installation when it is saved, so a typo fails at
    // authoring. GitHub can un-template or archive it afterwards, so
    // provisioning re-checks rather than trusting this column.
    templateRepositoryFullName: text("template_repository_full_name"),
    status: assessmentBriefStatusEnum("status").notNull().default("draft"),
    // Bumped on any edit after the first issue; criteria and assessments pin it.
    version: integer("version").notNull().default(1),
    // Stamped when a brief is first issued. Non-null is the whole versioning
    // trigger: an edit after it copies the criteria forward under a new version.
    firstIssuedAt: timestamp("first_issued_at"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("assessment_brief_org_status_idx").on(
      table.organizationId,
      table.status,
    ),
  ],
);

// Rows rather than a JSON blob on the brief, because scoring joins on the
// criterion id. A row is never rewritten across versions: an edit to an issued
// brief inserts a whole new generation, so every reader must filter by
// `briefVersion` as well as `briefId`.
export const assessmentRubricCriterion = pgTable(
  "assessment_rubric_criterion",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    briefId: text("brief_id")
      .notNull()
      .references(() => assessmentBrief.id, { onDelete: "cascade" }),
    briefVersion: integer("brief_version").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    // Summing to whatever the company likes; shares are normalized at read time.
    weight: integer("weight").notNull(),
    position: integer("position").notNull(),
  },
  (table) => [
    uniqueIndex("assessment_rubric_criterion_brief_version_position_idx").on(
      table.briefId,
      table.briefVersion,
      table.position,
    ),
  ],
);

// An issued brief: one candidate, one lead, one workspace. Every milestone is a
// timestamp column rather than an event log, because the milestones are exactly
// what the company is allowed to see and a column per milestone keeps that
// visible set legible in the schema.
export const assessment = pgTable(
  "assessment",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    leadId: text("lead_id")
      .notNull()
      .references(() => lead.id, { onDelete: "cascade" }),
    // Denormalized so the candidate dashboard never joins through lead to find
    // its own assessments, and so a cascade from the profile is direct.
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    briefId: text("brief_id")
      .notNull()
      .references(() => assessmentBrief.id, { onDelete: "restrict" }),
    briefVersion: integer("brief_version").notNull(),
    status: assessmentStatusEnum("status").notNull().default("invited"),
    disclosureVersion: integer("disclosure_version"),
    dueAt: timestamp("due_at"),
    invitedAt: timestamp("invited_at").notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at"),
    startedAt: timestamp("started_at"),
    submittedAt: timestamp("submitted_at"),
    completedAt: timestamp("completed_at"),
    closedAt: timestamp("closed_at"),
    submissionPullRequestNumber: integer("submission_pull_request_number"),
    provisioningError: text("provisioning_error"),
    issuedByUserId: text("issued_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("assessment_org_status_idx").on(table.organizationId, table.status),
    index("assessment_candidate_idx").on(table.candidateProfileId),
    index("assessment_lead_idx").on(table.leadId),
    index("assessment_due_status_idx").on(table.status, table.dueAt),
  ],
);

// The repository provisioned in the company's account for one assessment.
// `githubRepoId` is the join key the webhook dispatcher uses to decide whether a
// delivery is one of ours.
export const assessmentRepository = pgTable("assessment_repository", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  assessmentId: text("assessment_id")
    .notNull()
    .unique()
    .references(() => assessment.id, { onDelete: "cascade" }),
  installationId: text("installation_id")
    .notNull()
    .references(() => githubAppInstallation.id, { onDelete: "restrict" }),
  githubRepoId: text("github_repo_id").notNull().unique(),
  fullName: text("full_name").notNull(),
  htmlUrl: text("html_url").notNull(),
  defaultBranch: text("default_branch").notNull(),
  candidateGithubLogin: text("candidate_github_login").notNull(),
  // The SHA the repository had before the candidate could push. Everything at or
  // before it is template, not work, and 07 excludes it by this line.
  baselineSha: text("baseline_sha"),
  status: assessmentRepositoryStatusEnum("status")
    .notNull()
    .default("provisioned"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});


// One row per commit reachable from a walked ref. Every commit is stored and
// marked rather than filtered at ingest, so a disputed metric can be shown
// exactly which commits it counted and which three flags excluded the rest.
export const assessmentCommit = pgTable(
  "assessment_commit",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentRepositoryId: text("assessment_repository_id")
      .notNull()
      .references(() => assessmentRepository.id, { onDelete: "cascade" }),
    sha: text("sha").notNull(),
    message: text("message").notNull(),
    authoredAt: timestamp("authored_at").notNull(),
    committedAt: timestamp("committed_at").notNull(),
    additions: integer("additions").notNull().default(0),
    deletions: integer("deletions").notNull().default(0),
    // Nullable because GitHub returns null when it times out computing this. A
    // real zero and an unknown must stay distinct or the size metrics misfire.
    changedFileCount: integer("changed_file_count"),
    // A commit whose author GitHub cannot link to the candidate's account reads
    // false, so a company pushing a fix never lands in the candidate's numbers.
    isCandidateAuthored: boolean("is_candidate_authored")
      .notNull()
      .default(false),
    // At or before the repository's baseline SHA: template, not work.
    isBaseline: boolean("is_baseline").notNull().default(false),
    // GitHub computes a merge commit's diff against its first parent, so counting
    // it double-counts the branch it merged.
    isMergeCommit: boolean("is_merge_commit").notNull().default(false),
  },
  (table) => [
    uniqueIndex("assessment_commit_repo_sha_idx").on(
      table.assessmentRepositoryId,
      table.sha,
    ),
    index("assessment_commit_repo_committed_at_idx").on(
      table.assessmentRepositoryId,
      table.committedAt,
    ),
  ],
);

// `githubUpdatedAt` is the staleness guard, not decoration: the reconcile runs
// outside the dispatcher's per-repository serialization, so an upsert only wins
// when it carries a version of the pull request at least as new as the stored one.
export const assessmentPullRequest = pgTable(
  "assessment_pull_request",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentRepositoryId: text("assessment_repository_id")
      .notNull()
      .references(() => assessmentRepository.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    state: pullRequestStateEnum("state").notNull(),
    isDraft: boolean("is_draft").notNull().default(false),
    headSha: text("head_sha").notNull(),
    headRef: text("head_ref").notNull(),
    additions: integer("additions").notNull().default(0),
    deletions: integer("deletions").notNull().default(0),
    changedFileCount: integer("changed_file_count").notNull().default(0),
    commitCount: integer("commit_count").notNull().default(0),
    openedAt: timestamp("opened_at").notNull(),
    mergedAt: timestamp("merged_at"),
    closedAt: timestamp("closed_at"),
    githubUpdatedAt: timestamp("github_updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("assessment_pull_request_repo_number_idx").on(
      table.assessmentRepositoryId,
      table.number,
    ),
  ],
);

// Reviews hang off the pull request rather than the repository so a deleted pull
// request takes its reviews with it, and so the dashboard fetches them in one join.
export const assessmentPullRequestReview = pgTable(
  "assessment_pull_request_review",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    pullRequestId: text("pull_request_id")
      .notNull()
      .references(() => assessmentPullRequest.id, { onDelete: "cascade" }),
    githubReviewId: text("github_review_id").notNull().unique(),
    reviewerLogin: text("reviewer_login").notNull(),
    state: pullRequestReviewStateEnum("state").notNull(),
    body: text("body"),
    submittedAt: timestamp("submitted_at").notNull(),
  },
  (table) => [
    index("assessment_pull_request_review_pr_idx").on(table.pullRequestId),
  ],
);

// Keyed on the repository rather than the pull request, because a check run
// names a head SHA and never a pull request number. The CI verdict resolves the
// latest run per check name at a pull request's head at read time.
export const assessmentCheckRun = pgTable(
  "assessment_check_run",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentRepositoryId: text("assessment_repository_id")
      .notNull()
      .references(() => assessmentRepository.id, { onDelete: "cascade" }),
    githubCheckRunId: text("github_check_run_id").notNull(),
    headSha: text("head_sha").notNull(),
    name: text("name").notNull(),
    status: checkRunStatusEnum("status").notNull(),
    // Null while the run is queued or in progress: GitHub states no conclusion
    // until it finishes, and a completed run without one is not a pass.
    conclusion: checkRunConclusionEnum("conclusion"),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    htmlUrl: text("html_url"),
  },
  (table) => [
    uniqueIndex("assessment_check_run_repo_run_idx").on(
      table.assessmentRepositoryId,
      table.githubCheckRunId,
    ),
    index("assessment_check_run_repo_head_sha_idx").on(
      table.assessmentRepositoryId,
      table.headSha,
    ),
  ],
);

// One row per reviewer per criterion, so two reviewers disagreeing stays visible
// rather than collapsing into an average nobody wrote. The criterion reference
// restricts on delete: a score whose criterion vanished cannot be read back.
export const assessmentHumanReview = pgTable(
  "assessment_human_review",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    reviewerUserId: text("reviewer_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    criterionId: text("criterion_id")
      .notNull()
      .references(() => assessmentRubricCriterion.id, { onDelete: "restrict" }),
    score: integer("score").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("assessment_human_review_assessment_reviewer_criterion_idx").on(
      table.assessmentId,
      table.reviewerUserId,
      table.criterionId,
    ),
    index("assessment_human_review_assessment_idx").on(table.assessmentId),
  ],
);

// /////////////////////////////////////////////
/* Resume ingestion tables */
// /////////////////////////////////////////////

// isActive starts false and is flipped only once a parse succeeds, so a failed
// upload never leaves a candidate with no live resume.
export const resume = pgTable(
  "resume",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    storageKey: text("storage_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    contentType: text("content_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    // Kept so a prompt improvement is a re-parse rather than a re-ingest, and so
    // downstream claim extraction can quote the source verbatim.
    extractedText: text("extracted_text"),
    // A column rather than a child table: a summary is single-valued, unordered,
    // and nothing references it, so a table for a 0-or-1 blob would be noise.
    summaryText: text("summary_text"),
    extractionMethod: resumeExtractionMethodEnum("extraction_method"),
    // The scores that chose the extraction path, so thresholds can be tuned
    // against real resumes instead of guessed at.
    extractionDiagnostics:
      jsonb("extraction_diagnostics").$type<ResumeTextDiagnostics>(),
    // The validated model output, so a failed persist re-runs the transaction
    // rather than a paid completion.
    parsedPayload: jsonb("parsed_payload").$type<ParsedResume>(),
    parseStatus: resumeParseStatusEnum("parse_status")
      .notNull()
      .default("pending"),
    parseError: text("parse_error"),
    // Mirrors github_account.sync_started_at: without it a run that died before
    // its failure handler is indistinguishable from one still in flight.
    parseStartedAt: timestamp("parse_started_at"),
    parsedAt: timestamp("parsed_at"),
    // Claim extraction has no status column of its own: these two are the only
    // signal that a candidate's claims are complete rather than partially written.
    claimsExtractedAt: timestamp("claims_extracted_at"),
    claimsExtractError: text("claims_extract_error"),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("resume_profile_active_idx").on(
      table.candidateProfileId,
      table.isActive,
    ),
    index("resume_profile_created_at_idx").on(
      table.candidateProfileId,
      table.createdAt,
    ),
    // One active resume per candidate, enforced here rather than in application
    // code so a race fails loudly instead of activating two.
    uniqueIndex("resume_profile_single_active_idx")
      .on(table.candidateProfileId)
      .where(sql`is_active`),
  ],
);

// Dates stay nullable: resumes say "Summer 2021" or nothing at all, and a
// notNull column would force the parser to invent ranges claims verify against.
export const resumeExperience = pgTable(
  "resume_experience",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    resumeId: text("resume_id")
      .notNull()
      .references(() => resume.id, { onDelete: "cascade" }),
    companyName: text("company_name").notNull(),
    title: text("title").notNull(),
    startedOn: timestamp("started_on"),
    endedOn: timestamp("ended_on"),
    isCurrent: boolean("is_current").notNull().default(false),
    // The candidate's own wording, unparaphrased — claim extraction reads the
    // specific technical nouns out of this text.
    description: text("description"),
    displayOrder: integer("display_order").notNull().default(0),
  },
  (table) => [index("resume_experience_resume_idx").on(table.resumeId)],
);

// normalizedName is what GitHub language names join against, so Golang, Go, and
// go collapse to one subject before verification compares them.
export const resumeSkill = pgTable(
  "resume_skill",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    resumeId: text("resume_id")
      .notNull()
      .references(() => resume.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull(),
  },
  (table) => [index("resume_skill_resume_idx").on(table.resumeId)],
);

export const resumeEducation = pgTable(
  "resume_education",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    resumeId: text("resume_id")
      .notNull()
      .references(() => resume.id, { onDelete: "cascade" }),
    institution: text("institution").notNull(),
    credential: text("credential"),
    fieldOfStudy: text("field_of_study"),
    startedOn: timestamp("started_on"),
    endedOn: timestamp("ended_on"),
  },
  (table) => [index("resume_education_resume_idx").on(table.resumeId)],
);

// A project is what the resume presents under a projects or portfolio heading —
// never a job. Claims and chunks deliberately ignore these rows for now.
export const resumeProject = pgTable(
  "resume_project",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    resumeId: text("resume_id")
      .notNull()
      .references(() => resume.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    // Stored exactly as printed: resumes write bare hosts, and normalizing here
    // would rewrite the candidate's own text rather than just linkify it.
    url: text("url"),
    startedOn: timestamp("started_on"),
    endedOn: timestamp("ended_on"),
    displayOrder: integer("display_order").notNull().default(0),
  },
  (table) => [index("resume_project_resume_idx").on(table.resumeId)],
);

export const resumeCertification = pgTable(
  "resume_certification",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    resumeId: text("resume_id")
      .notNull()
      .references(() => resume.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    issuer: text("issuer"),
    issuedOn: timestamp("issued_on"),
    credentialUrl: text("credential_url"),
    displayOrder: integer("display_order").notNull().default(0),
  },
  (table) => [index("resume_certification_resume_idx").on(table.resumeId)],
);

// No kind enum: deciding a link is "the GitHub one" is inference, which the
// parse prompt forbids everywhere else. A label and an address are enough.
export const resumeLink = pgTable(
  "resume_link",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    resumeId: text("resume_id")
      .notNull()
      .references(() => resume.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    url: text("url").notNull(),
    displayOrder: integer("display_order").notNull().default(0),
  },
  (table) => [index("resume_link_resume_idx").on(table.resumeId)],
);

// One in-progress revision of the active resume: the paid analysis and the
// edited draft, kept out of the resume row so an abandoned draft leaves no trace
// on the live document. draftPayload and analysis stay null until each is run.
export const resumeRevision = pgTable(
  "resume_revision",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    // The resume this revision started from; a newer upload supersedes it, and
    // the apply transaction rejects a draft whose source is no longer active.
    sourceResumeId: text("source_resume_id")
      .notNull()
      .references(() => resume.id, { onDelete: "cascade" }),
    status: resumeRevisionStatusEnum("status").notNull().default("draft"),
    analysis: jsonb("analysis").$type<ResumeRevisionAnalysis>(),
    analyzedAt: timestamp("analyzed_at"),
    draftPayload: jsonb("draft_payload").$type<ResumeRevisionDraft>(),
    draftPdfKey: text("draft_pdf_key"),
    appliedResumeId: text("applied_resume_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("resume_revision_candidate_idx").on(table.candidateProfileId),
    // One live draft per candidate: analysis and edits accumulate on a single
    // row, and applying or discarding it frees the slot for the next revision.
    uniqueIndex("resume_revision_single_draft_idx")
      .on(table.candidateProfileId)
      .where(sql`status = 'draft'`),
  ],
);

// /////////////////////////////////////////////
/* Claim tables */
// /////////////////////////////////////////////

// One atomic assertion decomposed out of resume prose. Identified by its content
// rather than by its row, so a re-parse that restates a claim keeps the row and
// the verdict already paid for.
export const profileClaim = pgTable(
  "profile_claim",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    // Provenance, and the resume whose liveness gates every write. Without it a
    // skills claim, which has no experience, belongs to no document at all.
    resumeId: text("resume_id")
      .notNull()
      .references(() => resume.id, { onDelete: "cascade" }),
    // Set null rather than cascade: re-parsing a resume deletes and re-inserts
    // every experience row, and a cascade destroyed the claims and their
    // verdicts before extraction had a chance to re-assert them.
    resumeExperienceId: text("resume_experience_id").references(
      () => resumeExperience.id,
      { onDelete: "set null" },
    ),
    claimType: claimTypeEnum("claim_type").notNull(),
    verifiability: claimVerifiabilityEnum("verifiability").notNull(),
    statement: text("statement").notNull(),
    subject: text("subject").notNull(),
    // Normalized by the same helper as resume_skill.normalized_name, so claims
    // and skills collapse Golang and Go to the same join key.
    normalizedSubject: text("normalized_subject").notNull(),
    assertedFrom: timestamp("asserted_from"),
    assertedUntil: timestamp("asserted_until"),
    // Without this an ongoing role and an undated one both read as null, and
    // verification would search the candidate's whole history for each.
    isCurrent: boolean("is_current").notNull().default(false),
    // The verbatim span the claim came from: what shows a candidate why the
    // system thinks they claimed something, and what to check on a bad verdict.
    sourceQuote: text("source_quote").notNull(),
    // sha256 over every field an evidence gatherer can read. The statement is
    // deliberately outside it: extraction pins no temperature, so identical
    // prose is not reproducible and including it would make reuse impossible.
    contentHash: text("content_hash").notNull(),
    // The extraction pass that last asserted this claim. Anything a finished
    // pass did not re-assert is what its closing sweep deletes.
    extractionRunId: text("extraction_run_id").notNull(),
    // Never touched by the upsert, so it means "when this exact content was
    // first asserted", which is the timestamp verdict staleness compares against.
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("profile_claim_candidate_idx").on(table.candidateProfileId),
    index("profile_claim_normalized_subject_idx").on(table.normalizedSubject),
    // The ON CONFLICT target, and the reason a restated claim is an update
    // rather than a new row with no verdict.
    uniqueIndex("profile_claim_content_idx").on(
      table.candidateProfileId,
      table.contentHash,
    ),
  ],
);

// One adjudicated verdict on one claim. Cascading off profile_claim means a
// verdict dies with the claim it judged and only then, so a re-parse that
// restates a claim keeps it. No row is written for a not_verifiable one.
export const claimEvidence = pgTable(
  "claim_evidence",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    profileClaimId: text("profile_claim_id")
      .notNull()
      .references(() => profileClaim.id, { onDelete: "cascade" }),
    verdict: claimVerdictEnum("verdict").notNull(),
    // Evidence strength, not verdict strength: an unsupported verdict at 0.9
    // says we are confident there was nothing to check against.
    confidence: real("confidence").notNull(),
    rationale: text("rationale").notNull(),
    // Exactly the facts the model was handed. Not redundant with the cited ids:
    // by the time a verdict is disputed the GitHub data behind it has moved, and
    // without this the judgement cannot be reproduced.
    evidenceSnapshot: jsonb("evidence_snapshot")
      .$type<ClaimEvidenceBundle>()
      .notNull(),
    citedRepositoryIds: text("cited_repository_ids")
      .array()
      .notNull()
      .default([]),
    citedCommitIds: text("cited_commit_ids").array().notNull().default([]),
    adjudicatedAt: timestamp("adjudicated_at").notNull().defaultNow(),
    evidenceVersion: integer("evidence_version").notNull(),
    // Rule-decided when the bundle held nothing citable, which makes every
    // verdict but `unsupported` unreachable and the completion pointless.
    verdictSource: claimVerdictSourceEnum("verdict_source")
      .notNull()
      .default(ClaimVerdictSource.Model),
    // Under dynamic routing, which model decided this is no longer inferable
    // from config: two adjudications a minute apart can be served differently.
    // Null when no model was asked at all.
    modelId: text("model_id"),
    // Nullable because OpenRouter's provider field is an extension rather than a
    // guarantee, and a placeholder would be a fabricated row in an audit table.
    providerSlug: text("provider_slug"),
  },
  (table) => [
    // Includes the version so a new adjudication generation can be built beside
    // the live one and cut over, rather than migrated into.
    uniqueIndex("claim_evidence_claim_version_idx").on(
      table.profileClaimId,
      table.evidenceVersion,
    ),
    index("claim_evidence_verdict_idx").on(table.verdict),
  ],
);

// /////////////////////////////////////////////
/* Chunk tables */
// /////////////////////////////////////////////

// One retrievable unit of a candidate's profile. sourceId deliberately carries no
// foreign key: it points at a different table per chunkType, which is what lets a
// new source join search without a schema change. The cost is that cascade
// cleanup is the rebuild service's job, not the database's.
export const profileChunk = pgTable(
  "profile_chunk",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    chunkType: chunkTypeEnum("chunk_type").notNull(),
    sourceId: text("source_id").notNull(),
    content: text("content").notNull(),
    // Set only where content is LLM-generated: the call is paid for before there
    // is content to compare, so the source set is hashed instead. Null elsewhere.
    sourceFingerprint: text("source_fingerprint"),
    // Null until embedded, which makes "needs embedding" a plain isNull query and
    // lets a failed embed retry without losing the text it was built from.
    embedding: vector("embedding", { dimensions: CHUNK_EMBEDDING_DIMENSIONS }),
    // Written with the vector, never before it: a model name on an unembedded row
    // would name the model the row was not embedded with.
    embeddingModel: text("embedding_model"),
    embeddingVersion: integer("embedding_version").notNull(),
    // Denormalized off the source row rather than joined: a filter that needs
    // three tables cannot be pushed into the approximate-nearest-neighbour scan.
    occurredAt: timestamp("occurred_at"),
    languages: text("languages").array().notNull().default([]),
    charCount: integer("char_count").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("profile_chunk_embedding_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops"),
    ),
    // The expression must stay byte-identical to the one retrieval queries with,
    // or Postgres ignores the index and sequentially scans every chunk.
    index("profile_chunk_content_fts_idx").using(
      "gin",
      sql`to_tsvector('english', ${table.content})`,
    ),
    index("profile_chunk_candidate_idx").on(table.candidateProfileId),
    // Includes the version so a new embedding generation can be built alongside
    // the live one and cut over, rather than migrated into.
    uniqueIndex("profile_chunk_source_idx").on(
      table.chunkType,
      table.sourceId,
      table.embeddingVersion,
    ),
  ],
);

// /////////////////////////////////////////////
/* Operations tables */
// /////////////////////////////////////////////

// Deliberately carries no subject id: query understanding, query embedding and
// candidate rerank have no candidate, and a column null on a third of rows is
// one nothing can be attributed from.
export const llmUsage = pgTable(
  "llm_usage",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    stage: llmCallStageEnum("stage").notNull(),
    // The model that served the call, never the constant that requested it:
    // under dynamic routing those differ, and attributing cost to the requested
    // slug attributes it to a name nothing was billed against.
    modelId: text("model_id").notNull(),
    providerSlug: text("provider_slug"),
    promptTokens: integer("prompt_tokens").notNull(),
    completionTokens: integer("completion_tokens").notNull(),
    // Null and zero are different answers: null is a vendor reporting no cache
    // accounting at all, zero is one reporting a miss. A stage re-sending a
    // byte-identical rubric must tell those apart before trusting the cache.
    cachedPromptTokens: integer("cached_prompt_tokens"),
    cacheWriteTokens: integer("cache_write_tokens"),
    // Nano-USD as an integer, because a float cannot sum money and micro-USD
    // rounds the cheapest stage toward zero. Null when the vendor reports no
    // cost, which is not the same fact as a free call.
    costNanoUsd: bigint("cost_nano_usd", { mode: "number" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("llm_usage_stage_created_idx").on(table.stage, table.createdAt),
  ],
);

// Provider-agnostic on purpose: every signed ingress logs here before anything
// processes, so the recovery sweep, the retention purge and the replay runbook
// are written once rather than once per provider.
export const webhookDelivery = pgTable(
  "webhook_delivery",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    provider: webhookProviderEnum("provider").notNull(),
    // Provider-supplied where one exists (GitHub's X-GitHub-Delivery); a hash of
    // the raw body where none does. Unique per provider.
    deliveryId: text("delivery_id").notNull(),
    // text, not an enum: GitHub adds events and actions without notice, and
    // rejecting an unknown delivery at the door loses it.
    event: text("event").notNull(),
    action: text("action"),
    // GitHub-only denormalizations, kept for the index and the eventual
    // per-repository concurrency key rather than re-read from the payload.
    installationId: text("installation_id"),
    repositoryGithubId: text("repository_github_id"),
    payload: jsonb("payload").$type<WebhookDeliveryPayload>().notNull(),
    status: webhookDeliveryStatusEnum("status").notNull().default("pending"),
    error: text("error"),
    receivedAt: timestamp("received_at").notNull().defaultNow(),
    processedAt: timestamp("processed_at"),
  },
  (table) => [
    uniqueIndex("webhook_delivery_provider_delivery_idx").on(
      table.provider,
      table.deliveryId,
    ),
    index("webhook_delivery_status_received_idx").on(
      table.status,
      table.receivedAt,
    ),
    index("webhook_delivery_repo_idx").on(table.repositoryGithubId),
  ],
);

// /////////////////////////////////////////////
/* Integration tables */
// /////////////////////////////////////////////

// Credentials are per workspace and sealed at rest, so a database dump is not a
// set of live Cal.com keys. Nothing here is ever returned to a client.
export const organizationIntegration = pgTable(
  "organization_integration",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: integrationProviderEnum("provider").notNull(),
    status: integrationStatusEnum("status")
      .notNull()
      .default("pending_verification"),
    // The path segment the provider posts to. Unguessable and per workspace, so
    // one Cal.com account serving two workspaces still resolves to the right one.
    endpointToken: text("endpoint_token")
      .notNull()
      .unique()
      .$defaultFn(() => crypto.randomUUID().replaceAll("-", "")),
    sealedApiKey: text("sealed_api_key").notNull(),
    sealedWebhookSecret: text("sealed_webhook_secret").notNull(),
    // Cal.com's docs type this as a number; the live v2 API returns a UUID
    // string. Null means the webhook was never provisioned, which is the
    // manual-setup fallback rather than an error state.
    providerWebhookId: text("provider_webhook_id").unique(),
    webhookProvisionedAt: timestamp("webhook_provisioned_at"),
    // A rotation is not atomic with deliveries already in flight, and Cal.com
    // never redelivers, so the outgoing secret stays valid for a short window.
    sealedPreviousWebhookSecret: text("sealed_previous_webhook_secret"),
    previousWebhookSecretExpiresAt: timestamp(
      "previous_webhook_secret_expires_at",
    ),
    // What the panel shows so an admin can tell which account is connected,
    // without any path that could return the key itself.
    externalAccountLabel: text("external_account_label"),
    lastVerifiedAt: timestamp("last_verified_at"),
    connectedByUserId: text("connected_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("organization_integration_org_provider_idx").on(
      table.organizationId,
      table.provider,
    ),
  ],
);

// A verified booking that named no lead. Kept rather than dropped because the
// alternative is a candidate who booked and a workspace that never finds out.
export const calUnmatchedBooking = pgTable(
  "cal_unmatched_booking",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    webhookDeliveryId: text("webhook_delivery_id").references(
      () => webhookDelivery.id,
      { onDelete: "set null" },
    ),
    externalBookingUid: text("external_booking_uid").notNull(),
    triggerEvent: text("trigger_event").notNull(),
    unmatchedReason: calUnmatchedReasonEnum("unmatched_reason").notNull(),
    attendeeName: text("attendee_name"),
    // Suggests a lead, never selects one: emails here are unverified and this
    // app allows linked accounts with different addresses.
    attendeeEmail: text("attendee_email"),
    startsAt: timestamp("starts_at").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    meetingUrl: text("meeting_url"),
    payload: jsonb("payload").$type<WebhookDeliveryPayload>().notNull(),
    resolvedCallId: text("resolved_call_id").references(() => call.id, {
      onDelete: "set null",
    }),
    resolvedByUserId: text("resolved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    receivedAt: timestamp("received_at").notNull().defaultNow(),
    dismissedAt: timestamp("dismissed_at"),
  },
  (table) => [
    index("cal_unmatched_booking_org_received_idx").on(
      table.organizationId,
      table.receivedAt,
    ),
    index("cal_unmatched_booking_uid_idx").on(table.externalBookingUid),
  ],
);
