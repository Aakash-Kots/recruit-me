import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  vector,
} from "drizzle-orm/pg-core";
import {
  ASSESSMENT_BRIEF_DEFAULT_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_DEFAULT_EXPECTED_HOURS,
  ASSESSMENT_FOLLOW_UP_DEFAULT_WINDOW_HOURS,
} from "@/lib/constants/assessments";
import { CHUNK_EMBEDDING_DIMENSIONS } from "@/lib/constants/chunks";
import { CandidateProfileOrigin } from "@/lib/enums/candidate-profile";
import { ClaimVerdictSource } from "@/lib/enums/claims";
import {
  CompanyDocumentStatus,
  CompanySourceStatus,
} from "@/lib/enums/company-context";
import {
  GithubImportBatchStatus,
  GithubImportItemStatus,
} from "@/lib/enums/imports";
import { PlatformRole } from "@/lib/enums/platform";
import { AgentCredentialStatus } from "@/lib/enums/workbench";
import type {
  AgentSpanDetail,
  AgentTranscriptEntry,
  AiCollaborationDigest,
  CaptureBodyRefs,
  CopilotActionInput,
  CopilotActionOutcome,
  CopilotActionPreview,
  CopilotMessagePayload,
  CompanySourceConfig,
  EvalRunEventPayload,
  FollowUpQuestionSnapshot,
  ParsedResume,
  ResumeRevisionDraft,
  RoleAssessmentFollowUpQuestion,
  RoleAssessmentSuccessCriterion,
  SessionEventPayload,
  SimulationConversationEvent,
  SimulationExercise,
  SourceSyncCursor,
  StoredCriterionVerdict,
  SubagentTypeCounts,
  SuccessCriterionSnapshot,
} from "@/lib/schemas";
import type {
  StoredEvalDimension,
  StoredEvalFinding,
} from "@/lib/types/assessment-evals";
import type { StampedRecordingGap } from "@/lib/types/assessment-recordings";
import type {
  CaptureAnnotationValue,
  CaptureEventPayload,
} from "@/lib/types/capture";
import type { ClaimEvidenceBundle } from "@/lib/types/claims";
import type { GithubGrantedPermissions } from "@/lib/types/github-app";
import type { ResumeTextDiagnostics } from "@/lib/types/resume";
import type { ResumeRevisionAnalysis } from "@/lib/types/resume-revision";
import type {
  SessionRecordPartCounts,
  StoredSessionRecord,
} from "@/lib/types/session-record";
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
  "classifier",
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

// Platform-wide, unlike organizationRoleEnum above, which is scoped to one
// workspace. Two values because the only admin surface is staff-only; a second
// surface with different risk is what would justify granularity.
export const platformRoleEnum = pgEnum("platform_role", ["member", "admin"]);

export const userPrimaryIntentEnum = pgEnum("user_primary_intent", [
  "hiring",
  "assessment",
]);

export const githubImportBatchStatusEnum = pgEnum(
  "github_import_batch_status",
  ["pending", "running", "completed", "failed"],
);

export const githubImportItemStatusEnum = pgEnum("github_import_item_status", [
  "pending",
  "running",
  "imported",
  "skipped",
  "failed",
]);

export const roleStatusEnum = pgEnum("role_status", ["open", "closed"]);

export const roleCategoryEnum = pgEnum("role_category", [
  "engineering",
  "design",
  "product",
  "data",
  "sales",
  "marketing",
  "operations",
  "customer_support",
  "people",
  "general",
]);

export const roleCandidateStatusEnum = pgEnum("role_candidate_status", [
  "active",
  "hired",
  "rejected",
  "withdrawn",
]);

export const roleCandidateSourceEnum = pgEnum("role_candidate_source", [
  "search",
  "manual",
  "copilot",
  "invite",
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
  "workbench_prompt_score",
  "workbench_reasoning_graph",
  "recruiter_assessment_chat",
  "claim_triage",
  "copilot",
  "assessment_eval",
  "company_document_transcription",
  "company_chunk_context",
  "company_context_rerank",
  "recording_observation",
  "simulation_call",
  "success_criteria_suggestion",
  "capture_annotation",
]);

export const copilotMessageRoleEnum = pgEnum("copilot_message_role", [
  "user",
  "assistant",
  "tool",
]);

export const copilotMessageStatusEnum = pgEnum("copilot_message_status", [
  "streaming",
  "completed",
  "failed",
]);

export const copilotActionKindEnum = pgEnum("copilot_action_kind", [
  "set_role_candidate_status",
  "add_role_candidate_note",
  "create_role",
  "shortlist_candidate",
  "issue_assessment",
  "update_role",
  "cancel_assessment",
  "complete_assessment",
  "add_role_assessment",
  "remove_role_assessment",
  "update_role_assessment",
  "set_role_assessment_status",
]);

export const copilotActionStatusEnum = pgEnum("copilot_action_status", [
  "pending",
  "confirmed",
  "dismissed",
  "failed",
]);

export const workspaceMcpToolCallStatusEnum = pgEnum(
  "workspace_mcp_tool_call_status",
  ["ok", "error", "rate_limited"],
);

export const githubAccountTypeEnum = pgEnum("github_account_type", [
  "user",
  "organization",
]);

export const githubInstallationStatusEnum = pgEnum(
  "github_installation_status",
  ["active", "suspended", "removed"],
);

export const roleAssessmentStatusEnum = pgEnum("role_assessment_status", [
  "draft",
  "active",
  "archived",
]);

export const assessmentStatusEnum = pgEnum("assessment_status", [
  "invited",
  "accepted",
  "ready",
  "in_progress",
  "submitted",
  "completed",
  "declined",
  "expired",
  "cancelled",
]);

export const assessmentInvitationResolutionEnum = pgEnum(
  "assessment_invitation_resolution",
  ["role_candidate", "email_user", "email_guest"],
);

export const assessmentRepositoryStatusEnum = pgEnum(
  "assessment_repository_status",
  ["provisioned", "collaborator_accepted", "frozen", "archived"],
);

export const assessmentEnvironmentEnum = pgEnum("assessment_environment", [
  "local",
  "workbench",
  "own_harness",
]);

export const assessmentKindEnum = pgEnum("assessment_kind", [
  "code",
  "simulation",
]);

export const assessmentFormatEnum = pgEnum("assessment_format", [
  "take_home",
  "timed",
]);

export const assessmentCollectionReasonEnum = pgEnum(
  "assessment_collection_reason",
  ["submitted", "time_expired"],
);

export const assessmentEvalEnum = pgEnum("assessment_eval", [
  "code",
  "ai_collaboration",
  "engineering_process",
]);

export const assessmentRecordingKindEnum = pgEnum("assessment_recording_kind", [
  "work_session",
  "follow_up",
]);

export const assessmentRecordingStatusEnum = pgEnum(
  "assessment_recording_status",
  ["recording", "ended"],
);

export const assessmentRecordingEndReasonEnum = pgEnum(
  "assessment_recording_end_reason",
  [
    "completed",
    "share_stopped",
    "device_lost",
    "page_closed",
    "upload_window_closed",
  ],
);

export const assessmentRecordingStreamEnum = pgEnum(
  "assessment_recording_stream",
  ["screen", "camera"],
);

export const assessmentRecordingSegmentStatusEnum = pgEnum(
  "assessment_recording_segment_status",
  ["pending", "uploaded"],
);

export const assessmentFollowUpStatusEnum = pgEnum(
  "assessment_follow_up_status",
  ["pending", "in_progress", "completed", "expired"],
);

export const assessmentEvalRunStatusEnum = pgEnum(
  "assessment_eval_run_status",
  [
    "pending",
    "running",
    "completed",
    "citation_failed",
    "failed",
    "skipped",
    "not_assessable",
  ],
);

export const assessmentEvalRunEventSourceEnum = pgEnum(
  "assessment_eval_run_event_source",
  ["server", "runner"],
);

export const assessmentEvalRunEventKindEnum = pgEnum(
  "assessment_eval_run_event_kind",
  [
    "claimed",
    "capacity_waiting",
    "sandbox_started",
    "scope_listed",
    "turn_started",
    "model_step",
    "tool_call",
    "model_retry",
    "step_cap_reached",
    "answer_checked",
    "answer_accepted",
    "finished",
  ],
);

export const aiCollaborationDigestScopeEnum = pgEnum(
  "ai_collaboration_digest_scope",
  ["window", "session"],
);

export const sandboxProviderEnum = pgEnum("sandbox_provider", ["e2b"]);

export const workbenchSandboxStatusEnum = pgEnum("workbench_sandbox_status", [
  "creating",
  "running",
  "paused",
  "terminated",
  "failed",
]);

export const sandboxTerminationReasonEnum = pgEnum(
  "sandbox_termination_reason",
  [
    "assessment_frozen",
    "assessment_closed",
    "provider_gone",
    "follow_up_closed",
  ],
);

export const sandboxPurposeEnum = pgEnum("sandbox_purpose", [
  "work",
  "follow_up",
]);

export const worktreeStatusEnum = pgEnum("worktree_status", [
  "active",
  "deleted",
]);

export const assessmentSessionEventKindEnum = pgEnum(
  "assessment_session_event_kind",
  [
    "sandbox_created",
    "sandbox_resumed",
    "sandbox_paused",
    "sandbox_terminated",
    "sandbox_booted",
    "terminal_command_executed",
    "branch_pushed",
    "agent_credential_connected",
    "agent_session_started",
    "agent_session_closed",
    "prompt_submitted",
    "agent_turn_completed",
    "agent_turn_interrupted",
    "agent_turn_failed",
    "agent_tool_used",
    "worktree_created",
    "worktree_deleted",
    "file_saved",
    "preview_port_opened",
    "preview_port_closed",
    "context_compacted",
    "agent_command_expanded",
    "agent_permission_requested",
    "agent_permission_denied",
    "agent_tool_batch_completed",
    "agent_notification",
    "agent_instructions_loaded",
    "agent_config_changed",
    "agent_model_switched",
    "agent_cwd_changed",
    "agent_task_created",
    "agent_task_completed",
    "workbench_opened",
    "workbench_heartbeat",
    "visibility_changed",
    "idle_started",
    "idle_ended",
    "panel_toggled",
    "terminal_toggled",
    "tab_switched",
    "worktree_switched",
    "file_opened",
    "diff_panel_dwell",
    "diff_file_viewed",
    "preview_opened",
  ],
);

export const sessionEventSourceEnum = pgEnum("session_event_source", [
  "browser",
  "daemon",
  "server",
  "harness",
]);

export const agentProviderEnum = pgEnum("agent_provider", [
  "claude_code",
  "copilot",
]);

export const codeEditOriginEnum = pgEnum("code_edit_origin", [
  "agent_tool",
  "agent_shell",
  "human",
]);

export const codeEditStatusEnum = pgEnum("code_edit_status", [
  "proposed",
  "applied",
  "modified",
  "rejected",
  "failed",
]);

export const agentCredentialStatusEnum = pgEnum("agent_credential_status", [
  "active",
  "revoked",
  "invalid",
]);

export const aiKeyProviderEnum = pgEnum("ai_key_provider", [
  "anthropic",
  "openai",
  "openrouter",
  "gemini",
]);

export const agentSessionStatusEnum = pgEnum("agent_session_status", [
  "idle",
  "running",
  "interrupted",
  "errored",
  "closed",
]);

export const agentMessageRoleEnum = pgEnum("agent_message_role", [
  "user",
  "assistant",
  "tool",
  "system",
]);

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

export const webhookProviderEnum = pgEnum("webhook_provider", ["github"]);

export const webhookDeliveryStatusEnum = pgEnum("webhook_delivery_status", [
  "pending",
  "processed",
  "ignored",
  "failed",
]);

export const companySourceKindEnum = pgEnum("company_source_kind", [
  "upload",
  "url",
]);

export const companySourceStatusEnum = pgEnum("company_source_status", [
  "idle",
  "syncing",
  "error",
  "reauth_required",
]);

export const companyDocumentStatusEnum = pgEnum("company_document_status", [
  "pending",
  "processing",
  "parsed",
  "failed",
  "indexing",
  "indexed",
]);

export const companyDocumentTypeEnum = pgEnum("company_document_type", [
  "handbook",
  "prd",
  "roadmap",
  "engineering_standards",
  "issue",
  "page",
  "blog",
  "repo_doc",
  "other",
]);

// TS twins of the simulation enums below live in `src/lib/enums/simulations.ts`.
export const simulationConversationPurposeEnum = pgEnum(
  "simulation_conversation_purpose",
  ["assessment", "preview"],
);

export const simulationModalityEnum = pgEnum("simulation_modality", ["voice"]);

export const simulationConversationStatusEnum = pgEnum(
  "simulation_conversation_status",
  ["pending", "live", "ended"],
);

export const simulationCallEndReasonEnum = pgEnum(
  "simulation_call_end_reason",
  [
    "candidate_hung_up",
    "caller_hung_up",
    "call_cap_reached",
    "time_expired",
    "connection_lost",
    "cancelled",
  ],
);

export const simulationVoiceProviderEnum = pgEnum("simulation_voice_provider", [
  "gemini_live",
]);

export const simulationSpeakerEnum = pgEnum("simulation_speaker", [
  "candidate",
  "persona",
]);

export const simulationConversationEventKindEnum = pgEnum(
  "simulation_conversation_event_kind",
  [
    "connected",
    "connection_dropped",
    "connection_resumed",
    "provider_reconnected",
    "note_injected",
    "tool_called",
    "mood_changed",
    "wrap_up_sent",
    "captions_toggled",
    "audio_output_declared",
    "ended",
  ],
);

export const simulationAudioOutputEnum = pgEnum("simulation_audio_output", [
  "headphones",
  "speakers",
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
  // Not declared to Better Auth as an additionalField, so it never rides in
  // session state and never goes stale; the default is what keeps the plugin's
  // signup insert valid without it knowing this column exists.
  platformRole: platformRoleEnum("platform_role")
    .notNull()
    .default(PlatformRole.Member),
  // Also kept off Better Auth for the same reason; null until the account
  // answers the /welcome picker or joins a workspace, which infers hiring.
  primaryIntent: userPrimaryIntentEnum("primary_intent"),
  onboardingTourDismissedAt: timestamp("onboarding_tour_dismissed_at"),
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
  // Pages take their workspace from the URL; only the OAuth flow uses this, to
  // carry the picker's choice into consentReferenceId. Cleared on every authorize.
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

// Indexed on identifier because invitation links are adopted and revoked by it.
export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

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

// The jwt plugin's signing keys; the OAuth provider signs workspace MCP access
// tokens with them and the MCP server verifies against the public half.
export const jwks = pgTable("jwks", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at"),
});

// Column names follow the oauth-provider plugin's models exactly: its adapter
// reads and writes these four tables by field name.
export const oauthClient = pgTable("oauth_client", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().unique(),
  clientSecret: text("client_secret"),
  disabled: boolean("disabled").default(false),
  skipConsent: boolean("skip_consent"),
  enableEndSession: boolean("enable_end_session"),
  scopes: text("scopes").array(),
  userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  name: text("name"),
  uri: text("uri"),
  icon: text("icon"),
  contacts: text("contacts").array(),
  tos: text("tos"),
  policy: text("policy"),
  softwareId: text("software_id"),
  softwareVersion: text("software_version"),
  softwareStatement: text("software_statement"),
  redirectUris: text("redirect_uris").array().notNull(),
  postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
  tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
  grantTypes: text("grant_types").array(),
  responseTypes: text("response_types").array(),
  public: boolean("public"),
  type: text("type"),
  referenceId: text("reference_id"),
  metadata: jsonb("metadata"),
});

// referenceId is the workspace a grant was made for, so a grant cannot outlive it.
export const oauthRefreshToken = pgTable(
  "oauth_refresh_token",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, {
      onDelete: "set null",
    }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id").references(() => organization.id, {
      onDelete: "cascade",
    }),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    revoked: timestamp("revoked"),
    scopes: text("scopes").array().notNull(),
  },
  (table) => [
    index("oauth_refresh_token_token_idx").on(table.token),
    index("oauth_refresh_token_grant_idx").on(
      table.clientId,
      table.userId,
      table.referenceId,
    ),
  ],
);

// Only minted without a `resource`; audience-bound MCP tokens are JWTs and never land here.
export const oauthAccessToken = pgTable(
  "oauth_access_token",
  {
    id: text("id").primaryKey(),
    token: text("token").unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, {
      onDelete: "set null",
    }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id").references(() => organization.id, {
      onDelete: "cascade",
    }),
    refreshId: text("refresh_id").references(() => oauthRefreshToken.id, {
      onDelete: "cascade",
    }),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    scopes: text("scopes").array().notNull(),
  },
  (table) => [
    index("oauth_access_token_grant_idx").on(
      table.clientId,
      table.userId,
      table.referenceId,
    ),
  ],
);

// One row per (client, user, workspace): the MCP server re-reads it on every
// request, so deleting it revokes a connection before its JWT expires.
export const oauthConsent = pgTable(
  "oauth_consent",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id").references(() => organization.id, {
      onDelete: "cascade",
    }),
    scopes: text("scopes").array().notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("oauth_consent_grant_idx").on(
      table.clientId,
      table.userId,
      table.referenceId,
    ),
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

// One agent credential per candidate per provider. Candidate-scoped, not
// assessment-scoped: the subscription is the person's and outlives any freeze.
export const candidateAgentCredential = pgTable(
  "candidate_agent_credential",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    provider: agentProviderEnum("provider").notNull(),
    // AES-256-GCM via src/server/lib/crypto/encrypt-secret.ts; nulled on revoke.
    encryptedToken: text("encrypted_token"),
    // Last 4 chars, for a "•••• 4a2f" display line. Never the token.
    tokenHint: text("token_hint"),
    status: agentCredentialStatusEnum("status")
      .notNull()
      .default(AgentCredentialStatus.Active),
    connectedAt: timestamp("connected_at").notNull().defaultNow(),
    lastVerifiedAt: timestamp("last_verified_at"),
    revokedAt: timestamp("revoked_at"),
    invalidatedAt: timestamp("invalidated_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("candidate_agent_credential_profile_provider_idx").on(
      table.candidateProfileId,
      table.provider,
    ),
  ],
);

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
  (table) => [index("organization_join_link_org_idx").on(table.organizationId)],
);

// A workspace's own model-provider keys, which candidates spend through the AI
// key proxy without ever seeing. At most one per provider; removing deletes it.
export const organizationAiKey = pgTable(
  "organization_ai_key",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: aiKeyProviderEnum("provider").notNull(),
    // AES-256-GCM via src/server/lib/crypto/encrypt-secret.ts.
    encryptedKey: text("encrypted_key").notNull(),
    // Last 4 chars, for a "•••• 4a2f" display line. Never the key.
    keyHint: text("key_hint").notNull(),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    lastVerifiedAt: timestamp("last_verified_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("organization_ai_key_org_provider_idx").on(
      table.organizationId,
      table.provider,
    ),
  ],
);

// /////////////////////////////////////////////
/* Role tables */
// /////////////////////////////////////////////

// The roles a workspace assesses for and the candidates it holds on each. Every
// table hangs off `organization`, so leaving a workspace takes its roles with it.
export const role = pgTable(
  "role",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    status: roleStatusEnum("status").notNull().default("open"),
    // Null only on rows that predate the column, until the category backfill runs.
    category: roleCategoryEnum("category"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [index("role_org_idx").on(table.organizationId)],
);

// organizationId is denormalized off role so every workspace-scoped read
// filters on the role candidate row itself rather than joining to prove ownership.
export const roleCandidate = pgTable(
  "role_candidate",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    roleId: text("role_id")
      .notNull()
      .references(() => role.id, { onDelete: "cascade" }),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    status: roleCandidateStatusEnum("status").notNull().default("active"),
    source: roleCandidateSourceEnum("source").notNull(),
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
    uniqueIndex("role_candidate_role_profile_idx").on(
      table.roleId,
      table.candidateProfileId,
    ),
    index("role_candidate_org_status_idx").on(
      table.organizationId,
      table.status,
    ),
    index("role_candidate_profile_idx").on(table.candidateProfileId),
  ],
);

// A shareable sign-in link for a guest a manager added by email. Only the hash
// is kept, so a lost link is replaced rather than re-shown. It stops minting
// sessions once the guest first signs in, so its holder can't sign in as them.
export const candidateInviteLink = pgTable(
  "candidate_invite_link",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    roleCandidateId: text("role_candidate_id")
      .notNull()
      .references(() => roleCandidate.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    revokedAt: timestamp("revoked_at"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("candidate_invite_link_role_candidate_idx").on(table.roleCandidateId),
  ],
);

// The assessments a role hosts: what candidates are asked to build plus how this
// role gives it out. Non-archived rows hold a `position` contiguous from 0,
// rewritten whole on every save, so it carries no unique index. Removing one
// that has attempts archives it instead, because attempts point at it.
export const roleAssessment = pgTable(
  "role_assessment",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    roleId: text("role_id")
      .notNull()
      .references(() => role.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    stackTags: text("stack_tags").array().notNull().default([]),
    // Validated against the installation when it is saved, so a typo fails at
    // authoring. GitHub can un-template or archive it afterwards, so
    // provisioning re-checks rather than trusting this column.
    templateRepositoryFullName: text("template_repository_full_name"),
    status: roleAssessmentStatusEnum("status").notNull().default("draft"),
    // Bumped on any content edit after the first issue; attempts pin it.
    version: integer("version").notNull().default(1),
    // Stamped when first issued. Non-null is the whole versioning trigger: a
    // content edit after it bumps the version.
    firstIssuedAt: timestamp("first_issued_at"),
    position: integer("position").notNull(),
    expectedHours: integer("expected_hours")
      .notNull()
      .default(ASSESSMENT_BRIEF_DEFAULT_EXPECTED_HOURS),
    deadlineDays: integer("deadline_days")
      .notNull()
      .default(ASSESSMENT_BRIEF_DEFAULT_DEADLINE_DAYS),
    // What the assessment is. Chosen at creation and never changed, because
    // every setting and snapshot hangs off it.
    kind: assessmentKindEnum("kind").notNull().default("code"),
    // Where the candidate writes code; a code assessment always has one and a
    // simulation never does.
    environment: assessmentEnvironmentEnum("environment"),
    // A simulation's exercises in the order the candidate meets them; null for
    // a code assessment. Content: an edit after the first issue bumps the version.
    exercises: jsonb("exercises").$type<SimulationExercise[]>(),
    // Take-home or timed. A timed assessment's `expectedHours` is derived from
    // its time limit and its `deadlineDays` is never read.
    format: assessmentFormatEnum("format").notNull().default("take_home"),
    // Working minutes from Start; required when timed, null for a take-home.
    timeLimitMinutes: integer("time_limit_minutes"),
    // Hours after accepting by which a timed assessment must be started; null
    // means the invitation expiry is the limit.
    startWindowHours: integer("start_window_hours"),
    // Every eval on by default, including ones whose pipeline has not shipped. Read at
    // insert time: a literal naming a just-added enum value fails inside its migration.
    enabledEvals: assessmentEvalEnum("enabled_evals")
      .array()
      .notNull()
      .default(sql`enum_range(null::assessment_eval)`),
    // Providers the candidate may call through the AI key proxy on the
    // workspace's keys, sharing one budget in whole US dollars.
    aiKeyProviders: aiKeyProviderEnum("ai_key_providers")
      .array()
      .notNull()
      .default([]),
    aiBudgetUsd: integer("ai_budget_usd"),
    // Whether a submitted attempt is followed by a recorded interview.
    followUpEnabled: boolean("follow_up_enabled").notNull().default(false),
    // Hours after submitting within which the follow-up must be recorded.
    followUpWindowHours: integer("follow_up_window_hours")
      .notNull()
      .default(ASSESSMENT_FOLLOW_UP_DEFAULT_WINDOW_HOURS),
    // Ordered follow-up questions, kept while the toggle is off so switching it
    // back on restores them. Content: an edit after the first issue bumps the
    // version.
    followUpQuestions: jsonb("follow_up_questions")
      .$type<RoleAssessmentFollowUpQuestion[]>()
      .notNull()
      .default([]),
    // Ordered outcomes a good submission delivers; a code assessment's only.
    // Content: an edit after the first issue bumps the version.
    successCriteria: jsonb("success_criteria")
      .$type<RoleAssessmentSuccessCriterion[]>()
      .notNull()
      .default([]),
    // SHA-256 of the exercise a recruiter last Test-called, so the readiness
    // checklist can tell whether the scenario changed since anyone heard it.
    exercisesLastTestedHash: text("exercises_last_tested_hash"),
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
    index("role_assessment_role_status_idx").on(table.roleId, table.status),
    index("role_assessment_org_status_idx").on(
      table.organizationId,
      table.status,
    ),
    check(
      "role_assessment_timed_time_limit_check",
      sql`${table.format} <> 'timed' or ${table.timeLimitMinutes} is not null`,
    ),
    check(
      "role_assessment_ai_budget_check",
      sql`cardinality(${table.aiKeyProviders}) = 0 or ${table.aiBudgetUsd} is not null`,
    ),
    check(
      "role_assessment_kind_environment_check",
      sql`(${table.kind} = 'code') = (${table.environment} is not null)`,
    ),
    check(
      "role_assessment_kind_exercises_check",
      sql`(${table.kind} = 'simulation') = (${table.exercises} is not null)`,
    ),
    check(
      "role_assessment_simulation_timed_check",
      sql`${table.kind} <> 'simulation' or ${table.format} = 'timed'`,
    ),
  ],
);

export const roleCandidateNote = pgTable(
  "role_candidate_note",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    roleCandidateId: text("role_candidate_id")
      .notNull()
      .references(() => roleCandidate.id, { onDelete: "cascade" }),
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
  (table) => [
    index("role_candidate_note_role_candidate_idx").on(table.roleCandidateId),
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
    syncStatus: githubSyncStatusEnum("sync_status")
      .notNull()
      .default("pending"),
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
    candidateCommitCount: integer("candidate_commit_count")
      .notNull()
      .default(0),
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

// One candidate's attempt at a role's assessment: one candidate, one role candidate, one
// workspace. Every milestone is a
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
    roleCandidateId: text("role_candidate_id")
      .notNull()
      .references(() => roleCandidate.id, { onDelete: "cascade" }),
    // Denormalized so the candidate dashboard never joins through role candidate to find
    // its own assessments, and so a cascade from the profile is direct.
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    // The role assessment this attempt was issued from.
    roleAssessmentId: text("role_assessment_id")
      .notNull()
      .references(() => roleAssessment.id, { onDelete: "restrict" }),
    // The role assessment's version when issued: later edits bump it.
    roleAssessmentVersion: integer("role_assessment_version").notNull(),
    status: assessmentStatusEnum("status").notNull().default("invited"),
    // Pinned from the role assessment at issue: its settings can change
    // afterwards, an attempt already sent cannot. Null for a simulation.
    kind: assessmentKindEnum("kind").notNull().default("code"),
    environment: assessmentEnvironmentEnum("environment"),
    // Pinned at issue with an id minted per exercise, so runtime rows never
    // point at an array index; null for a code assessment.
    exercises: jsonb("exercises").$type<SimulationExercise[]>(),
    // Pinned from the role assessment at issue, with the time limit and start window.
    format: assessmentFormatEnum("format").notNull().default("take_home"),
    timeLimitMinutes: integer("time_limit_minutes"),
    startWindowHours: integer("start_window_hours"),
    // Pinned from the role assessment at issue, like environment. The all-evals default
    // is what lets assessments issued before the toggle existed be evaluated.
    evals: assessmentEvalEnum("evals")
      .array()
      .notNull()
      .default(sql`enum_range(null::assessment_eval)`),
    // Pinned at issue with ids minted per question; null means this attempt
    // has no follow-up. Answers reference the ids.
    followUpQuestions: jsonb(
      "follow_up_questions",
    ).$type<FollowUpQuestionSnapshot>(),
    followUpWindowHours: integer("follow_up_window_hours"),
    // Pinned at issue with ids `C1…Cn`, so a later edit never changes what an
    // in-flight attempt is graded on. Null means none were set, or a simulation.
    successCriteria:
      jsonb("success_criteria").$type<SuccessCriterionSnapshot>(),
    // Pinned from the role assessment at issue. Spend accrues per proxied
    // request in nano-USD and is checked against the budget before each one.
    aiKeyProviders: aiKeyProviderEnum("ai_key_providers")
      .array()
      .notNull()
      .default([]),
    aiBudgetUsd: integer("ai_budget_usd"),
    aiSpentNanoUsd: bigint("ai_spent_nano_usd", { mode: "number" })
      .notNull()
      .default(0),
    disclosureVersion: integer("disclosure_version"),
    // Stamped at accept when a follow-up is pinned: the follow-up disclosure the
    // candidate was shown alongside the environment one.
    followUpDisclosureVersion: integer("follow_up_disclosure_version"),
    // Pinned at issue: true for every timed attempt, false for a take-home. A
    // timed attempt issued while recording was an opt-out setting keeps its false.
    screenRecordingRequired: boolean("screen_recording_required")
      .notNull()
      .default(false),
    // Stamped together at accept when the attempt records: which consent copy
    // the candidate agreed to, and when.
    recordingConsentVersion: integer("recording_consent_version"),
    recordingConsentedAt: timestamp("recording_consented_at"),
    // A timed assessment has none until the candidate presses Start.
    dueAt: timestamp("due_at"),
    // Stamped when a timed assessment is accepted: the last moment to press Start.
    startBy: timestamp("start_by"),
    invitedAt: timestamp("invited_at").notNull().defaultNow(),
    acceptedAt: timestamp("accepted_at"),
    startedAt: timestamp("started_at"),
    submittedAt: timestamp("submitted_at"),
    completedAt: timestamp("completed_at"),
    closedAt: timestamp("closed_at"),
    submissionHeadSha: text("submission_head_sha"),
    // Who collected the work: the candidate, or the deadline job. Null on rows
    // submitted before collection was recorded, which read as a submit.
    collectionReason: assessmentCollectionReasonEnum("collection_reason"),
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
    index("assessment_role_candidate_idx").on(table.roleCandidateId),
    index("assessment_role_assessment_idx").on(table.roleAssessmentId),
    index("assessment_due_status_idx").on(table.status, table.dueAt),
    // One open attempt per candidate at each role assessment; a closed one
    // frees the slot, so retakes stay possible.
    uniqueIndex("assessment_open_role_assessment_candidate_idx")
      .on(table.candidateProfileId, table.roleAssessmentId)
      .where(
        sql`status not in ('completed', 'declined', 'expired', 'cancelled')`,
      ),
    // Never names a status added in a later migration: drizzle applies every
    // pending migration in one transaction, and Postgres refuses a new enum
    // value used in the transaction that adds it. An accepted timed row has no
    // due date until Start, and any other status (a later `ready`) is admitted.
    check(
      "assessment_open_due_at_check",
      sql`(${table.status} <> 'in_progress' or ${table.dueAt} is not null) and (${table.status} <> 'accepted' or ${table.format} = 'timed' or ${table.dueAt} is not null)`,
    ),
    check(
      "assessment_timed_time_limit_check",
      sql`${table.format} <> 'timed' or ${table.timeLimitMinutes} is not null`,
    ),
    check(
      "assessment_timed_start_by_check",
      sql`${table.format} <> 'timed' or ${table.acceptedAt} is null or ${table.startBy} is not null`,
    ),
    check(
      "assessment_follow_up_pinned_check",
      sql`(${table.followUpQuestions} is null) = (${table.followUpWindowHours} is null)`,
    ),
    check(
      "assessment_screen_recording_timed_check",
      sql`${table.format} = 'timed' or ${table.screenRecordingRequired} = false`,
    ),
    check(
      "assessment_recording_consent_pinned_check",
      sql`(${table.recordingConsentVersion} is null) = (${table.recordingConsentedAt} is null)`,
    ),
    check(
      "assessment_kind_environment_check",
      sql`(${table.kind} = 'code') = (${table.environment} is not null)`,
    ),
    check(
      "assessment_kind_exercises_check",
      sql`(${table.kind} = 'simulation') = (${table.exercises} is not null)`,
    ),
    check(
      "assessment_simulation_timed_check",
      sql`${table.kind} <> 'simulation' or ${table.format} = 'timed'`,
    ),
  ],
);

// Facts about how an assessment was offered, one row per assessment. No status:
// an invitation is open exactly when its assessment is invited and unexpired.
export const assessmentInvitation = pgTable("assessment_invitation", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  assessmentId: text("assessment_id")
    .notNull()
    .unique()
    .references(() => assessment.id, { onDelete: "cascade" }),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  // Normalised (trimmed, lowercased): Better Auth lowercases on every lookup.
  recipientEmail: text("recipient_email").notNull(),
  resolution: assessmentInvitationResolutionEnum("resolution").notNull(),
  // The sender's IANA zone; every deadline is rounded to the hour in it.
  timeZone: text("time_zone").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  // The verification identifier of the one live magic link, so a resend or a
  // transition out of invited can delete it.
  currentLinkIdentifier: text("current_link_identifier"),
  sendCount: integer("send_count").notNull().default(0),
  firstSentAt: timestamp("first_sent_at"),
  lastSentAt: timestamp("last_sent_at"),
  // Stamped when the candidate page loads, not on the link click, so mail
  // scanners that prefetch links never count as opens.
  firstOpenedAt: timestamp("first_opened_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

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
  // The commit provisioning wrote the capture settings in, for an own-harness
  // repository; null elsewhere, and null marks a pre-committed-capture repository.
  captureSettingsSha: text("capture_settings_sha"),
  captureSettingsVersion: integer("capture_settings_version"),
  // The latest post-baseline commit that touched a capture config path, if any.
  captureConfigModifiedAt: timestamp("capture_config_modified_at"),
  captureConfigModifiedSha: text("capture_config_modified_sha"),
  status: assessmentRepositoryStatusEnum("status")
    .notNull()
    .default("provisioned"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

// One row per cloud sandbox a workbench assessment has had. Terminating never
// deletes: the row is the history of where the work happened.
export const assessmentSandbox = pgTable(
  "assessment_sandbox",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    provider: sandboxProviderEnum("provider").notNull(),
    // A follow-up box is a second, agent-free sandbox pinned to the submitted
    // commit; it lives beside the work sandbox rather than replacing it.
    purpose: sandboxPurposeEnum("purpose").notNull().default("work"),
    // Null in the brief `creating` window before the provider hands one back.
    providerSandboxId: text("provider_sandbox_id"),
    status: workbenchSandboxStatusEnum("status").notNull().default("creating"),
    // Refreshed on resume: the provider may hand back a new host.
    daemonUrl: text("daemon_url"),
    // sha256 hex of the per-sandbox daemon token; the plaintext is only injected.
    daemonTokenHash: text("daemon_token_hash"),
    daemonVersion: text("daemon_version"),
    lastActiveAt: timestamp("last_active_at").notNull().defaultNow(),
    pausedAt: timestamp("paused_at"),
    terminatedAt: timestamp("terminated_at"),
    terminationReason: sandboxTerminationReasonEnum("termination_reason"),
    failureReason: text("failure_reason"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    // At most one live sandbox per assessment and purpose, enforced here so two
    // tabs racing each other fail loudly instead of both provisioning a box.
    uniqueIndex("assessment_sandbox_live_idx")
      .on(table.assessmentId, table.purpose)
      .where(sql`status in ('creating', 'running', 'paused')`),
    // The idle-pause cron scans this.
    index("assessment_sandbox_status_active_idx").on(
      table.status,
      table.lastActiveAt,
    ),
  ],
);

// Postgres holds the worktree record and the daemon materializes it from
// /bootstrap, so a resumed sandbox rebuilds the same set it was paused with.
export const assessmentWorktree = pgTable(
  "assessment_worktree",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    branchName: text("branch_name").notNull(),
    path: text("path").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    status: worktreeStatusEnum("status").notNull().default("active"),
    // The commit the branch was cut from; null until the repository has a baseline.
    createdFromSha: text("created_from_sha"),
    // Only a harness worktree reports these, from the candidate's own git.
    baseBranchName: text("base_branch_name"),
    mergeBaseSha: text("merge_base_sha"),
    headSha: text("head_sha"),
    // sha256(git-common-dir | toplevel), hashed on device; null for workbench rows
    // and for a harness row no working-tree snapshot has named yet.
    gitWorktreeKey: text("git_worktree_key"),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    // The slug is the branch and the directory name, so it has to be unique per
    // assessment whatever the row's status says.
    uniqueIndex("assessment_worktree_slug_idx").on(
      table.assessmentId,
      table.slug,
    ),
    // Two shells in one clone share a key and collapse to one row; a linked
    // worktree or a second clone does not.
    uniqueIndex("assessment_worktree_git_key_idx")
      .on(table.assessmentId, table.gitWorktreeKey)
      .where(sql`git_worktree_key is not null`),
  ],
);

// Append-only: rows are never updated, so there is no updatedAt, and
// receivedAt (server clock) is the creation time, as on webhook_delivery.
export const assessmentSessionEvent = pgTable(
  "assessment_session_event",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    sandboxId: text("sandbox_id").references(() => assessmentSandbox.id, {
      onDelete: "set null",
    }),
    worktreeId: text("worktree_id").references(() => assessmentWorktree.id, {
      onDelete: "set null",
    }),
    agentSessionId: text("agent_session_id").references(
      () => assessmentAgentSession.id,
      { onDelete: "set null" },
    ),
    kind: assessmentSessionEventKindEnum("kind").notNull(),
    source: sessionEventSourceEnum("source").notNull(),
    payload: jsonb("payload").$type<SessionEventPayload>().notNull(),
    clientEventId: text("client_event_id").notNull(),
    occurredAt: timestamp("occurred_at").notNull(),
    receivedAt: timestamp("received_at").notNull().defaultNow(),
  },
  (table) => [
    // What makes every retry safe: an emitter resends the same ids, and a
    // replayed event matches this and is counted as a duplicate.
    uniqueIndex("assessment_session_event_client_event_idx").on(
      table.assessmentId,
      table.clientEventId,
    ),
    index("assessment_session_event_occurred_idx").on(
      table.assessmentId,
      table.occurredAt,
    ),
    index("assessment_session_event_kind_occurred_idx").on(
      table.assessmentId,
      table.kind,
      table.occurredAt,
    ),
  ],
);

// One Claude Agent SDK conversation, bound to one worktree and shown as one tab.
// assessmentId is denormalized so the loaders and 09's rollups never join through
// the worktree.
export const assessmentAgentSession = pgTable(
  "assessment_agent_session",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    worktreeId: text("worktree_id")
      .notNull()
      .references(() => assessmentWorktree.id, { onDelete: "cascade" }),
    provider: agentProviderEnum("provider").notNull(),
    providerSessionId: text("provider_session_id"),
    // A harness sub-agent shares its parent's provider session id and is told
    // apart by agent_id; top-level sessions leave all four null.
    agentId: text("agent_id"),
    agentType: text("agent_type"),
    parentAgentSessionId: text("parent_agent_session_id").references(
      (): AnyPgColumn => assessmentAgentSession.id,
      { onDelete: "set null" },
    ),
    parentToolUseId: text("parent_tool_use_id"),
    // Free text rather than enums: Claude Code adds models, modes and effort
    // levels faster than a migration could follow.
    model: text("model"),
    permissionMode: text("permission_mode"),
    effortLevel: text("effort_level"),
    title: text("title").notNull(),
    status: agentSessionStatusEnum("status").notNull().default("idle"),
    turnCount: integer("turn_count").notNull().default(0),
    inputTokens: bigint("input_tokens", { mode: "number" })
      .notNull()
      .default(0),
    outputTokens: bigint("output_tokens", { mode: "number" })
      .notNull()
      .default(0),
    // An SDK-side estimate in nano-dollars, reported even on a subscription; never billed.
    reportedCostNanoUsd: bigint("reported_cost_nano_usd", { mode: "number" })
      .notNull()
      .default(0),
    // Only a sub-agent's Agent tool result reports these, so they stay null elsewhere.
    cacheReadTokens: bigint("cache_read_tokens", { mode: "number" }),
    cacheCreationTokens: bigint("cache_creation_tokens", { mode: "number" }),
    totalDurationMs: bigint("total_duration_ms", { mode: "number" }),
    lastMessageAt: timestamp("last_message_at"),
    closedAt: timestamp("closed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("assessment_agent_session_assessment_status_idx").on(
      table.assessmentId,
      table.status,
    ),
    index("assessment_agent_session_worktree_idx").on(table.worktreeId),
    // Harness sessions upsert by provider session id plus agent id, coalesced so
    // the top-level session (null agent id) is unique too; workbench rows are null.
    uniqueIndex("assessment_agent_session_provider_session_idx")
      .on(
        table.assessmentId,
        table.providerSessionId,
        sql`coalesce(${table.agentId}, '')`,
      )
      .where(sql`provider_session_id is not null`),
    index("assessment_agent_session_parent_idx").on(table.parentAgentSessionId),
  ],
);

// Append-only transcript rows, keyed by a per-session ordinal the unique index
// makes idempotent, so a replayed telemetry batch conflicts instead of doubling.
export const assessmentAgentMessage = pgTable(
  "assessment_agent_message",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    agentSessionId: text("agent_session_id")
      .notNull()
      .references(() => assessmentAgentSession.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    role: agentMessageRoleEnum("role").notNull(),
    payload: jsonb("payload").$type<AgentTranscriptEntry>().notNull(),
    occurredAt: timestamp("occurred_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("assessment_agent_message_session_ordinal_idx").on(
      table.agentSessionId,
      table.ordinal,
    ),
  ],
);

// One row per file an agent edit touched, updated in place as the edit moves from
// proposed to its outcome and never deleted, since commit attribution cites rows by id.
export const assessmentCodeEdit = pgTable(
  "assessment_code_edit",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    worktreeId: text("worktree_id")
      .notNull()
      .references(() => assessmentWorktree.id, { onDelete: "cascade" }),
    // Null for a human or shell edit no single agent session produced.
    agentSessionId: text("agent_session_id").references(
      () => assessmentAgentSession.id,
      { onDelete: "set null" },
    ),
    provider: agentProviderEnum("provider"),
    origin: codeEditOriginEnum("origin").notNull(),
    status: codeEditStatusEnum("status").notNull(),
    // Derived from the session and tool use, so a redelivered hook finds its row.
    clientEditId: text("client_edit_id").notNull(),
    toolUseId: text("tool_use_id"),
    promptId: text("prompt_id"),
    toolName: text("tool_name"),
    // Relative to the session's working directory, which is the repository root.
    path: text("path").notNull(),
    proposedAt: timestamp("proposed_at"),
    resolvedAt: timestamp("resolved_at"),
    // Null when the file was new, withheld as sensitive, or its content unreported.
    beforeSha256: text("before_sha256"),
    afterSha256: text("after_sha256"),
    // What landed on disk; on a modified row, proposed_patch keeps what the agent
    // asked for before the candidate changed it.
    patch: text("patch").notNull().default(""),
    proposedPatch: text("proposed_patch"),
    patchTruncated: boolean("patch_truncated").notNull().default(false),
    linesAdded: integer("lines_added").notNull().default(0),
    linesRemoved: integer("lines_removed").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("assessment_code_edit_client_idx").on(
      table.assessmentId,
      table.clientEditId,
    ),
    index("assessment_code_edit_path_idx").on(table.assessmentId, table.path),
    // Serves the turn-end sweep of a session's still-proposed edits.
    index("assessment_code_edit_session_status_idx").on(
      table.agentSessionId,
      table.status,
    ),
  ],
);

// One row per assessment, rolled up from every capture source (harness, editor,
// browser, git) and fully recomputed on every rollup rather than incremented.
// Rates and medians are nullable: an empty denominator is "no data", not "did it badly".
export const assessmentActivityMetrics = pgTable(
  "assessment_activity_metrics",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .unique()
      .references(() => assessment.id, { onDelete: "cascade" }),
    promptCount: integer("prompt_count").notNull().default(0),
    medianPromptGapMs: bigint("median_prompt_gap_ms", { mode: "number" }),
    medianPromptChars: integer("median_prompt_chars"),
    // Nullable: browser-derived, so null (not zero) when no browser reported,
    // as with an own-harness assessment that never had a sandbox tab.
    activeMs: bigint("active_ms", { mode: "number" }),
    idleMs: bigint("idle_ms", { mode: "number" }),
    agentTurnCount: integer("agent_turn_count").notNull().default(0),
    interruptCount: integer("interrupt_count").notNull().default(0),
    failedTurnCount: integer("failed_turn_count").notNull().default(0),
    toolUseCount: integer("tool_use_count").notNull().default(0),
    manualSaveCount: integer("manual_save_count").notNull().default(0),
    manualLinesChanged: integer("manual_lines_changed").notNull().default(0),
    terminalCommandCount: integer("terminal_command_count")
      .notNull()
      .default(0),
    // Nullable for the same reason as active_ms: diff dwell is a browser signal.
    diffReviewMs: bigint("diff_review_ms", { mode: "number" }),
    diffReviewCount: integer("diff_review_count"),
    reviewAfterTurnRate: numeric("review_after_turn_rate", {
      precision: 5,
      scale: 4,
      mode: "number",
    }),
    worktreeCount: integer("worktree_count").notNull().default(0),
    sessionCount: integer("session_count").notNull().default(0),
    // Nullable: harness-derived and only disclosed from V5, so null (not zero)
    // when no harness reported or the candidate accepted an earlier disclosure.
    subagentCount: integer("subagent_count"),
    subagentToolCallCount: integer("subagent_tool_call_count"),
    subagentTypeCounts: jsonb(
      "subagent_type_counts",
    ).$type<SubagentTypeCounts>(),
    permissionPromptCount: integer("permission_prompt_count"),
    compactionCount: integer("compaction_count"),
    planModePromptCount: integer("plan_mode_prompt_count"),
    // Nullable like the V5 counts above, but only disclosed from V6.
    rejectedEditCount: integer("rejected_edit_count"),
    modifiedEditCount: integer("modified_edit_count"),
    workbenchCommitShare: numeric("workbench_commit_share", {
      precision: 5,
      scale: 4,
      mode: "number",
    }),
    firstActivityAt: timestamp("first_activity_at"),
    lastActivityAt: timestamp("last_activity_at"),
    // The max receivedAt folded into this recompute: the watermark a later
    // rollup can compare against to know it has seen at least this much.
    computedThroughReceivedAt: timestamp("computed_through_received_at"),
    computedAt: timestamp("computed_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
);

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
    // Pushed at or after a timed assessment's deadline, judged by the server's
    // receipt of the push; written once, on first sighting.
    afterDeadline: boolean("after_deadline").notNull().default(false),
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

// One row per eval per submitted head. A re-run resets the row and bumps
// `attempt` rather than inserting, so only the latest attempt is kept and every
// late write is guarded on the attempt it belongs to.
export const assessmentEvalRun = pgTable(
  "assessment_eval_run",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    eval: assessmentEvalEnum("eval").notNull(),
    headSha: text("head_sha").notNull(),
    // The merge base actually diffed, which need not be the stored baseline.
    baseSha: text("base_sha"),
    status: assessmentEvalRunStatusEnum("status").notNull(),
    attempt: integer("attempt").notNull().default(1),
    promptVersion: integer("prompt_version"),
    // What served the judgement, never the requested constant.
    modelId: text("model_id"),
    providerSlug: text("provider_slug"),
    // 1–5, set only on a completed run.
    level: integer("level"),
    // The model's summary, or the fixed sentence of a settled run.
    summary: text("summary"),
    dimensions: jsonb("dimensions").$type<StoredEvalDimension[]>(),
    strengths: jsonb("strengths").$type<StoredEvalFinding[]>(),
    concerns: jsonb("concerns").$type<StoredEvalFinding[]>(),
    // One verdict per pinned success criterion, in pinned order; a Code run's only.
    criteria: jsonb("criteria").$type<StoredCriterionVerdict[]>(),
    wasTruncated: boolean("was_truncated").notNull().default(false),
    unreviewedPaths: text("unreviewed_paths").array().notNull().default([]),
    error: text("error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    /** sha256 hex of the run-scoped model-proxy token; set only while the run is running. */
    tokenHash: text("token_hash"),
    /** Model spend so far on this attempt, in nano-USD, written by the proxy. */
    costNanoUsd: bigint("cost_nano_usd", { mode: "number" })
      .notNull()
      .default(0),
    /** The E2B sandbox this run's review is (or was) running in; shared across a batch. */
    providerSandboxId: text("provider_sandbox_id"),
  },
  (table) => [
    // The idempotency key: a replayed or re-sent orchestration inserts nothing.
    uniqueIndex("assessment_eval_run_assessment_eval_head_uq").on(
      table.assessmentId,
      table.eval,
      table.headSha,
    ),
    index("assessment_eval_run_assessment_idx").on(table.assessmentId),
    index("assessment_eval_run_eval_status_idx").on(table.eval, table.status),
    // The model proxy's lookup; Postgres allows many NULLs under a unique index.
    uniqueIndex("assessment_eval_run_token_hash_uq").on(table.tokenHash),
  ],
);

// An agentic run's progress log, read by the org dashboard's live stream. Keyed
// per attempt so a re-run starts clean, and deduped so a replayed Inngest step or
// a resent reviewer batch stores nothing twice.
export const assessmentEvalRunEvent = pgTable(
  "assessment_eval_run_event",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    runId: text("run_id")
      .notNull()
      .references(() => assessmentEvalRun.id, { onDelete: "cascade" }),
    attempt: integer("attempt").notNull(),
    source: assessmentEvalRunEventSourceEnum("source").notNull(),
    kind: assessmentEvalRunEventKindEnum("kind").notNull(),
    // `runner:<seq>` or `server:<step>`.
    dedupeKey: text("dedupe_key").notNull(),
    payload: jsonb("payload").$type<EvalRunEventPayload>().notNull(),
    occurredAt: timestamp("occurred_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("assessment_eval_run_event_dedupe_uq").on(
      table.runId,
      table.attempt,
      table.dedupeKey,
    ),
    index("assessment_eval_run_event_run_occurred_idx").on(
      table.runId,
      table.attempt,
      table.occurredAt,
    ),
  ],
);

// The AI-collaboration eval's map outputs: one row per window of a session and
// one per session rolled up from them, kept per attempt so a re-run never reads a
// stale digest. Session text is never stored, only the cited digest of it.
export const assessmentAiCollaborationDigest = pgTable(
  "assessment_ai_collaboration_digest",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    runId: text("run_id")
      .notNull()
      .references(() => assessmentEvalRun.id, { onDelete: "cascade" }),
    attempt: integer("attempt").notNull(),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    agentSessionId: text("agent_session_id")
      .notNull()
      .references(() => assessmentAgentSession.id, { onDelete: "cascade" }),
    scope: aiCollaborationDigestScopeEnum("scope").notNull(),
    // The key of the window's first line and its place in the session; null on a session row.
    windowKey: text("window_key"),
    windowOrdinal: integer("window_ordinal"),
    promptVersion: integer("prompt_version").notNull(),
    modelId: text("model_id").notNull(),
    providerSlug: text("provider_slug"),
    digest: jsonb("digest").$type<AiCollaborationDigest>().notNull(),
    sourceCharCount: integer("source_char_count").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("assessment_ai_collaboration_digest_window_uq")
      .on(table.runId, table.attempt, table.agentSessionId, table.windowKey)
      .where(sql`scope = 'window'`),
    uniqueIndex("assessment_ai_collaboration_digest_session_uq")
      .on(table.runId, table.attempt, table.agentSessionId)
      .where(sql`scope = 'session'`),
    index("assessment_ai_collaboration_digest_assessment_idx").on(
      table.assessmentId,
    ),
  ],
);

// One copilot conversation, owned by the member who started it. `lastMessageAt`
// stays null until the first send, so an opened-but-unused thread never lists.
export const copilotThread = pgTable(
  "copilot_thread",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    lastMessageAt: timestamp("last_message_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("copilot_thread_org_author_last_message_idx").on(
      table.organizationId,
      table.createdByUserId,
      table.lastMessageAt,
    ),
    index("copilot_thread_org_last_message_idx").on(
      table.organizationId,
      table.lastMessageAt,
    ),
  ],
);

// Append-only; `ordinal` is the thread's clock, made idempotent by the unique
// index. Tool rows keep the call and its (truncated) result, so a thread replays
// from the database without ever re-running a tool.
export const copilotMessage = pgTable(
  "copilot_message",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    threadId: text("thread_id")
      .notNull()
      .references(() => copilotThread.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    role: copilotMessageRoleEnum("role").notNull(),
    status: copilotMessageStatusEnum("status").notNull().default("completed"),
    payload: jsonb("payload").$type<CopilotMessagePayload>().notNull(),
    modelId: text("model_id"),
    promptTokens: integer("prompt_tokens"),
    completionTokens: integer("completion_tokens"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    /** When the row stopped streaming; null while a round or tool is in flight. */
    completedAt: timestamp("completed_at"),
  },
  (table) => [
    uniqueIndex("copilot_message_thread_ordinal_idx").on(
      table.threadId,
      table.ordinal,
    ),
  ],
);

// A change the copilot proposed and only the recruiter can apply. Expiry is read
// off `expires_at` rather than stored, and confirming claims the row with a
// conditional update on `status = 'pending'`, so a second click is a no-op.
export const copilotAction = pgTable(
  "copilot_action",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    threadId: text("thread_id")
      .notNull()
      .references(() => copilotThread.id, { onDelete: "cascade" }),
    /** The proposal tool's row, which the card renders under. */
    messageId: text("message_id")
      .notNull()
      .references(() => copilotMessage.id, { onDelete: "cascade" }),
    callId: text("call_id").notNull(),
    kind: copilotActionKindEnum("kind").notNull(),
    status: copilotActionStatusEnum("status").notNull().default("pending"),
    input: jsonb("input").$type<CopilotActionInput>().notNull(),
    preview: jsonb("preview").$type<CopilotActionPreview>().notNull(),
    outcome: jsonb("outcome").$type<CopilotActionOutcome>(),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    proposedByUserId: text("proposed_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    decidedByUserId: text("decided_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    proposedAt: timestamp("proposed_at").notNull().defaultNow(),
    expiresAt: timestamp("expires_at").notNull(),
    decidedAt: timestamp("decided_at"),
  },
  (table) => [
    index("copilot_action_thread_idx").on(table.threadId),
    index("copilot_action_org_proposed_idx").on(
      table.organizationId,
      table.proposedAt,
    ),
  ],
);

// One row per tool call a connected MCP host makes, so a workspace can see what an
// outside agent read. `clientId` has no foreign key: the log outlives a deleted client.
export const workspaceMcpToolCall = pgTable(
  "workspace_mcp_tool_call",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    clientId: text("client_id").notNull(),
    toolName: text("tool_name").notNull(),
    subjectIds: jsonb("subject_ids").$type<string[]>().notNull(),
    status: workspaceMcpToolCallStatusEnum("status").notNull(),
    errorCode: text("error_code"),
    resultChars: integer("result_chars").notNull(),
    durationMs: integer("duration_ms").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("workspace_mcp_tool_call_org_created_idx").on(
      table.organizationId,
      table.createdAt,
    ),
    index("workspace_mcp_tool_call_user_client_idx").on(
      table.userId,
      table.clientId,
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

// One row per take. An interruption ends the take and resuming starts a new
// one, so the gaps between takes are the gaps the company sees.
export const assessmentRecording = pgTable(
  "assessment_recording",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    kind: assessmentRecordingKindEnum("kind").notNull(),
    status: assessmentRecordingStatusEnum("status")
      .notNull()
      .default("recording"),
    startedAt: timestamp("started_at").notNull().defaultNow(),
    endedAt: timestamp("ended_at"),
    endReason: assessmentRecordingEndReasonEnum("end_reason"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    // One live take per kind, so two tabs racing to record fail loudly instead
    // of interleaving segments from two takes on one clock.
    uniqueIndex("assessment_recording_live_idx")
      .on(table.assessmentId, table.kind)
      .where(sql`status = 'recording'`),
    check(
      "assessment_recording_ended_check",
      sql`(${table.status} = 'ended') = (${table.endedAt} is not null and ${table.endReason} is not null)`,
    ),
  ],
);

// A self-contained media file per stream per rotation. A row is `pending` from
// the moment its upload URL is minted until the stored size has been verified.
export const assessmentRecordingSegment = pgTable(
  "assessment_recording_segment",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    recordingId: text("recording_id")
      .notNull()
      .references(() => assessmentRecording.id, { onDelete: "cascade" }),
    stream: assessmentRecordingStreamEnum("stream").notNull(),
    ordinal: integer("ordinal").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull(),
    // Server clock, as the recorder corrects its own timestamps by the offset.
    startedAt: timestamp("started_at").notNull(),
    endedAt: timestamp("ended_at").notNull(),
    // The declared size while pending; the verified stored size once uploaded.
    byteSize: integer("byte_size").notNull(),
    status: assessmentRecordingSegmentStatusEnum("status")
      .notNull()
      .default("pending"),
    uploadedAt: timestamp("uploaded_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("assessment_recording_segment_ordinal_idx").on(
      table.recordingId,
      table.stream,
      table.ordinal,
    ),
  ],
);

// Stamped when the upload window closes, so the coverage and its gaps outlive
// the footage once retention deletes the segments.
export const assessmentRecordingCoverage = pgTable(
  "assessment_recording_coverage",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    kind: assessmentRecordingKindEnum("kind").notNull(),
    windowStartedAt: timestamp("window_started_at").notNull(),
    windowEndedAt: timestamp("window_ended_at").notNull(),
    coveredMs: integer("covered_ms").notNull(),
    coverageRatio: real("coverage_ratio").notNull(),
    gaps: jsonb("gaps").$type<StampedRecordingGap[]>().notNull(),
    // Candidate prompts and landed agent edits inside the clock window but in a
    // gap; null on a stamp written before they were counted.
    unrecordedPromptCount: integer("unrecorded_prompt_count"),
    unrecordedEditCount: integer("unrecorded_edit_count"),
    finalizedAt: timestamp("finalized_at").notNull(),
    footageDeletedAt: timestamp("footage_deleted_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("assessment_recording_coverage_kind_idx").on(
      table.assessmentId,
      table.kind,
    ),
  ],
);

// Opened when an attempt with a pinned follow-up is submitted. `dueAt` is the
// last moment to begin; a take begun before it may run past it.
export const assessmentFollowUp = pgTable(
  "assessment_follow_up",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    assessmentId: text("assessment_id")
      .notNull()
      .references(() => assessment.id, { onDelete: "cascade" }),
    status: assessmentFollowUpStatusEnum("status").notNull().default("pending"),
    dueAt: timestamp("due_at").notNull(),
    consentedAt: timestamp("consented_at"),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    recordingId: text("recording_id").references(() => assessmentRecording.id, {
      onDelete: "set null",
    }),
    finalDiffStorageKey: text("final_diff_storage_key"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("assessment_follow_up_assessment_idx").on(table.assessmentId),
    check(
      "assessment_follow_up_completed_check",
      sql`(${table.status} = 'completed') = (${table.completedAt} is not null)`,
    ),
    check(
      "assessment_follow_up_started_check",
      sql`${table.status} not in ('in_progress', 'completed') or (${table.startedAt} is not null and ${table.consentedAt} is not null)`,
    ),
  ],
);

// A chapter marker per answered question; `questionId` is the id minted into
// the attempt's pinned follow-up snapshot.
export const assessmentFollowUpAnswer = pgTable(
  "assessment_follow_up_answer",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    followUpId: text("follow_up_id")
      .notNull()
      .references(() => assessmentFollowUp.id, { onDelete: "cascade" }),
    questionId: text("question_id").notNull(),
    startedAt: timestamp("started_at").notNull(),
    endedAt: timestamp("ended_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("assessment_follow_up_answer_question_idx").on(
      table.followUpId,
      table.questionId,
    ),
  ],
);

// /////////////////////////////////////////////
/* Simulation tables */
// /////////////////////////////////////////////

// One live conversation with a simulation persona: a candidate's call for one
// exercise, or a recruiter's Test call. The relay writes it, never the browser.
export const simulationConversation = pgTable(
  "simulation_conversation",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Null for a Test call, which belongs to no attempt.
    assessmentId: text("assessment_id").references(() => assessment.id, {
      onDelete: "cascade",
    }),
    roleAssessmentId: text("role_assessment_id")
      .notNull()
      .references(() => roleAssessment.id, { onDelete: "cascade" }),
    // The id minted into the attempt's snapshot, or `preview` for a Test call.
    exerciseId: text("exercise_id").notNull(),
    purpose: simulationConversationPurposeEnum("purpose").notNull(),
    modality: simulationModalityEnum("modality").notNull().default("voice"),
    status: simulationConversationStatusEnum("status")
      .notNull()
      .default("pending"),
    endReason: simulationCallEndReasonEnum("end_reason"),
    // When the persona first spoke; a pending row never counts against anyone.
    startedAt: timestamp("started_at"),
    endedAt: timestamp("ended_at"),
    lastConnectedAt: timestamp("last_connected_at"),
    provider: simulationVoiceProviderEnum("provider").notNull(),
    modelId: text("model_id").notNull(),
    voice: text("voice").notNull(),
    promptVersion: integer("prompt_version").notNull(),
    // The exact exercise the call ran on, so it is reproducible after edits.
    scenarioSnapshot: jsonb("scenario_snapshot")
      .$type<SimulationExercise>()
      .notNull(),
    // The latest provider resumption handle, written when the relay lets the
    // session go, so a candidate returning later resumes the same conversation.
    providerResumptionHandle: text("provider_resumption_handle"),
    // The pre-flight's headphones answer; null for a Test call or a skipped row.
    audioOutput: simulationAudioOutputEnum("audio_output"),
    costNanoUsd: bigint("cost_nano_usd", { mode: "number" })
      .notNull()
      .default(0),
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
    // One call per exercise per attempt: a redial finds this row, never a new one.
    uniqueIndex("simulation_conversation_exercise_idx")
      .on(table.assessmentId, table.exerciseId)
      .where(sql`purpose = 'assessment'`),
    // The daily Test-call cap counts these.
    index("simulation_conversation_org_purpose_created_idx").on(
      table.organizationId,
      table.purpose,
      table.createdAt,
    ),
    check(
      "simulation_conversation_purpose_assessment_check",
      sql`(${table.purpose} = 'assessment') = (${table.assessmentId} is not null)`,
    ),
    check(
      "simulation_conversation_ended_check",
      sql`(${table.status} = 'ended') = (${table.endedAt} is not null)`,
    ),
  ],
);

// One spoken turn, written by the relay when it closes; `[call note]` stage
// directions are events, never turns.
export const simulationConversationTurn = pgTable(
  "simulation_conversation_turn",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => simulationConversation.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    speaker: simulationSpeakerEnum("speaker").notNull(),
    text: text("text").notNull(),
    // For a persona turn cut off by the candidate, roughly what was played.
    heardText: text("heard_text"),
    // Milliseconds from the conversation's `started_at`.
    startedMs: integer("started_ms").notNull(),
    endedMs: integer("ended_ms").notNull(),
    interrupted: boolean("interrupted").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("simulation_conversation_turn_ordinal_idx").on(
      table.conversationId,
      table.ordinal,
    ),
  ],
);

// Append-only: drops, resumes, tool calls, mood and notes, for the review timeline.
export const simulationConversationEvent = pgTable(
  "simulation_conversation_event",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => simulationConversation.id, { onDelete: "cascade" }),
    kind: simulationConversationEventKindEnum("kind").notNull(),
    // Milliseconds from the conversation's `started_at`; zero before it went live.
    atMs: integer("at_ms").notNull(),
    payload: jsonb("payload")
      .$type<SimulationConversationEvent["payload"]>()
      .notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("simulation_conversation_event_conversation_idx").on(
      table.conversationId,
      table.atMs,
    ),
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
    extractionDiagnostics: jsonb(
      "extraction_diagnostics",
    ).$type<ResumeTextDiagnostics>(),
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
/* Import tables */
// /////////////////////////////////////////////

// One admin submission of GitHub logins. The four counts are all derivable from
// github_import_item, and stored anyway because the batch list is the first
// screen an admin opens and five aggregates per row is the wrong trade. What
// makes that safe is a single writer: the rollup is written in the same
// transaction as the item's terminal write, never by a later pass.
export const githubImportBatch = pgTable("github_import_batch", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  // Set null rather than cascade: the audit record of what was loaded must
  // outlive the staff account that loaded it.
  createdByUserId: text("created_by_user_id").references(() => user.id, {
    onDelete: "set null",
  }),
  status: githubImportBatchStatusEnum("status")
    .notNull()
    .default(GithubImportBatchStatus.Pending),
  // Recorded per batch, not read from a constant, so the decision to expose a
  // set of people to recruiters is attributable to a person and a moment.
  isSearchableOnImport: boolean("is_searchable_on_import")
    .notNull()
    .default(false),
  note: text("note"),
  totalCount: integer("total_count").notNull().default(0),
  importedCount: integer("imported_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
  failedCount: integer("failed_count").notNull().default(0),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

// One login within a batch. Items exist so a partial failure is inspectable and
// retryable: with a thousand logins, "847 succeeded" is not an answer to "what
// happened to octocat". Unrecognised pasted tokens are stored here too, already
// failed, so the batch records the whole submission rather than what parsed.
export const githubImportItem = pgTable(
  "github_import_item",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    batchId: text("batch_id")
      .notNull()
      .references(() => githubImportBatch.id, { onDelete: "cascade" }),
    login: text("login").notNull(),
    status: githubImportItemStatusEnum("status")
      .notNull()
      .default(GithubImportItemStatus.Pending),
    // Set null rather than cascade: purging an imported profile must not erase
    // the record that we imported it, which is what a consent audit reads. That
    // is also why Imported is a stored status rather than "has a profile id".
    candidateProfileId: text("candidate_profile_id").references(
      () => candidateProfile.id,
      { onDelete: "set null" },
    ),
    // Set when a failure could never succeed on a retry, so "retry failed" can
    // skip the rows that will fail again for the same reason.
    isRetryable: boolean("is_retryable").notNull().default(true),
    error: text("error"),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    // Makes a pasted list idempotent within its own batch: a login repeated
    // across two lines is dropped at insert rather than imported twice.
    uniqueIndex("github_import_item_batch_login_idx").on(
      table.batchId,
      table.login,
    ),
    index("github_import_item_batch_status_idx").on(
      table.batchId,
      table.status,
    ),
  ],
);

// /////////////////////////////////////////////
/* Company context tables */
// /////////////////////////////////////////////

// What to ingest, uniform across kinds. Auth lives on a future per-provider
// connection, never here, so upload and URL sources need no credentials.
export const companySource = pgTable(
  "company_source",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: companySourceKindEnum("kind").notNull(),
    // Repeats the kind column so companySourceConfigSchema.parse(config) stands alone.
    config: jsonb("config").$type<CompanySourceConfig>().notNull(),
    syncCursor: jsonb("sync_cursor").$type<SourceSyncCursor>(),
    status: companySourceStatusEnum("status")
      .notNull()
      .default(CompanySourceStatus.Idle),
    lastSyncedAt: timestamp("last_synced_at"),
    lastSyncError: text("last_sync_error"),
    /** When the schedule next picks this source up; null for push sources and while reauth is required. Doubles as the in-flight lease. */
    nextSyncAt: timestamp("next_sync_at"),
    /** Bumped on every cursor write; a continuation carries the version it expects, so a superseded chain no-ops. */
    syncCursorVersion: integer("sync_cursor_version").notNull().default(0),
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
    index("company_source_org_idx").on(table.organizationId),
    index("company_source_next_sync_at_idx").on(table.nextSyncAt),
    // One upload source per workspace, created lazily by the first upload.
    uniqueIndex("company_source_org_upload_uq")
      .on(table.organizationId)
      .where(sql`kind = 'upload'`),
  ],
);

// One normalized document. Everything derived from it (chunks, facts) cascades
// from this row, so one delete clears the whole trail.
export const companyDocument = pgTable(
  "company_document",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    // Denormalized from the source so every org-scoped read is one indexed probe.
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    sourceId: text("source_id")
      .notNull()
      .references(() => companySource.id, { onDelete: "cascade" }),
    /** The source's own id; for uploads, the document's id. */
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    /** Deep link used by citations; null for uploads. */
    uri: text("uri"),
    originalFilename: text("original_filename"),
    contentType: text("content_type"),
    byteSize: integer("byte_size"),
    /** Null for sources that emit markdown directly and store no file. */
    storageKey: text("storage_key"),
    parsedMarkdown: text("parsed_markdown"),
    /** sha256 hex of parsedMarkdown; an unchanged hash skips re-processing. */
    contentHash: text("content_hash"),
    version: integer("version").notNull().default(0),
    isTruncated: boolean("is_truncated").notNull().default(false),
    status: companyDocumentStatusEnum("status")
      .notNull()
      .default(CompanyDocumentStatus.Pending),
    // Internal failure text, never shown to users.
    ingestError: text("ingest_error"),
    documentType: companyDocumentTypeEnum("document_type").notNull(),
    extractFacts: boolean("extract_facts").notNull().default(true),
    sourceUpdatedAt: timestamp("source_updated_at").notNull(),
    // A change signal, not the content's age: for a URL page it is when the current
    // fingerprint was first seen, which says nothing about when the page was written.
    /** The sourceUpdatedAt the last listing reported; a different value on the next listing means re-ingest. */
    listedUpdatedAt: timestamp("listed_updated_at"),
    ingestStartedAt: timestamp("ingest_started_at"),
    parsedAt: timestamp("parsed_at"),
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
    uniqueIndex("company_document_source_external_uq").on(
      table.sourceId,
      table.externalId,
    ),
    // Leads with the org, so it serves plain org scoping and the status probe.
    index("company_document_org_status_idx").on(
      table.organizationId,
      table.status,
    ),
  ],
);

// One searchable passage of a company document. Unlike profile_chunk it carries a
// real foreign key, so deleting a document or workspace clears its chunks.
export const companyChunk = pgTable(
  "company_chunk",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    documentId: text("document_id")
      .notNull()
      .references(() => companyDocument.id, { onDelete: "cascade" }),
    // Denormalized so the approximate-nearest-neighbour scan filters by workspace
    // inside the query, with no join.
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    headingPath: text("heading_path").array().notNull().default([]),
    content: text("content").notNull(),
    // Breadcrumb plus one situating line; embedded with content, never FTS-indexed,
    // so ranking never rewards words the document itself did not use.
    contextPrefix: text("context_prefix").notNull(),
    // Null until the situating line is written, so the next run knows to retry it.
    sourceFingerprint: text("source_fingerprint"),
    embedding: vector("embedding", { dimensions: CHUNK_EMBEDDING_DIMENSIONS }),
    embeddingModel: text("embedding_model"),
    embeddingVersion: integer("embedding_version").notNull(),
    charCount: integer("char_count").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("company_chunk_embedding_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops"),
    ),
    // The expression must stay byte-identical to the one retrieval queries with,
    // or Postgres ignores the index and sequentially scans every chunk.
    index("company_chunk_content_fts_idx").using(
      "gin",
      sql`to_tsvector('english', ${table.content})`,
    ),
    index("company_chunk_organization_idx").on(table.organizationId),
    uniqueIndex("company_chunk_document_ordinal_idx").on(
      table.documentId,
      table.ordinal,
      table.embeddingVersion,
    ),
  ],
);

export const captureScopeKindEnum = pgEnum("capture_scope_kind", [
  "assessment",
  "follow_up",
]);

export const captureSourceEnum = pgEnum("capture_source", [
  "agent_hooks",
  "working_tree_snapshot",
  "agent_transcript",
  "editor_extension",
]);

export const captureCapabilityEnum = pgEnum("capture_capability", [
  "prompts",
  "final_reply",
  "tool_calls",
  "permissions",
  "subagents",
  "edits",
  "working_tree",
  "token_usage",
  "intermediate_text",
  "saves",
  "terminal",
  "idle",
  "diff_review",
  "shell_diffs",
]);

export const captureEventKindEnum = pgEnum("capture_event_kind", [
  "hook_session_start",
  "hook_user_prompt_submit",
  "hook_user_prompt_expansion",
  "hook_pre_tool_use",
  "hook_post_tool_use",
  "hook_post_tool_use_failure",
  "hook_post_tool_batch",
  "hook_permission_request",
  "hook_permission_denied",
  "hook_stop",
  "hook_stop_failure",
  "hook_subagent_start",
  "hook_subagent_stop",
  "hook_pre_compact",
  "hook_post_compact",
  "hook_notification",
  "hook_instructions_loaded",
  "hook_config_change",
  "hook_post_model_switch",
  "hook_cwd_changed",
  "hook_task_created",
  "hook_task_completed",
  "hook_session_end",
  "snapshot_window",
  "transcript_user_prompt",
  "transcript_tool_results",
  "transcript_assistant",
  "transcript_api_error",
  "transcript_compaction",
  "transcript_queued_command",
  "editor_file_saved",
  "editor_terminal_command",
  "editor_idle_started",
  "editor_idle_ended",
  "editor_diff_file_viewed",
  "editor_diff_panel_dwell",
]);

export const agentTurnOutcomeEnum = pgEnum("agent_turn_outcome", [
  "completed",
  "interrupted",
  "failed",
  "blocked",
  "open",
]);

export const agentSpanKindEnum = pgEnum("agent_span_kind", [
  "tool_call",
  "permission",
  "subagent",
  "compaction",
  "task",
  "config_change",
  "instructions_loaded",
  "notification",
  "model_switch",
  "assistant_message",
  "api_error",
]);

export const agentSpanOutcomeEnum = pgEnum("agent_span_outcome", [
  "succeeded",
  "failed",
  "interrupted",
  "allowed",
  "denied",
  "open",
]);

export const verificationCategoryEnum = pgEnum("verification_category", [
  "test",
  "build",
  "lint",
  "typecheck",
]);

export const codeChangeOriginEnum = pgEnum("code_change_origin", [
  "agent_tool",
  "agent_shell",
  "human",
  "unattributed",
  "untracked",
]);

export const codeChangeStatusEnum = pgEnum("code_change_status", [
  "proposed",
  "applied",
  "modified",
  "rejected",
  "failed",
]);

export const codeChangeAttributionBasisEnum = pgEnum(
  "code_change_attribution_basis",
  [
    "edit_hook",
    "command_window",
    "turn_window",
    "no_agent_writer",
    "inferred",
    "idle_window",
    "editor_save",
  ],
);

export const humanActionKindEnum = pgEnum("human_action_kind", [
  "file_saved",
  "terminal_command",
  "diff_viewed",
  "idle",
]);

export const captureFileContentKindEnum = pgEnum("capture_file_content_kind", [
  "text",
  "binary",
]);

export const claudeSessionStartSourceEnum = pgEnum(
  "claude_session_start_source",
  ["startup", "resume", "clear", "compact", "fork"],
);

export const claudeStopFailureKindEnum = pgEnum("claude_stop_failure_kind", [
  "rate_limit",
  "authentication_failed",
  "oauth_org_not_allowed",
  "account_on_hold",
  "billing_error",
  "cloud_credential_error",
  "other",
]);

export const claudePermissionModeEnum = pgEnum("claude_permission_mode", [
  "default",
  "plan",
  "acceptEdits",
  "bypassPermissions",
  "dontAsk",
  "auto",
]);

export const recordingGapReasonEnum = pgEnum("recording_gap_reason", [
  "before_first_take",
  "share_stopped",
  "device_lost",
  "page_closed",
  "not_uploaded",
  "still_uploading",
]);

export const captureAnnotationKindEnum = pgEnum("capture_annotation_kind", [
  "metric",
  "prompt_intent",
  "recording_observation",
]);

export const captureAnnotationProducerEnum = pgEnum(
  "capture_annotation_producer",
  ["rule", "model"],
);

export const captureAnnotationRunStatusEnum = pgEnum(
  "capture_annotation_run_status",
  ["running", "completed", "failed"],
);

export const captureMetricNameEnum = pgEnum("capture_metric_name", [
  "prompt_count",
  "median_prompt_gap_ms",
  "median_prompt_chars",
  "interrupt_count",
  "failed_turn_count",
  "plan_mode_prompt_count",
  "tool_use_count",
  "permission_prompt_count",
  "compaction_count",
  "subagent_tool_call_count",
  "session_count",
  "subagent_count",
  "subagent_type_counts",
  "rejected_edit_count",
  "modified_edit_count",
  "manual_lines_changed",
  "attributed_line_coverage",
  "manual_save_count",
  "terminal_command_count",
  "active_ms",
  "idle_ms",
  "diff_review_ms",
  "diff_review_count",
  "review_after_turn_rate",
  "agent_lines_kept",
  "agent_lines_rewritten",
  "agent_lines_reverted",
  "agent_lines_unknown",
  "recording_coverage_ratio",
  "unrecorded_prompt_count",
  "unrecorded_edit_count",
]);

export const sessionRecordStatusEnum = pgEnum("session_record_status", [
  "building",
  "ready",
  "failed",
]);

// One window of candidate work that capture streams belong to: an assessment
// attempt from accept, or a follow-up from start. Its bounds gate ingest.
export const captureScope = pgTable(
  "capture_scope",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    kind: captureScopeKindEnum("kind").notNull(),
    assessmentId: text("assessment_id").references(() => assessment.id, {
      onDelete: "cascade",
    }),
    followUpId: text("follow_up_id").references(() => assessmentFollowUp.id, {
      onDelete: "cascade",
    }),
    // Copied from the attempt so readers filter scopes without joining back.
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    candidateProfileId: text("candidate_profile_id")
      .notNull()
      .references(() => candidateProfile.id, { onDelete: "cascade" }),
    roleAssessmentId: text("role_assessment_id")
      .notNull()
      .references(() => roleAssessment.id, { onDelete: "restrict" }),
    // The disclosure the candidate accepted, which decides each stream's capabilities.
    disclosureVersion: integer("disclosure_version").notNull(),
    recordingConsentVersion: integer("recording_consent_version"),
    startedAt: timestamp("started_at").notNull(),
    // Null while the scope is live; ingest stays open for a grace period after it.
    endedAt: timestamp("ended_at"),
    // The projector version and time of the last L1 run, so replay finds stale
    // scopes even when they have no stream to carry a watermark.
    projectedVersion: integer("projected_version"),
    projectedAt: timestamp("projected_at"),
    // How many uploaded recording segments and repository commits that run read.
    projectedRecordingSegmentCount: integer(
      "projected_recording_segment_count",
    ),
    projectedCommitCount: integer("projected_commit_count"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("capture_scope_assessment_idx").on(table.assessmentId),
    uniqueIndex("capture_scope_follow_up_idx").on(table.followUpId),
    index("capture_scope_organization_idx").on(table.organizationId),
    index("capture_scope_role_assessment_idx").on(table.roleAssessmentId),
    check(
      "capture_scope_subject_check",
      sql`(${table.kind} = 'assessment' and ${table.assessmentId} is not null and ${table.followUpId} is null) or (${table.kind} = 'follow_up' and ${table.followUpId} is not null and ${table.assessmentId} is null)`,
    ),
    check(
      "capture_scope_ended_after_started_check",
      sql`${table.endedAt} is null or ${table.endedAt} >= ${table.startedAt}`,
    ),
  ],
);

// One emitter's events within a scope: a Claude session's hooks, or one
// checkout's working-tree snapshots shared by every session in it.
export const captureStream = pgTable(
  "capture_stream",
  {
    // UUIDv5 of the scope, source and source key, so every writer derives the same id.
    id: text("id").primaryKey(),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    source: captureSourceEnum("source").notNull(),
    // Null for a source no single agent provider wrote, like a checkout's snapshots.
    provider: agentProviderEnum("provider"),
    // The source's own key: the agent session id for hooks, the worktree key for snapshots.
    sourceKey: text("source_key"),
    // What the stream could observe, so a missing event reads apart from a blind spot.
    capabilities: captureCapabilityEnum("capabilities").array().notNull(),
    firstEventAt: timestamp("first_event_at"),
    lastEventAt: timestamp("last_event_at"),
    eventCount: integer("event_count").notNull().default(0),
    // The highest ingest ordinal the last L1 run read, so exactly ordinals 1..n;
    // caught up once it equals event_count at the current projector version.
    projectedEventCount: integer("projected_event_count").notNull().default(0),
    // Of the events that run read, how many it could place nowhere, like a
    // transcript line that matched no turn.
    projectedUnmatchedCount: integer("projected_unmatched_count")
      .notNull()
      .default(0),
    projectedVersion: integer("projected_version"),
    projectedAt: timestamp("projected_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("capture_stream_scope_source_key_unique")
      .on(table.scopeId, table.source, table.sourceKey)
      .nullsNotDistinct(),
    index("capture_stream_scope_idx").on(table.scopeId),
  ],
);

// One raw event as its source sent it, trimmed and redacted but never
// interpreted. Append-only: projectors rebuild everything above it.
export const captureEvent = pgTable(
  "capture_event",
  {
    // UUIDv5 of the stream and seq, so a redelivery derives the same id.
    id: text("id").primaryKey(),
    streamId: text("stream_id")
      .notNull()
      .references(() => captureStream.id, { onDelete: "cascade" }),
    // The source's natural key for the event, unique per stream; dedups redelivery.
    seq: text("seq").notNull(),
    // 1, 2, 3… in arrival order within the stream, assigned under the stream row
    // lock, so a watermark of n names exactly which events were read.
    ingestOrdinal: integer("ingest_ordinal").notNull(),
    kind: captureEventKindEnum("kind").notNull(),
    // Bumped when what we keep changes, not when the source does.
    payloadVersion: integer("payload_version").notNull(),
    payload: jsonb("payload").$type<CaptureEventPayload>().notNull(),
    // The sha256 of each large text the event carries, by field; the text is in
    // capture_body, written in the same transaction.
    bodyRefs: jsonb("body_refs").$type<CaptureBodyRefs>().notNull().default({}),
    // As sent; audit only, never read by projectors.
    emitterOccurredAt: timestamp("emitter_occurred_at"),
    sentAt: timestamp("sent_at"),
    receivedAt: timestamp("received_at").notNull(),
    // Corrected once at ingest; the only time projectors read.
    occurredAt: timestamp("occurred_at").notNull(),
  },
  (table) => [
    unique("capture_event_stream_seq_unique").on(table.streamId, table.seq),
    unique("capture_event_stream_ordinal_unique").on(
      table.streamId,
      table.ingestOrdinal,
    ),
    index("capture_event_stream_occurred_idx").on(
      table.streamId,
      table.occurredAt,
      table.id,
    ),
  ],
);

// One large capture text, stored once per scope and keyed by its own hash, so
// every event and L1 row that holds the same text points at one copy.
export const captureBody = pgTable(
  "capture_body",
  {
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    // Lowercase hex sha256 of the content's UTF-8 bytes.
    sha256: text("sha256").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.scopeId, table.sha256] }),
    check(
      "capture_body_sha256_check",
      sql`${table.sha256} = encode(sha256(convert_to(${table.content}, 'UTF8')), 'hex')`,
    ),
  ],
);

// One version of a file in the candidate's checkout, keyed by git's own blob sha,
// so a snapshot window names its before and after states and uploads each once.
export const captureFileVersion = pgTable(
  "capture_file_version",
  {
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    // Verified against the uploaded bytes before the row is written.
    gitSha: text("git_sha").notNull(),
    contentKind: captureFileContentKindEnum("content_kind").notNull(),
    byteSize: integer("byte_size").notNull(),
    // The redacted text, for a text version only; a binary keeps its sha and size.
    bodySha256: text("body_sha256"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.scopeId, table.gitSha] }),
    foreignKey({
      name: "capture_file_version_body_fk",
      columns: [table.scopeId, table.bodySha256],
      foreignColumns: [captureBody.scopeId, captureBody.sha256],
    }).onDelete("cascade"),
    check(
      "capture_file_version_body_check",
      sql`(${table.contentKind} = 'text') = (${table.bodySha256} is not null)`,
    ),
  ],
);

// One agent session or sub-agent, projected from a scope's L0 events. Every L1
// row is rebuilt by the projector and nothing else writes it.
export const agentSession = pgTable(
  "agent_session",
  {
    // UUIDv5 of what opened the row, so every projection derives the same id.
    id: text("id").primaryKey(),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    projectorVersion: integer("projector_version").notNull(),
    provider: agentProviderEnum("provider").notNull(),
    // The Claude session id, or the sub-agent's agent id.
    providerSessionId: text("provider_session_id").notNull(),
    parentSessionId: text("parent_session_id").references(
      (): AnyPgColumn => agentSession.id,
      { onDelete: "cascade" },
    ),
    // The Agent call that launched a sub-agent. No FK: a span belongs to a
    // session, so a constraint here would be a cycle.
    parentSpanId: text("parent_span_id"),
    subagentType: text("subagent_type"),
    startSource: claudeSessionStartSourceEnum("start_source"),
    model: text("model"),
    // Transcript totals over the session's own messages; null with no transcript.
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    cacheReadTokens: integer("cache_read_tokens"),
    cacheCreationTokens: integer("cache_creation_tokens"),
    startedAt: timestamp("started_at").notNull(),
    endedAt: timestamp("ended_at"),
  },
  (table) => [
    index("agent_session_scope_idx").on(table.scopeId),
    index("agent_session_parent_session_idx").on(table.parentSessionId),
    index("agent_session_parent_span_idx").on(table.parentSpanId),
  ],
);

// One prompt and everything up to the hook that closed it.
export const agentTurn = pgTable(
  "agent_turn",
  {
    id: text("id").primaryKey(),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    projectorVersion: integer("projector_version").notNull(),
    // Top-level sessions only; a sub-agent's work lands on its parent's turn.
    sessionId: text("session_id")
      .notNull()
      .references(() => agentSession.id, { onDelete: "cascade" }),
    // Position in the session, for display; never part of a key.
    ordinal: integer("ordinal").notNull(),
    promptSha256: text("prompt_sha256").notNull(),
    promptChars: integer("prompt_chars").notNull(),
    promptTruncated: boolean("prompt_truncated").notNull(),
    expandedCommand: text("expanded_command"),
    permissionMode: claudePermissionModeEnum("permission_mode"),
    outcome: agentTurnOutcomeEnum("outcome").notNull(),
    failureKind: claudeStopFailureKindEnum("failure_kind"),
    startedAt: timestamp("started_at").notNull(),
    endedAt: timestamp("ended_at"),
    finalReplySha256: text("final_reply_sha256"),
    finalReplyTruncated: boolean("final_reply_truncated").notNull(),
    planSha256: text("plan_sha256"),
    planTruncated: boolean("plan_truncated").notNull(),
    // From the transcript, so null when the scope has none.
    model: text("model"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    cacheReadTokens: integer("cache_read_tokens"),
    cacheCreationTokens: integer("cache_creation_tokens"),
    thinkingBlockCount: integer("thinking_block_count"),
    thinkingChars: integer("thinking_chars"),
  },
  (table) => [
    index("agent_turn_scope_started_idx").on(table.scopeId, table.startedAt),
    index("agent_turn_session_idx").on(table.sessionId),
    foreignKey({
      name: "agent_turn_prompt_body_fk",
      columns: [table.scopeId, table.promptSha256],
      foreignColumns: [captureBody.scopeId, captureBody.sha256],
    }).onDelete("cascade"),
    foreignKey({
      name: "agent_turn_final_reply_body_fk",
      columns: [table.scopeId, table.finalReplySha256],
      foreignColumns: [captureBody.scopeId, captureBody.sha256],
    }).onDelete("cascade"),
    foreignKey({
      name: "agent_turn_plan_body_fk",
      columns: [table.scopeId, table.planSha256],
      foreignColumns: [captureBody.scopeId, captureBody.sha256],
    }).onDelete("cascade"),
  ],
);

// Everything that happens inside a turn, one table with a kind so a timeline
// is one indexed read.
export const agentSpan = pgTable(
  "agent_span",
  {
    id: text("id").primaryKey(),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    projectorVersion: integer("projector_version").notNull(),
    // Null only for a span between turns, like a config change.
    turnId: text("turn_id").references(() => agentTurn.id, {
      onDelete: "cascade",
    }),
    sessionId: text("session_id")
      .notNull()
      .references(() => agentSession.id, { onDelete: "cascade" }),
    // The sub-agent launch, or the tool call a permission gated. No FK: self-reference.
    parentSpanId: text("parent_span_id"),
    kind: agentSpanKindEnum("kind").notNull(),
    toolName: text("tool_name"),
    toolUseId: text("tool_use_id"),
    // Relative to the session's working directory, sorted.
    targetPaths: text("target_paths").array().notNull(),
    outcome: agentSpanOutcomeEnum("outcome"),
    verificationCategory: verificationCategoryEnum("verification_category"),
    startedAt: timestamp("started_at").notNull(),
    endedAt: timestamp("ended_at"),
    detail: jsonb("detail").$type<AgentSpanDetail>().notNull(),
  },
  (table) => [
    index("agent_span_scope_started_idx").on(table.scopeId, table.startedAt),
    index("agent_span_turn_idx").on(table.turnId),
    index("agent_span_session_idx").on(table.sessionId),
    index("agent_span_parent_span_idx").on(table.parentSpanId),
  ],
);

// One file per agent edit or per snapshot window, with how its origin was decided.
export const codeChange = pgTable(
  "code_change",
  {
    id: text("id").primaryKey(),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    projectorVersion: integer("projector_version").notNull(),
    origin: codeChangeOriginEnum("origin").notNull(),
    attributionBasis:
      codeChangeAttributionBasisEnum("attribution_basis").notNull(),
    // The agent spans that could have written an unattributed or turn-window change.
    candidateSpanIds: text("candidate_span_ids").array(),
    status: codeChangeStatusEnum("status").notNull(),
    path: text("path").notNull(),
    turnId: text("turn_id").references(() => agentTurn.id, {
      onDelete: "cascade",
    }),
    spanId: text("span_id").references(() => agentSpan.id, {
      onDelete: "cascade",
    }),
    // Null for a human or unattributed change.
    sessionId: text("session_id").references(() => agentSession.id, {
      onDelete: "cascade",
    }),
    patchSha256: text("patch_sha256").notNull(),
    proposedPatchSha256: text("proposed_patch_sha256"),
    patchTruncated: boolean("patch_truncated").notNull(),
    // The whole file before and after the change; null when either is unknown.
    beforeSha256: text("before_sha256"),
    afterSha256: text("after_sha256"),
    linesAdded: integer("lines_added").notNull(),
    linesRemoved: integer("lines_removed").notNull(),
    // Agent-tool rows only; null when the content is unknown.
    keptLines: integer("kept_lines"),
    rewrittenLines: integer("rewritten_lines"),
    revertedLines: integer("reverted_lines"),
    proposedAt: timestamp("proposed_at"),
    resolvedAt: timestamp("resolved_at"),
  },
  (table) => [
    index("code_change_scope_path_idx").on(table.scopeId, table.path),
    index("code_change_turn_idx").on(table.turnId),
    foreignKey({
      name: "code_change_patch_body_fk",
      columns: [table.scopeId, table.patchSha256],
      foreignColumns: [captureBody.scopeId, captureBody.sha256],
    }).onDelete("cascade"),
    foreignKey({
      name: "code_change_proposed_patch_body_fk",
      columns: [table.scopeId, table.proposedPatchSha256],
      foreignColumns: [captureBody.scopeId, captureBody.sha256],
    }).onDelete("cascade"),
    foreignKey({
      name: "code_change_before_body_fk",
      columns: [table.scopeId, table.beforeSha256],
      foreignColumns: [captureBody.scopeId, captureBody.sha256],
    }).onDelete("cascade"),
    foreignKey({
      name: "code_change_after_body_fk",
      columns: [table.scopeId, table.afterSha256],
      foreignColumns: [captureBody.scopeId, captureBody.sha256],
    }).onDelete("cascade"),
  ],
);

// One counted candidate commit of the scope's repository. The table name is a
// keyword drizzle quotes; the export says what it holds.
export const captureCommit = pgTable(
  "commit",
  {
    // UUIDv5 of the scope and sha, so a retake pushing the same sha gets its own row.
    id: text("id").primaryKey(),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    projectorVersion: integer("projector_version").notNull(),
    sha: text("sha").notNull(),
    message: text("message").notNull(),
    authoredAt: timestamp("authored_at").notNull(),
    committedAt: timestamp("committed_at").notNull(),
    linesAdded: integer("lines_added").notNull(),
    linesRemoved: integer("lines_removed").notNull(),
    // Null when GitHub timed out counting, as on the mirror.
    filesChanged: integer("files_changed"),
    afterDeadline: boolean("after_deadline").notNull(),
  },
  (table) => [uniqueIndex("commit_scope_sha_idx").on(table.scopeId, table.sha)],
);

// One covered stretch or gap of one recording stream.
export const mediaCoverage = pgTable(
  "media_coverage",
  {
    id: text("id").primaryKey(),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    projectorVersion: integer("projector_version").notNull(),
    recordingId: text("recording_id")
      .notNull()
      .references(() => assessmentRecording.id, { onDelete: "cascade" }),
    stream: assessmentRecordingStreamEnum("stream").notNull(),
    covered: boolean("covered").notNull(),
    // Set on a gap whose reason is known.
    gapReason: recordingGapReasonEnum("gap_reason"),
    startedAt: timestamp("started_at").notNull(),
    endedAt: timestamp("ended_at").notNull(),
  },
  (table) => [
    index("media_coverage_scope_started_idx").on(
      table.scopeId,
      table.startedAt,
    ),
  ],
);

// One thing the candidate did in their editor, from the extension's events.
export const humanAction = pgTable(
  "human_action",
  {
    // UUIDv5 of the event that opened the action.
    id: text("id").primaryKey(),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    projectorVersion: integer("projector_version").notNull(),
    kind: humanActionKindEnum("kind").notNull(),
    // A saved or viewed file; null for a whole-panel diff dwell.
    path: text("path"),
    command: text("command"),
    exitCode: integer("exit_code"),
    verificationCategory: verificationCategoryEnum("verification_category"),
    startedAt: timestamp("started_at").notNull(),
    // Null for an idle spell that never ended.
    endedAt: timestamp("ended_at"),
    durationMs: integer("duration_ms"),
  },
  (table) => [
    index("human_action_scope_started_idx").on(table.scopeId, table.startedAt),
  ],
);

// One attempt's L1 rows frozen once ingest closed, per submitted head. Built
// once and never rewritten; a projector bump builds a new record beside it.
export const sessionRecord = pgTable(
  "session_record",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    headSha: text("head_sha").notNull(),
    // The record's shape, and the projector version of the rows it froze.
    version: integer("version").notNull(),
    projectorVersion: integer("projector_version").notNull(),
    status: sessionRecordStatusEnum("status").notNull(),
    // When ingest closed for the scope; the build waits for it.
    cutoffAt: timestamp("cutoff_at").notNull(),
    // Set once ready.
    record: jsonb("record").$type<StoredSessionRecord>(),
    // Item counts per part, readable without loading the record.
    partCounts: jsonb("part_counts").$type<SessionRecordPartCounts>(),
    byteSize: integer("byte_size"),
    builtAt: timestamp("built_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("session_record_scope_head_version_unique").on(
      table.scopeId,
      table.headSha,
      table.version,
      table.projectorVersion,
    ),
  ],
);

// One model labelling one kind over one frozen record. A failed run is
// reclaimed in place, so a record is labelled once per kind and version.
export const captureAnnotationRun = pgTable(
  "capture_annotation_run",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    sessionRecordId: text("session_record_id")
      .notNull()
      .references(() => sessionRecord.id, { onDelete: "cascade" }),
    kind: captureAnnotationKindEnum("kind").notNull(),
    // The kind's prompt version.
    version: integer("version").notNull(),
    status: captureAnnotationRunStatusEnum("status").notNull(),
    // The model that served the run, not the one requested; set on completion.
    modelId: text("model_id"),
    itemCount: integer("item_count").notNull().default(0),
    unclearCount: integer("unclear_count").notNull().default(0),
    startedAt: timestamp("started_at").notNull().defaultNow(),
    completedAt: timestamp("completed_at"),
  },
  (table) => [
    unique("capture_annotation_run_record_kind_version_unique").on(
      table.sessionRecordId,
      table.kind,
      table.version,
    ),
  ],
);

// A live rule value recomputed after every projection, a rule value frozen
// beside a session record, a model label from one run over that record, or a
// time-ranged fact a model saw in the recording (`recording_observation`): one
// row per watched window and one per step, unhooked AI moment or quote in it.
export const captureAnnotation = pgTable(
  "capture_annotation",
  {
    // UUIDv5 of the unique key, so a recompute updates the row in place.
    id: text("id").primaryKey(),
    scopeId: text("scope_id")
      .notNull()
      .references(() => captureScope.id, { onDelete: "cascade" }),
    // The record a frozen or model row belongs to; null for a live row.
    sessionRecordId: text("session_record_id").references(
      () => sessionRecord.id,
      { onDelete: "cascade" },
    ),
    // The run a model row came from; null for a rule row.
    runId: text("run_id").references(() => captureAnnotationRun.id, {
      onDelete: "cascade",
    }),
    // An L1 evidence key; null for a scope-level value.
    subjectKey: text("subject_key"),
    kind: captureAnnotationKindEnum("kind").notNull(),
    producer: captureAnnotationProducerEnum("producer").notNull(),
    version: integer("version").notNull(),
    metricName: captureMetricNameEnum("metric_name"),
    // Null when the scope could observe the metric but had nothing to divide by.
    valueNumeric: numeric("value_numeric", { mode: "number" }),
    value: jsonb("value").$type<CaptureAnnotationValue>(),
    // The span of the item a model label rests on; null when it is unclear.
    quote: text("quote"),
    // Server clock. Set on every `recording_observation` row and no other; a
    // point item has an equal start and end.
    rangeStart: timestamp("range_start"),
    rangeEnd: timestamp("range_end"),
    // Identity within a run for an item that isn't an L1 row: `W3` for a
    // window, `W3.2` for its second item. Null for every other kind.
    itemKey: text("item_key"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    unique("capture_annotation_rule_unique")
      .on(
        table.scopeId,
        table.sessionRecordId,
        table.kind,
        table.metricName,
        table.version,
        table.subjectKey,
        table.itemKey,
      )
      .nullsNotDistinct(),
    // Partial, not nulls-not-distinct: every rule row has a null run and every
    // `prompt_intent` row a null item, so either would collide or go unchecked.
    uniqueIndex("capture_annotation_item_unique")
      .on(table.runId, table.itemKey)
      .where(sql`item_key is not null`),
    uniqueIndex("capture_annotation_subject_unique")
      .on(table.runId, table.subjectKey)
      .where(sql`run_id is not null and item_key is null`),
    // Names no kind: a value can't be used in the migration that adds it.
    check(
      "capture_annotation_range_check",
      sql`(${table.rangeStart} is null) = (${table.rangeEnd} is null) and (${table.rangeStart} is null or ${table.rangeStart} <= ${table.rangeEnd})`,
    ),
    check(
      "capture_annotation_metric_name_check",
      sql`(${table.metricName} is not null) = (${table.kind} = 'metric')`,
    ),
    // Names only `rule`: a value can't be used in the migration that adds it.
    check(
      "capture_annotation_run_id_check",
      sql`(${table.runId} is not null) = (${table.producer} <> 'rule')`,
    ),
    check(
      "capture_annotation_run_record_check",
      sql`${table.runId} is null or ${table.sessionRecordId} is not null`,
    ),
  ],
);
