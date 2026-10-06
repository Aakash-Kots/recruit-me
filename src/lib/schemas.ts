import { z } from "zod/v4";
import { DecisionQuestionType } from "@/lib/enums/ai";
import {
  RESUME_REVISION_DATE_PATTERN,
  RESUME_REVISION_MAX_CERTIFICATIONS,
  RESUME_REVISION_MAX_DESCRIPTION_CHARACTERS,
  RESUME_REVISION_MAX_EDUCATION,
  RESUME_REVISION_MAX_EXPERIENCES,
  RESUME_REVISION_MAX_FIELD_CHARACTERS,
  RESUME_REVISION_MAX_LINKS,
  RESUME_REVISION_MAX_PROJECTS,
  RESUME_REVISION_MAX_SKILLS,
  RESUME_REVISION_MAX_SUMMARY_CHARACTERS,
  RESUME_REVISION_MAX_URL_CHARACTERS,
} from "@/lib/constants/resume-revision";
import {
  RECORDING_OBSERVATION_MAX_SAID_ALOUD,
  RECORDING_OBSERVATION_MAX_STEPS,
  RECORDING_OBSERVATION_MAX_UNHOOKED_MOMENTS,
  RECORDING_OBSERVATION_NOTE_CHARS,
  RECORDING_OBSERVATION_TOOL_CHARS,
} from "@/lib/constants/recording-observations";
import {
  ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS,
  ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS,
  ASSESSMENT_BRIEF_MAX_STACK_TAGS,
  ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS,
  ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS,
  ASSESSMENT_BRIEF_STACK_TAG_MAX_CHARACTERS,
  ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS,
  ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS,
  ASSESSMENT_FOLLOW_UP_MAX_SUGGESTED_MINUTES,
  ASSESSMENT_FOLLOW_UP_MAX_WINDOW_HOURS,
  ASSESSMENT_FOLLOW_UP_MIN_SUGGESTED_MINUTES,
  ASSESSMENT_FOLLOW_UP_MIN_WINDOW_HOURS,
  ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS,
  ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS,
  ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS,
  ASSESSMENT_MAX_START_WINDOW_HOURS,
  ASSESSMENT_MIN_START_WINDOW_HOURS,
  ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES,
  ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES,
} from "@/lib/constants/assessments";
import {
  ASSESSMENT_EVAL_AI_DIGEST_GOAL_MAX_CHARS,
  ASSESSMENT_EVAL_AI_DIGEST_ITEM_MAX_CHARS,
  ASSESSMENT_EVAL_AI_DIGEST_MAX_ITEMS,
  ASSESSMENT_EVAL_AI_ROLLUP_MAX_ITEMS,
  ASSESSMENT_EVAL_EVIDENCE_KEY_MAX_CHARS,
  ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM,
  ASSESSMENT_EVAL_QUOTE_MAX_CHARS,
  ASSESSMENT_EVAL_SUMMARY_MAX_CHARS,
  DEFAULT_EVAL_OUTPUT_LIMITS,
} from "@/lib/constants/assessment-evals";
import {
  AI_BUDGET_MAX_USD,
  AI_BUDGET_MIN_USD,
  ORGANIZATION_AI_KEY_MAX_CHARACTERS,
} from "@/lib/constants/ai-keys";
import {
  CAPTURE_EVENT_CURSOR_PATTERN,
  CAPTURE_QUERY_LIST_LIMIT_MAX,
  CAPTURE_QUERY_MAX_KEYS,
} from "@/lib/constants/capture";
import {
  CODE_REVIEW_ERROR_TAIL_CHARS,
  CODE_REVIEW_EVENT_TARGET_MAX_CHARS,
  CODE_REVIEW_MAX_CITATION_LINES,
  CODE_REVIEW_OUTPUT_LIMITS,
} from "@/lib/constants/code-review";
import {
  COMPANY_CONTEXT_SEARCH_MAX_LIMIT,
  COMPANY_CONTEXT_SEARCH_QUERY_MAX_CHARS,
  URL_SOURCE_MAX_DEPTH_CAP,
  URL_SOURCE_MAX_PAGES_CAP,
  URL_SOURCE_MAX_PATH_PREFIX_LENGTH,
  URL_SOURCE_MAX_URL_LENGTH,
} from "@/lib/constants/company-context";
import { GITHUB_REPOSITORY_FULL_NAME_PATTERN } from "@/lib/constants/github";
import {
  HARNESS_COMPACT_SUMMARY_MAX_CHARS,
  HARNESS_EVENT_DETAIL_MAX_CHARS,
  HARNESS_EVENT_LABEL_MAX_CHARS,
  HARNESS_GIT_NAME_MAX_CHARS,
  HARNESS_GIT_WORKTREE_KEY_PATTERN,
  HARNESS_RECENT_AGENT_WRITES_LIMIT,
} from "@/lib/constants/harness";
import { ROLE_CANDIDATE_NOTE_MAX_CHARACTERS } from "@/lib/constants/role-candidates";
import {
  ROLE_DESCRIPTION_MAX_CHARACTERS,
  ROLE_NAME_MAX_CHARACTERS,
} from "@/lib/constants/roles";
import {
  ORGANIZATION_JOIN_LINK_MAX_TTL_SECONDS,
  ORGANIZATION_JOIN_LINK_ROLES,
  ORGANIZATION_NAME_MAX_CHARACTERS,
  ORGANIZATION_RESERVED_SLUGS,
} from "@/lib/constants/organizations";
import { SEARCH_QUERY_MAX_CHARACTERS } from "@/lib/constants/search";
import {
  GIT_SHA_PATTERN,
  WORKBENCH_BRANCH_PUSH_MAX_SHAS,
  WORKBENCH_FILE_PATH_MAX_CHARS,
  WORKBENCH_AGENT_TOKEN_MAX_CHARS,
  WORKBENCH_AGENT_TOKEN_MIN_CHARS,
  WORKBENCH_IPC_COMMAND_BASE64_MAX_CHARS,
  WORKBENCH_PROMPT_TEXT_MAX_CHARS,
  WORKBENCH_PROTOCOL_VERSION,
  WORKBENCH_REMOTE_BRANCH_REF_PREFIX,
  WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS,
  WORKBENCH_TELEMETRY_MAX_DURATION_MS,
  WORKBENCH_TERMINAL_COMMAND_MAX_CHARS,
  WORKBENCH_TERMINAL_INPUT_MAX_CHARS,
  WORKBENCH_TERMINAL_MAX_DIMENSION,
  WORKBENCH_WORKTREE_NAME_MAX_CHARS,
} from "@/lib/constants/workbench";
import { CLAIM_VERDICTS_REQUIRING_CITATION } from "@/lib/constants/verification";
import {
  CRITERION_ANSWER_CITATIONS_MAX,
  SUCCESS_CRITERIA_MAX,
  SUCCESS_CRITERION_TEXT_MAX_CHARS,
} from "@/lib/constants/success-criteria";
import {
  CriterionVerdict,
  SuccessCriterionLintKind,
  SuccessCriterionPriority,
} from "@/lib/enums/success-criteria";
import {
  RoleAssessmentCreateIntent,
  RoleAssessmentStatus,
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentKind,
  AssessmentProvisioningOutcome,
  AssessmentProvisioningStep,
  AssessmentProvisioningStreamEvent,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import {
  AssessmentEval,
  AiCollaborationDimension,
  CodeDimension,
  EngineeringProcessDimension,
  EvalRunEventKind,
} from "@/lib/enums/assessment-evals";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import {
  AssessmentRecordingEndReason,
  AssessmentRecordingKind,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import { ChunkType } from "@/lib/enums/chunks";
import {
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import {
  AgentSpanKind,
  AgentTurnOutcome as CaptureAgentTurnOutcome,
  CaptureAnnotationKind,
  CaptureBodyField,
  CaptureEventKind,
  PromptIntent,
  PromptScope,
  RecordingObservationItem,
} from "@/lib/enums/capture";
import { CaptureTurnVerification } from "@/lib/enums/capture-query";
import {
  CodeReviewSlotOutcome,
  CodeReviewToolCallStatus,
  CodeReviewToolKind,
  CodeReviewTurnKind,
} from "@/lib/enums/code-review";
import {
  CompanyDocumentType,
  CompanySourceKind,
  UrlSourceMode,
} from "@/lib/enums/company-context";
import {
  ClaudeCompactTrigger,
  ClaudeHookEventName,
  ClaudeQueuedCommandMode,
  HarnessHookTransport,
  HarnessTokenPurpose,
  SnapshotBoundary,
} from "@/lib/enums/harness";
import {
  ClaimType,
  ClaimVerdict,
  ClaimVerifiability,
} from "@/lib/enums/claims";
import {
  ResumeBlockKind,
  ResumeSuggestionSeverity,
} from "@/lib/enums/resume-revision";
import { GoldenQueryShape, RelevanceGrade } from "@/lib/enums/eval";
import {
  AgentClientFrameKind,
  AgentCredentialStatus,
  AgentMessageRole,
  AgentProviderKind,
  AgentServerFrameKind,
  AgentSessionStatus,
  AgentStreamEventKind,
  AgentSystemNoteKind,
  AgentTranscriptEntryKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
  AssessmentSessionEventKind,
  ContextCompactionPhase,
  ControlClientFrameKind,
  ControlServerFrameKind,
  DaemonIpcEventKind,
  DiffFileStatus,
  DiffRefreshReason,
  FileChangeReason,
  FsClientFrameKind,
  FsServerFrameKind,
  PreviewBindScope,
  ReasoningEvidenceKind,
  SandboxProviderKind,
  SandboxPurpose,
  SandboxTerminationReason,
  TelemetrySurface,
  TerminalClientFrameKind,
  TerminalClosedReason,
  TerminalServerFrameKind,
  WorkbenchBootstrapStage,
  WorkbenchChannel,
  WorkbenchPane,
  WorkbenchTabKind,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { GithubSetupAction } from "@/lib/enums/github-app";
import {
  CopilotActionDecision,
  CopilotActionKind,
  CopilotActionStatus,
  CopilotClientFrameKind,
  CopilotCompareField,
  CopilotCompareKind,
  CopilotEntityKind,
  CopilotHistoryScope,
  CopilotMessagePayloadKind,
  CopilotServerFrameKind,
  CopilotThreadAccess,
  CopilotToolName,
} from "@/lib/enums/copilot";
import {
  COPILOT_ACCESS_TOKEN_AUDIENCE,
  COPILOT_BRIEF_MAX_BODY_EDITS,
  COPILOT_CANDIDATE_QUERY_MAX_CHARS,
  COPILOT_COMPARE_FIELDS,
  COPILOT_COMPARE_MAX_SUBJECTS,
  COPILOT_COMPARE_MIN_SUBJECTS,
  COPILOT_ENTITY_SEARCH_LIMIT_MAX,
  COPILOT_ENTITY_SEARCH_QUERY_MAX_CHARS,
  COPILOT_FOCUS_MAX_REFS,
  COPILOT_LIST_LIMIT_MAX,
  COPILOT_MESSAGE_MAX_CHARS,
  COPILOT_PROTOCOL_VERSION,
  COPILOT_SEARCH_LIMIT_MAX,
  COPILOT_SEARCH_QUERY_MAX_CHARS,
} from "@/lib/constants/copilot";
import { RoleCandidateStatus } from "@/lib/enums/role-candidates";
import { UserPrimaryIntent } from "@/lib/enums/onboarding";
import { OrganizationRole } from "@/lib/enums/organizations";
import { RoleCategory, RoleStatus } from "@/lib/enums/roles";
import {
  SimulationAudioOutput,
  SimulationCallClientFrameKind,
  SimulationCallEndReason,
  SimulationCallErrorCode,
  SimulationCallOutcome,
  SimulationCallPhase,
  SimulationCallServerFrameKind,
  SimulationCallTokenPurpose,
  SimulationConversationEventKind,
  SimulationExerciseType,
  SimulationPersonaTemperament,
  SimulationPersonaTool,
  SimulationPersonaVoice,
  SimulationSpeaker,
} from "@/lib/enums/simulations";
import {
  SIMULATION_BRIEF_POLICIES_MAX_CHARS,
  SIMULATION_BRIEF_ROLE_MAX_CHARS,
  SIMULATION_BRIEF_SITUATION_MAX_CHARS,
  SIMULATION_CALL_MAX_MINUTES,
  SIMULATION_CALL_MIN_MINUTES,
  SIMULATION_CALLER_BACKGROUND_MAX_CHARS,
  SIMULATION_CALLER_NAME_MAX_CHARS,
  SIMULATION_CALLER_OPENING_LINE_MAX_CHARS,
  SIMULATION_CALLER_SPEAKING_STYLE_MAX_CHARS,
  SIMULATION_CALL_TOKEN_AUDIENCE,
  SIMULATION_CALLER_WANTS_MAX_CHARS,
  SIMULATION_HANGS_UP_MAX_CHARS,
  SIMULATION_HIDDEN_FACT_MAX_CHARS,
  SIMULATION_HIDDEN_FACT_REVEAL_MAX_CHARS,
  SIMULATION_HIDDEN_FACTS_MAX,
  SIMULATION_MUST_DO_MAX,
  SIMULATION_MUST_DO_MAX_CHARS,
  SIMULATION_OFFER_MAX_CHARS,
  SIMULATION_OFFERS_MAX,
  SIMULATION_PERSONA_MOOD_MAX,
  SIMULATION_PERSONA_MOOD_MIN,
  SIMULATION_PERSONA_MOOD_REASON_MAX_CHARS,
  SIMULATION_REACTION_MAX_CHARS,
  SIMULATION_RESOLUTION_MAX_CHARS,
  SIMULATION_RESOLUTIONS_MAX,
  SIMULATION_TIME_LIMIT_MAX_MINUTES,
  SIMULATION_TIME_LIMIT_MIN_MINUTES,
  SIMULATION_TITLE_MAX_CHARS,
} from "@/lib/constants/simulations";
import {
  SearchIntentFacet,
  SearchStage,
  SearchStreamEvent,
} from "@/lib/enums/search-terminal";
import { ASSESSMENT_ACTIVITY_STREAM_TOKEN_AUDIENCE } from "@/lib/constants/assessment-activity";
import {
  AssessmentActivitySignalSource,
  AssessmentActivityStreamEvent,
} from "@/lib/enums/assessment-activity";
import { normalizeLegacyEvalList } from "@/lib/helpers/assessment-evals/normalize-legacy-eval-list";
import { isValidTimeZone } from "@/lib/helpers/common/is-valid-time-zone";
import { toOrganizationSlug } from "@/lib/helpers/organizations/to-organization-slug";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import { readClaimEvidenceBundleDefect } from "@/lib/helpers/verification/read-claim-evidence-bundle-defect";
import type { BuildEvalJudgeOutputSchemaInput } from "@/lib/types/assessment-evals";
// Type-only, so the cycle with types/capture.ts (which imports span details from
// here) is erased at compile time and never reaches the bundle.
import type {
  PromptIntentLabel,
  RecordingObservationValue,
} from "@/lib/types/capture";
import type { ClaimEvidenceBundle, VerifiableClaim } from "@/lib/types/claims";
// Type-only, so the cycle with types/role candidates.ts (which imports the terminal shapes
// from here) is erased at compile time and never reaches the bundle.
import type { CandidateRoleSummary } from "@/lib/types/role-candidates";
// Type-only, so the cycle with types/search.ts (which imports SearchIntent from
// here) is erased at compile time and never reaches the bundle.
import type { CitedEvidence, ScoreBreakdown } from "@/lib/types/search";

// /////////////////////////////////////////////
/* Auth forms */
// /////////////////////////////////////////////
// These gate the browser only — Better Auth revalidates every field server-side,
// so a bypass costs a worse error message, not a bad row.

/** Credentials the sign-in form submits. */
export const signInSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});
export type SignInInput = z.infer<typeof signInSchema>;

/** Fields the email and password sign-up form submits. */
export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  email: z.email("Enter a valid email address"),
  // Mirrors Better Auth's own minPasswordLength/maxPasswordLength defaults, so
  // the browser and the server never disagree about which passwords are valid.
  password: z
    .string()
    .min(8, "Use at least 8 characters")
    .max(128, "Use at most 128 characters"),
});
export type SignUpInput = z.infer<typeof signUpSchema>;

/** Email and post-sign-in destination for a sign-in link request. */
export const signInLinkRequestSchema = z.object({
  // Trimmed before the format check: the service normalises, but only a value
  // that reaches it can be normalised.
  email: z.string().trim().pipe(z.email("Enter a valid email address")),
  callbackPath: z.string(),
});
export type SignInLinkRequestInput = z.infer<typeof signInLinkRequestSchema>;

// /////////////////////////////////////////////
/* Resume ingestion */
// /////////////////////////////////////////////

/** Metadata the browser declares to be handed a signed upload URL. */
export const resumeUploadRequestSchema = z.object({
  originalFilename: z.string().trim().min(1, "Choose a file").max(255),
  contentType: z.string().min(1),
  byteSize: z.number().int().positive(),
});
export type ResumeUploadRequest = z.infer<typeof resumeUploadRequestSchema>;

/** Identifies the resume whose bytes have finished uploading. */
export const resumeUploadConfirmationSchema = z.object({
  resumeId: z.string().min(1),
});
export type ResumeUploadConfirmation = z.infer<
  typeof resumeUploadConfirmationSchema
>;

// /////////////////////////////////////////////
/* Company context */
// /////////////////////////////////////////////

/** A URL source: one page, or a bounded same-origin crawl under it. */
export const urlCompanySourceConfigSchema = z.object({
  kind: z.literal(CompanySourceKind.Url),
  /** Normalized on create; the crawl's seed and origin. */
  url: z.url({ protocol: /^https?$/ }).max(URL_SOURCE_MAX_URL_LENGTH),
  mode: z.enum(UrlSourceMode),
  maxDepth: z.number().int().min(0).max(URL_SOURCE_MAX_DEPTH_CAP),
  maxPages: z.number().int().min(1).max(URL_SOURCE_MAX_PAGES_CAP),
  /** Only crawl paths under this prefix, e.g. "/blog/"; null crawls the whole origin. */
  includePathPrefix: z
    .string()
    .startsWith("/")
    .max(URL_SOURCE_MAX_PATH_PREFIX_LENGTH)
    .nullable(),
  /** What every document from this source is filed as. */
  documentType: z.enum(CompanyDocumentType),
});
export type UrlCompanySourceConfig = z.infer<
  typeof urlCompanySourceConfigSchema
>;

/** What a company source ingests, validated per kind; auth lives on a connection, never here. */
export const companySourceConfigSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal(CompanySourceKind.Upload) }),
  urlCompanySourceConfigSchema,
]);
export type CompanySourceConfig = z.infer<typeof companySourceConfigSchema>;

/** Where a pull source's sync left off; opaque to everything but its adapter. */
export const companySourceSyncCursorSchema = z.record(z.string(), z.json());
export type SourceSyncCursor = z.infer<typeof companySourceSyncCursorSchema>;

/** What decides whether a crawled page changed without re-ingesting it. */
export const urlPageValidatorsSchema = z.object({
  etag: z.string().nullable(),
  lastModified: z.string().nullable(),
  /** sha256 of the extracted text, so a changed CSRF token isn't a changed page. */
  fingerprint: z.string(),
  /** When this fingerprint was first seen; the listing's sourceUpdatedAt. */
  changedAt: z.iso.datetime(),
});
export type UrlPageValidators = z.infer<typeof urlPageValidatorsSchema>;

/** One robots.txt Allow or Disallow line from the group that applies to us. */
export const robotsRuleSchema = z.object({
  isAllow: z.boolean(),
  pattern: z.string(),
});
export type RobotsRule = z.infer<typeof robotsRuleSchema>;

/** A parsed robots.txt, reduced to the group that applies to our user agent. */
export const robotsPolicySchema = z.object({
  rules: z.array(robotsRuleSchema),
  crawlDelayMs: z.number().int().nonnegative().nullable(),
  sitemaps: z.array(z.string()),
});
export type RobotsPolicy = z.infer<typeof robotsPolicySchema>;

/** A queued URL and how deep it was found. */
export const urlFrontierEntrySchema = z.object({
  url: z.string(),
  depth: z.number().int().nonnegative(),
});
export type UrlFrontierEntry = z.infer<typeof urlFrontierEntrySchema>;

/** One full crawl in progress. */
export const urlCrawlPassSchema = z.object({
  startedAt: z.iso.datetime(),
  /** The seed's origin after redirects. */
  origin: z.string(),
  robots: robotsPolicySchema,
  /** The BFS queue. */
  frontier: z.array(urlFrontierEntrySchema),
  /** Normalized URLs queued or fetched this pass, so nothing is enqueued twice. */
  visited: z.array(z.string()),
  /** Pages that answered this pass, keyed by externalId, with fresh validators. */
  observed: z.record(z.string(), urlPageValidatorsSchema),
  /** externalIds that failed transiently this pass; kept, never tombstoned. */
  retained: z.array(z.string()),
});
export type UrlCrawlPass = z.infer<typeof urlCrawlPassSchema>;

/** A URL source's crawl state, persisted in company_source.sync_cursor; never a step output. */
export const urlSourceCursorSchema = z.object({
  version: z.literal(1),
  /** Null between passes. */
  pass: urlCrawlPassSchema.nullable(),
  /** Pages the last completed pass kept, keyed by externalId, with their change validators. */
  known: z.record(z.string(), urlPageValidatorsSchema),
  /** externalIds missing from the last completed pass; deleted if they are missing again. */
  missingOnce: z.array(z.string()),
});
export type UrlSourceCursor = z.infer<typeof urlSourceCursorSchema>;

/** Metadata a manager declares to be handed a signed company-document upload URL. */
export const companyDocumentUploadRequestSchema = z.object({
  organizationId: z.string().min(1),
  originalFilename: z.string().trim().min(1, "Choose a file").max(255),
  contentType: z.string(),
  byteSize: z.number().int().positive(),
});
export type CompanyDocumentUploadRequest = z.infer<
  typeof companyDocumentUploadRequestSchema
>;

/** Identifies one company document inside a workspace. */
export const companyDocumentIdSchema = z.object({
  organizationId: z.string().min(1),
  documentId: z.string().min(1),
});
export type CompanyDocumentIdInput = z.infer<typeof companyDocumentIdSchema>;

/** Identifies one company source inside a workspace. */
export const companySourceIdSchema = z.object({
  organizationId: z.string().min(1),
  sourceId: z.string().min(1),
});
export type CompanySourceIdInput = z.infer<typeof companySourceIdSchema>;

// Depth and page count are optional: the service fills the mode's defaults.
/** What a manager enters to add a URL source. */
export const createUrlCompanySourceSchema = z.object({
  organizationId: z.string().min(1),
  url: z.string().trim().min(1, "Enter a URL").max(URL_SOURCE_MAX_URL_LENGTH),
  mode: z.enum(UrlSourceMode),
  maxDepth: z.number().int().min(1).max(URL_SOURCE_MAX_DEPTH_CAP).optional(),
  maxPages: z.number().int().min(1).max(URL_SOURCE_MAX_PAGES_CAP).optional(),
  isScopedToPath: z.boolean(),
  documentType: z.enum(CompanyDocumentType),
});
export type CreateUrlCompanySourceInput = z.infer<
  typeof createUrlCompanySourceSchema
>;

/** Re-labels one company document's type. */
export const companyDocumentTypeUpdateSchema = z.object({
  organizationId: z.string().min(1),
  documentId: z.string().min(1),
  documentType: z.enum(CompanyDocumentType),
});
export type CompanyDocumentTypeUpdate = z.infer<
  typeof companyDocumentTypeUpdateSchema
>;

/** A scanned company document read into markdown by the multimodal parser. */
export const companyDocumentTranscriptionSchema = z.object({
  markdown: z.string(),
});
export type CompanyDocumentTranscription = z.infer<
  typeof companyDocumentTranscriptionSchema
>;

/** One situating line per chunk ordinal, written for a batch of company document chunks. */
export const companyChunkContextResponseSchema = z.object({
  lines: z.array(z.object({ ordinal: z.number().int(), line: z.string() })),
});
export type CompanyChunkContextResponse = z.infer<
  typeof companyChunkContextResponseSchema
>;

// Nullable, never optional: strict outputs mark every property required, so the
// model emits null and `.optional()` would reject it on every dateless resume.

// URLs are stored exactly as the resume prints them, never validated: resumes
// write "github.com/ada" without a scheme constantly, and a rejection costs
// three paid retries on the very documents most likely to carry links.

/** Structured resume content, exactly as the parse model must return it. */
export const parsedResumeSchema = z.object({
  /** The candidate's own opening paragraph; null when the resume has none. */
  summary: z.string().nullable(),
  experiences: z.array(
    z.object({
      companyName: z.string(),
      title: z.string(),
      /** "YYYY", "YYYY-MM", or "YYYY-MM-DD"; null when the resume states none. */
      startedOn: z.string().nullable(),
      endedOn: z.string().nullable(),
      isCurrent: z.boolean(),
      description: z.string().nullable(),
    }),
  ),
  /**
   * Bare names, not `{ name }` objects. The one-field wrapper carried no
   * information on the wire and only mirrored the DB column, and small models
   * dropped it often enough to fail every retry on an otherwise fine resume.
   */
  skills: z.array(z.string()),
  education: z.array(
    z.object({
      institution: z.string(),
      credential: z.string().nullable(),
      fieldOfStudy: z.string().nullable(),
      startedOn: z.string().nullable(),
      endedOn: z.string().nullable(),
    }),
  ),
  projects: z.array(
    z.object({
      name: z.string(),
      description: z.string().nullable(),
      /** Verbatim, scheme or not; normalized only when an href is built. */
      url: z.string().nullable(),
      startedOn: z.string().nullable(),
      endedOn: z.string().nullable(),
    }),
  ),
  certifications: z.array(
    z.object({
      name: z.string(),
      issuer: z.string().nullable(),
      issuedOn: z.string().nullable(),
      credentialUrl: z.string().nullable(),
    }),
  ),
  links: z.array(
    z.object({
      /** What the resume calls the link, such as "GitHub" or "Portfolio". */
      label: z.string(),
      url: z.string(),
    }),
  ),
});
export type ParsedResume = z.infer<typeof parsedResumeSchema>;

// /////////////////////////////////////////////
/* Candidate profile */
// /////////////////////////////////////////////

// An emptied field persists as null rather than "", so a cleared headline reads
// the same as one that was never written.
/** The headline, location, and experience a candidate edits on their profile. */
export const candidateProfileDetailsSchema = z.object({
  headline: z
    .string()
    .trim()
    .max(120)
    .transform((value) => (value === "" ? null : value))
    .nullable(),
  location: z
    .string()
    .trim()
    .max(120)
    .transform((value) => (value === "" ? null : value))
    .nullable(),
  yearsExperience: z.number().int().min(0).max(80).nullable(),
});
export type CandidateProfileDetailsInput = z.infer<
  typeof candidateProfileDetailsSchema
>;

// /////////////////////////////////////////////
/* Resume revision */
// /////////////////////////////////////////////

/** Improvement suggestions for one resume, exactly as the analysis model returns them. */
export const resumeAnalysisSchema = z.object({
  /** Two or three plain sentences on how the resume reads overall. */
  overallAssessment: z.string(),
  suggestions: z.array(
    z.object({
      /** The block the suggestion is written about; null for the resume as a whole. */
      blockKind: z.enum(ResumeBlockKind).nullable(),
      /** 1-based number after the "#" on the block id; null for one-off blocks. */
      entryNumber: z.number().int().nullable(),
      severity: z.enum(ResumeSuggestionSeverity),
      issue: z.string(),
      recommendation: z.string(),
      /** Drop-in replacement text, or null when the fix is not a rewrite. */
      suggestedText: z.string().nullable(),
      /** Verbatim quote the suggestion targets, so the gutter can anchor it. */
      sourceQuote: z.string().nullable(),
    }),
  ),
});
export type ResumeAnalysis = z.infer<typeof resumeAnalysisSchema>;

// The analysis column is jsonb behind a compile-time cast, so a row written
// before suggestions carried anchors would otherwise rehydrate as undefined.
/** One stored suggestion, revalidated on the way out of the database. */
export const storedResumeSuggestionSchema = z.object({
  id: z.string().min(1),
  anchor: z
    .object({
      kind: z.enum(ResumeBlockKind),
      entryIndex: z.number().int().min(0),
    })
    .nullable(),
  resumeExperienceId: z.string().nullable(),
  severity: z.enum(ResumeSuggestionSeverity),
  issue: z.string(),
  recommendation: z.string(),
  suggestedText: z.string().nullable(),
  sourceQuote: z.string().nullable(),
});

// An emptied date persists as null, same as candidateProfileDetailsSchema, so a
// cleared field reads as unknown rather than failing the pattern check.
/** A partial date as the edit form submits it: "YYYY", "YYYY-MM", or "YYYY-MM-DD". */
const revisionDateSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === "" || RESUME_REVISION_DATE_PATTERN.test(value),
    "Use YYYY, YYYY-MM, or YYYY-MM-DD",
  )
  .transform((value) => (value === "" ? null : value))
  .nullable();

/** A single-line draft field that persists an emptied value as null. */
const revisionOptionalLineSchema = z
  .string()
  .trim()
  .max(RESUME_REVISION_MAX_FIELD_CHARACTERS)
  .transform((value) => (value === "" ? null : value))
  .nullable();

// Length-capped but never shape-checked, for the same reason the parse schema
// leaves URLs alone: a candidate's own "github.com/ada" is not an error.
/** A draft URL field, kept exactly as written and emptied to null. */
const revisionOptionalUrlSchema = z
  .string()
  .trim()
  .max(RESUME_REVISION_MAX_URL_CHARACTERS)
  .transform((value) => (value === "" ? null : value))
  .nullable();

/** The edited resume content a candidate submits from the revise form. */
export const resumeRevisionDraftSchema = z.object({
  summary: z
    .string()
    .trim()
    .max(RESUME_REVISION_MAX_SUMMARY_CHARACTERS)
    .transform((value) => (value === "" ? null : value))
    .nullable(),
  experiences: z
    .array(
      z.object({
        /** The resume_experience row this entry started from; null for a new entry. */
        sourceExperienceId: z.string().min(1).nullable(),
        companyName: z
          .string()
          .trim()
          .min(1, "Enter the company name")
          .max(RESUME_REVISION_MAX_FIELD_CHARACTERS),
        title: z
          .string()
          .trim()
          .min(1, "Enter the role title")
          .max(RESUME_REVISION_MAX_FIELD_CHARACTERS),
        startedOn: revisionDateSchema,
        endedOn: revisionDateSchema,
        isCurrent: z.boolean(),
        description: z
          .string()
          .trim()
          .max(RESUME_REVISION_MAX_DESCRIPTION_CHARACTERS)
          .transform((value) => (value === "" ? null : value))
          .nullable(),
      }),
    )
    .max(RESUME_REVISION_MAX_EXPERIENCES),
  skills: z
    .array(
      z.object({
        name: z
          .string()
          .trim()
          .min(1, "Enter the skill")
          .max(RESUME_REVISION_MAX_FIELD_CHARACTERS),
      }),
    )
    .max(RESUME_REVISION_MAX_SKILLS),
  education: z
    .array(
      z.object({
        institution: z
          .string()
          .trim()
          .min(1, "Enter the institution")
          .max(RESUME_REVISION_MAX_FIELD_CHARACTERS),
        credential: revisionOptionalLineSchema,
        fieldOfStudy: revisionOptionalLineSchema,
        startedOn: revisionDateSchema,
        endedOn: revisionDateSchema,
      }),
    )
    .max(RESUME_REVISION_MAX_EDUCATION),
  projects: z
    .array(
      z.object({
        name: z
          .string()
          .trim()
          .min(1, "Enter the project name")
          .max(RESUME_REVISION_MAX_FIELD_CHARACTERS),
        description: z
          .string()
          .trim()
          .max(RESUME_REVISION_MAX_DESCRIPTION_CHARACTERS)
          .transform((value) => (value === "" ? null : value))
          .nullable(),
        url: revisionOptionalUrlSchema,
        startedOn: revisionDateSchema,
        endedOn: revisionDateSchema,
      }),
    )
    .max(RESUME_REVISION_MAX_PROJECTS),
  certifications: z
    .array(
      z.object({
        name: z
          .string()
          .trim()
          .min(1, "Enter the certification")
          .max(RESUME_REVISION_MAX_FIELD_CHARACTERS),
        issuer: revisionOptionalLineSchema,
        issuedOn: revisionDateSchema,
        credentialUrl: revisionOptionalUrlSchema,
      }),
    )
    .max(RESUME_REVISION_MAX_CERTIFICATIONS),
  links: z
    .array(
      z.object({
        label: z
          .string()
          .trim()
          .min(1, "Enter the link label")
          .max(RESUME_REVISION_MAX_FIELD_CHARACTERS),
        url: z
          .string()
          .trim()
          .min(1, "Enter the link address")
          .max(RESUME_REVISION_MAX_URL_CHARACTERS),
      }),
    )
    .max(RESUME_REVISION_MAX_LINKS),
});
export type ResumeRevisionDraft = z.infer<typeof resumeRevisionDraftSchema>;

// Some actions read the caller's own resume rather than any client input, so
// their schema only has to accept the empty argument they are called with.
/** The contract for an action whose only input is who is signed in. */
export const argumentlessActionSchema = z.object({});

/** Identifies the revision an action operates on. */
export const resumeRevisionIdSchema = z.object({
  revisionId: z.string().min(1),
});
export type ResumeRevisionIdInput = z.infer<typeof resumeRevisionIdSchema>;

/** A draft submission: which revision it belongs to, and the edited content. */
export const resumeRevisionDraftSaveSchema = z.object({
  revisionId: z.string().min(1),
  draft: resumeRevisionDraftSchema,
});
export type ResumeRevisionDraftSaveInput = z.infer<
  typeof resumeRevisionDraftSaveSchema
>;

// /////////////////////////////////////////////
/* Claim extraction */
// /////////////////////////////////////////////

/**
 * Atomic claims decomposed from one batch of resume experiences. The model
 * emits neither dates nor row ids: both are set from the experience row, which
 * removes the largest hallucination surface this stage would otherwise have.
 */
export const extractedClaimsSchema = z.object({
  claims: z.array(
    z.object({
      /** 1-based position of the experience in the prompt this claim came from. */
      experienceNumber: z.number().int(),
      claimType: z.enum(ClaimType),
      verifiability: z.enum(ClaimVerifiability),
      statement: z.string(),
      subject: z.string(),
      sourceQuote: z.string(),
    }),
  ),
});
export type ExtractedClaims = z.infer<typeof extractedClaimsSchema>;

/**
 * Verifiability labels for a candidate's listed skills. The model only ever
 * classifies here — every string written to the row comes from the skill row,
 * so a bare list cannot become invented prose.
 */
export const classifiedSkillsSchema = z.object({
  skills: z.array(
    z.object({
      name: z.string(),
      claimType: z.enum(ClaimType),
      verifiability: z.enum(ClaimVerifiability),
    }),
  ),
});
export type ClassifiedSkills = z.infer<typeof classifiedSkillsSchema>;

// /////////////////////////////////////////////
/* Claim adjudication */
// /////////////////////////////////////////////

/**
 * One verdict on one claim. The model cites the numbers written on the evidence
 * tags rather than row ids: a number is checkable against a known range, which
 * makes an unresolvable citation impossible rather than merely unlikely.
 */
export const claimAdjudicationSchema = z
  .object({
    verdict: z.enum(ClaimVerdict),
    // Deliberately unbounded here. Numeric minimum and maximum are the JSON
    // Schema keywords providers most often ignore, and a parse failure costs a
    // whole completion, so the range is enforced on read instead.
    /** Evidence strength, not verdict strength. Clamped into 0..1 on read. */
    confidence: z.number(),
    rationale: z.string(),
    /** 1-based numbers off the <repository> tags in the prompt. */
    citedRepositoryNumbers: z.array(z.number().int()),
    /** 1-based numbers off the <commit> tags in the prompt. */
    citedCommitNumbers: z.array(z.number().int()),
  })
  // A refinement rather than a post-call check: the completion helper feeds the
  // failure back as a correction turn. `unsupported` is exempt because it is by
  // definition the verdict reached when there was nothing to cite.
  .refine(
    (adjudication) =>
      !CLAIM_VERDICTS_REQUIRING_CITATION.includes(adjudication.verdict) ||
      adjudication.citedRepositoryNumbers.length +
        adjudication.citedCommitNumbers.length >
        0,
    { error: "a verdict resting on positive evidence must cite it" },
  );
export type ClaimAdjudication = z.infer<typeof claimAdjudicationSchema>;

// /////////////////////////////////////////////
/* Decision models */
// /////////////////////////////////////////////

/** A System One model's answer to one pick-one question. */
export const decisionChoiceAnswerSchema = z.object({
  type: z.literal(DecisionQuestionType.Choice),
  /** The highest-probability option, keyed as it was in the question's criteria. */
  choice: z.string(),
  /** Every option mapped to its probability; the values sum to one. */
  probabilities: z.record(z.string(), z.number()),
  /** Certainty derived from the shape of the distribution, not the pick's own share. */
  confidence: z.number(),
});
export type DecisionChoiceAnswer = z.infer<typeof decisionChoiceAnswerSchema>;

// Answers are left unparsed here so usage can be read and billed first: a
// response whose answer is unusable was still charged for.
/** The envelope OpenRouter's System One endpoint returns. */
export const systemOneResponseSchema = z.object({
  model: z.string(),
  /** OpenRouter's serving provider; absent on TypeSafe's own endpoint. */
  provider: z.string().nullish(),
  answers: z.record(z.string(), z.unknown()),
  usage: z.object({
    input_tokens: z.number(),
    output_tokens: z.number(),
    /** OpenRouter credits, one to the dollar; absent when unreported. */
    cost: z.number().nullish(),
  }),
});
export type SystemOneResponse = z.infer<typeof systemOneResponseSchema>;

// /////////////////////////////////////////////
/* Commit clustering */
// /////////////////////////////////////////////

/**
 * Prose describing one repository quarter's work. Only the prose is asked for:
 * the repository, the window, and the commit count are rendered from rows we
 * already hold, so the model cannot misstate them.
 */
export const commitClusterSummarySchema = z.object({
  summary: z.string(),
});
export type CommitClusterSummary = z.infer<typeof commitClusterSummarySchema>;

// /////////////////////////////////////////////
/* Event streams */
// /////////////////////////////////////////////

/** The payload carried by the envelope's reserved error event. */
export const eventStreamErrorSchema = z.object({
  message: z.string(),
});
export type EventStreamError = z.infer<typeof eventStreamErrorSchema>;

// /////////////////////////////////////////////
/* Search */
// /////////////////////////////////////////////

/** The raw recruiter query, as the search page hands it to the pipeline. */
export const searchQuerySchema = z.object({
  query: z.string().trim().min(1).max(SEARCH_QUERY_MAX_CHARACTERS),
});
export type SearchQueryInput = z.infer<typeof searchQuerySchema>;

/**
 * Recruiter prose split into the filters that constrain retrieval and the phrase
 * that gets embedded. Arrays are required and possibly empty rather than
 * nullable: an omitted key and an invented filter are the same failure, and an
 * invented filter silently removes matching people with nothing to point at.
 */
export const searchIntentSchema = z.object({
  /** The capability being searched for, embedded and used as the full-text query. */
  semanticQuery: z.string(),
  /** Copied as the recruiter typed them; canonicalised in code, not by the model. */
  languages: z.array(z.string()),
  // Deliberately unbounded. Numeric minimum is among the JSON Schema keywords
  // providers most often ignore, and a parse failure costs a whole completion,
  // so the range is repaired on read instead.
  minYearsExperience: z.number().nullable(),
  locations: z.array(z.string()),
  /** Assertions the recruiter wants checked against evidence, phrased as claims. */
  claimsToVerify: z.array(z.string()),
  /** Preferences that are not constraints, so nothing filters on them. */
  softSignals: z.array(z.string()),
});
export type SearchIntent = z.infer<typeof searchIntentSchema>;

/** Whether the signed-in candidate wants to appear in recruiter search. */
export const searchVisibilitySchema = z.object({
  isSearchable: z.boolean(),
});
export type SearchVisibilityInput = z.infer<typeof searchVisibilitySchema>;

// /////////////////////////////////////////////
/* Search terminal stream */
// /////////////////////////////////////////////
// The wire contract for /api/search/stream. Deliberately narrower than the
// in-memory SearchResult: recall carries 50 hydrated candidates with full chunk
// text, and none of that is rendered, so sending it would cost payload for
// nothing.

// A filter the recruiter struck off the parse. Intent is derived by a model, so
// a filter cannot be removed by editing the query text — it needs its own param.
/** One removed filter, carried in the URL so the removal stays shareable. */
export const searchIntentDropSchema = z.object({
  facet: z.enum(SearchIntentFacet),
  value: z.string().min(1),
});
export type SearchIntentDrop = z.infer<typeof searchIntentDropSchema>;

/** One adjudicated verdict as the stream carries it. */
export const searchTerminalVerdictSchema = z.object({
  profileClaimId: z.string(),
  claimType: z.enum(ClaimType),
  statement: z.string(),
  subject: z.string(),
  verdict: z.enum(ClaimVerdict),
  confidence: z.number(),
  rationale: z.string(),
  // A Date survives JSON in neither direction, so the wire shape says string
  // rather than leaving it to whatever JSON.stringify happened to produce.
  adjudicatedAt: z.string(),
});
export type SearchTerminalVerdict = z.infer<typeof searchTerminalVerdictSchema>;

/** One matched chunk as the stream carries it, with its text attached. */
export const searchTerminalChunkSchema = z.object({
  id: z.string(),
  chunkType: z.enum(ChunkType),
  content: z.string(),
});
export type SearchTerminalChunk = z.infer<typeof searchTerminalChunkSchema>;

/** One repository or commit a verdict rested on, as something clickable. */
export const searchTerminalEvidenceSchema = z.object({
  label: z.string(),
  url: z.string(),
}) satisfies z.ZodType<CitedEvidence>;
export type SearchTerminalEvidence = z.infer<
  typeof searchTerminalEvidenceSchema
>;

// Public, non-fork repositories only — the service enforces that, and nothing
// here can re-widen it. Every field is a fact off the row rather than a sentence
// about it, because a card renders chips and counts and prose cannot be chipped.
/** One repository a result card renders, already narrowed to what it shows. */
export const searchTerminalRepositorySchema = z.object({
  githubRepositoryId: z.string(),
  /** `owner/name`, matching how a citation already labels a repository. */
  nameWithOwner: z.string(),
  url: z.string(),
  description: z.string().nullable(),
  /** Significant languages, primary first; the raw byte mix never leaves the server. */
  languages: z.array(z.string()),
  topics: z.array(z.string()),
  stargazerCount: z.number(),
  /** Commits by this candidate, never the repository's total. */
  candidateCommitCount: z.number(),
  lastActiveAt: z.string().nullable(),
  /** True when this repository is part of why the candidate surfaced. */
  isMatched: z.boolean(),
});
export type SearchTerminalRepository = z.infer<
  typeof searchTerminalRepositorySchema
>;

/** One ranked person, narrowed to what the terminal renders. */
export const searchTerminalResultSchema = z.object({
  candidateProfileId: z.string(),
  /** Carried so the viewer's own row can say so, rather than appearing unexplained. */
  userId: z.string(),
  name: z.string(),
  headline: z.string().nullable(),
  location: z.string().nullable(),
  yearsExperience: z.number().nullable(),
  finalScore: z.number(),
  // `satisfies` rather than a bare object: these two shapes are carried whole
  // from src/lib/types/search.ts, and a Zod schema cannot be derived from a
  // hand-written type. The constraint makes the copies fail to compile if the
  // originals change, which is the part that would otherwise rot silently.
  scoreBreakdown: z.object({
    relevance: z.number(),
    evidence: z.number(),
    recency: z.number(),
    depth: z.number(),
    contradictionPenalty: z.number(),
  }) satisfies z.ZodType<ScoreBreakdown>,
  claimVerdicts: z.array(searchTerminalVerdictSchema),
  citedEvidence: z.array(searchTerminalEvidenceSchema),
  matchedChunks: z.array(searchTerminalChunkSchema),
  repositories: z.array(searchTerminalRepositorySchema),
});
export type SearchTerminalResult = z.infer<typeof searchTerminalResultSchema>;

// `satisfies` for the same reason the evidence schema uses it: the shape is
// carried whole from src/lib/types/role candidates.ts and cannot be derived from it.
/** One of a candidate's role candidates in this workspace, as the stream carries it. */
export const searchTerminalRoleCandidateSchema = z.object({
  roleCandidateId: z.string(),
  candidateProfileId: z.string(),
  roleId: z.string(),
  roleName: z.string(),
  status: z.enum(RoleCandidateStatus),
}) satisfies z.ZodType<CandidateRoleSummary>;
export type SearchTerminalRoleCandidate = z.infer<
  typeof searchTerminalRoleCandidateSchema
>;

/** Every message the search stream can emit, discriminated by its event name. */
export const searchStreamMessageSchema = z.discriminatedUnion("event", [
  // Only the stage, never a count or a duration: the sentence the page shows
  // lives in SEARCH_STATUS_STAGE_COPY, so it can be reworded without deploying
  // the server, and a count inside it would be the pipeline log in new clothes.
  z.object({
    event: z.literal(SearchStreamEvent.Status),
    stage: z.enum(SearchStage),
  }),
  z.object({
    event: z.literal(SearchStreamEvent.Intent),
    intent: searchIntentSchema,
    /** True when the parse came from Redis rather than a model call. */
    isCached: z.boolean(),
  }),
  z.object({
    event: z.literal(SearchStreamEvent.Warn),
    text: z.string(),
  }),
  // One person per frame, so the first card can paint without waiting for the
  // last person's repositories to serialize.
  z.object({
    event: z.literal(SearchStreamEvent.Result),
    result: searchTerminalResultSchema,
    /** 1-based rank, decided by the server so the client never counts frames. */
    ordinal: z.number().int().positive(),
    // Carried on the frame rather than fetched by the card: a reloaded search
    // shows the badge without a second round trip per person.
    /** This person's role candidates in the workspace that ran the search. */
    roleCandidates: z.array(searchTerminalRoleCandidateSchema),
  }),
  // Sent only when nobody came back. Both counts, because "chunks matched but
  // nobody survived hydration" and "nothing matched at all" look identical on
  // the page, are different bugs, and render nowhere else.
  z.object({
    event: z.literal(SearchStreamEvent.Empty),
    vectorHitCount: z.number(),
    fullTextHitCount: z.number(),
  }),
  z.object({
    event: z.literal(SearchStreamEvent.Failed),
    /** Typed-error copy meant to be read; provider text never reaches here. */
    message: z.string(),
    /** The stage that gave up, so the page can say where the search stopped. */
    stage: z.enum(SearchStage),
  }),
]);
export type SearchStreamMessage = z.infer<typeof searchStreamMessageSchema>;

// /////////////////////////////////////////////
/* Organizations */
// /////////////////////////////////////////////

// Checked on the derived slug rather than the typed name, because the slug is
// what the URL becomes: a name made only of punctuation has no slug at all.
/** The name of a workspace being created. */
export const createOrganizationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter a workspace name")
      .max(ORGANIZATION_NAME_MAX_CHARACTERS),
  })
  .refine(({ name }) => toOrganizationSlug(name).length > 0, {
    message: "Use at least one letter or number",
    path: ["name"],
  })
  .refine(
    ({ name }) =>
      !ORGANIZATION_RESERVED_SLUGS.includes(toOrganizationSlug(name)),
    { message: "That name is reserved; choose another", path: ["name"] },
  );
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

/** Identifies the workspace an action operates on. */
export const organizationIdSchema = z.object({
  organizationId: z.string().min(1),
});
export type OrganizationIdInput = z.infer<typeof organizationIdSchema>;

// No slug here: it is fixed at creation, because every link into the workspace
// carries it.
/** The fields of a workspace its managers may change. */
export const updateOrganizationSchema = z.object({
  organizationId: z.string().min(1),
  name: z
    .string()
    .trim()
    .min(1, "Enter a workspace name")
    .max(ORGANIZATION_NAME_MAX_CHARACTERS),
});
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;

/** A workspace's key for one model provider, verified with the provider before it is stored. */
export const saveOrganizationAiKeySchema = z.object({
  organizationId: z.string().min(1),
  provider: z.enum(AiKeyProvider),
  key: z
    .string()
    .trim()
    .min(1, "Paste a key")
    .max(ORGANIZATION_AI_KEY_MAX_CHARACTERS),
});
export type SaveOrganizationAiKeyInput = z.infer<
  typeof saveOrganizationAiKeySchema
>;

/** Removing a workspace's key for one provider, which cuts every candidate using it. */
export const removeOrganizationAiKeySchema = z.object({
  organizationId: z.string().min(1),
  provider: z.enum(AiKeyProvider),
});
export type RemoveOrganizationAiKeyInput = z.infer<
  typeof removeOrganizationAiKeySchema
>;

/** An email-bound invitation being sent. */
export const inviteMemberSchema = z.object({
  organizationId: z.string().min(1),
  email: z.email("Enter a valid email address"),
  role: z.enum(OrganizationRole),
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

/** Identifies the invitation an action answers or withdraws. */
export const invitationIdSchema = z.object({
  invitationId: z.string().min(1),
});
export type InvitationIdInput = z.infer<typeof invitationIdSchema>;

/** Input to chooseIntent: the /welcome answer and the callback it was reached with. */
export const chooseIntentSchema = z.object({
  intent: z.enum(UserPrimaryIntent),
  callbackPath: z.string(),
});
export type ChooseIntentInput = z.infer<typeof chooseIntentSchema>;

/** A member's role being changed. */
export const updateMemberRoleSchema = z.object({
  organizationId: z.string().min(1),
  memberId: z.string().min(1),
  role: z.enum(OrganizationRole),
});
export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;

/** Identifies one membership row inside a workspace. */
export const organizationMemberSchema = z.object({
  organizationId: z.string().min(1),
  memberId: z.string().min(1),
});
export type OrganizationMemberInput = z.infer<typeof organizationMemberSchema>;

/** An open join link being created; null expiry means the default lifetime. */
export const createJoinLinkSchema = z.object({
  organizationId: z.string().min(1),
  role: z.enum(ORGANIZATION_JOIN_LINK_ROLES),
  expiresInSeconds: z
    .number()
    .int()
    .positive()
    .max(ORGANIZATION_JOIN_LINK_MAX_TTL_SECONDS)
    .nullable(),
});
export type CreateJoinLinkInput = z.infer<typeof createJoinLinkSchema>;

/** Identifies one join link inside a workspace. */
export const joinLinkIdSchema = z.object({
  organizationId: z.string().min(1),
  joinLinkId: z.string().min(1),
});
export type JoinLinkIdInput = z.infer<typeof joinLinkIdSchema>;

/** Identifies one connected app (an MCP host's consent) inside a workspace. */
export const workspaceMcpConnectionIdSchema = z.object({
  organizationId: z.string().min(1),
  consentId: z.string().min(1),
});
export type WorkspaceMcpConnectionIdInput = z.infer<
  typeof workspaceMcpConnectionIdSchema
>;

/** The token carried by an open join link. */
export const joinLinkTokenSchema = z.object({
  token: z.string().min(1),
});
export type JoinLinkTokenInput = z.infer<typeof joinLinkTokenSchema>;

/** The workspace an MCP host's OAuth connection will be allowed to read. */
export const oauthWorkspaceSelectionSchema = z.object({
  organizationId: z.string().min(1),
});
export type OAuthWorkspaceSelectionInput = z.infer<
  typeof oauthWorkspaceSelectionSchema
>;

// /////////////////////////////////////////////
/* Roles */
// /////////////////////////////////////////////

/** A role being created inside a workspace. */
export const createRoleSchema = z.object({
  organizationId: z.string().min(1),
  name: z
    .string()
    .trim()
    .min(1, "Enter a role name")
    .max(ROLE_NAME_MAX_CHARACTERS),
  description: z
    .string()
    .trim()
    .max(ROLE_DESCRIPTION_MAX_CHARACTERS)
    .nullable(),
  category: z.enum(RoleCategory),
});
export type CreateRoleInput = z.infer<typeof createRoleSchema>;

/** The fields of a role its settings page changes. */
export const updateRoleSchema = z.object({
  organizationId: z.string().min(1),
  roleId: z.string().min(1),
  name: z
    .string()
    .trim()
    .min(1, "Enter a role name")
    .max(ROLE_NAME_MAX_CHARACTERS),
  description: z
    .string()
    .trim()
    .max(ROLE_DESCRIPTION_MAX_CHARACTERS)
    .nullable(),
  status: z.enum(RoleStatus),
  category: z.enum(RoleCategory),
});
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

// Sparse by design: a role the model skipped keeps the general category.
/** The category backfill model's answer: a category for each role name it was shown. */
export const roleCategoryClassificationSchema = z.object({
  classifications: z.array(
    z.object({
      roleId: z.string(),
      category: z.enum(RoleCategory),
    }),
  ),
});
export type RoleCategoryClassification = z.infer<
  typeof roleCategoryClassificationSchema
>;

/** One question a candidate answers on camera in the recorded follow-up. */
export const roleAssessmentFollowUpQuestionSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1, "Write the question")
    .max(
      ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS,
      `A question can be at most ${ASSESSMENT_FOLLOW_UP_QUESTION_MAX_CHARACTERS} characters`,
    ),
  suggestedMinutes: z
    .int()
    .min(
      ASSESSMENT_FOLLOW_UP_MIN_SUGGESTED_MINUTES,
      "Suggest at least a minute",
    )
    .max(
      ASSESSMENT_FOLLOW_UP_MAX_SUGGESTED_MINUTES,
      `Suggest at most ${ASSESSMENT_FOLLOW_UP_MAX_SUGGESTED_MINUTES} minutes`,
    ),
});
export type RoleAssessmentFollowUpQuestion = z.infer<
  typeof roleAssessmentFollowUpQuestionSchema
>;

/** The ordered follow-up questions a role assessment asks. */
export const roleAssessmentFollowUpQuestionsSchema = z
  .array(roleAssessmentFollowUpQuestionSchema)
  .max(
    ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS,
    `Ask at most ${ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS} questions`,
  );

// Questions stay when the toggle is off, so turning it back on restores them.
/** Whether a submitted attempt is followed by a recorded interview, and what it asks. */
export const roleAssessmentFollowUpSchema = z
  .object({
    enabled: z.boolean(),
    windowHours: z
      .int()
      .min(
        ASSESSMENT_FOLLOW_UP_MIN_WINDOW_HOURS,
        `Give the candidate at least ${ASSESSMENT_FOLLOW_UP_MIN_WINDOW_HOURS} hours`,
      )
      .max(
        ASSESSMENT_FOLLOW_UP_MAX_WINDOW_HOURS,
        `A follow-up window can be at most ${ASSESSMENT_FOLLOW_UP_MAX_WINDOW_HOURS} hours`,
      ),
    questions: roleAssessmentFollowUpQuestionsSchema,
  })
  .superRefine((input, context) => {
    if (input.enabled && input.questions.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["questions"],
        message: "Add at least one question",
      });
    }
  });
export type RoleAssessmentFollowUp = z.infer<
  typeof roleAssessmentFollowUpSchema
>;

// Ids are minted at issue so answers can reference a question that a later
// edit rewrites or reorders on the role assessment.
/** The follow-up questions pinned onto an attempt when it is issued. */
export const followUpQuestionSnapshotSchema = z
  .array(
    roleAssessmentFollowUpQuestionSchema.extend({
      id: z.uuid(),
    }),
  )
  .min(1)
  .max(ASSESSMENT_FOLLOW_UP_MAX_QUESTIONS);
export type FollowUpQuestionSnapshot = z.infer<
  typeof followUpQuestionSnapshotSchema
>;

/** One outcome a company says a good submission delivers, judged by the code reviewer. */
export const roleAssessmentSuccessCriterionSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Write the criterion")
    .max(
      SUCCESS_CRITERION_TEXT_MAX_CHARS,
      `A criterion can be at most ${SUCCESS_CRITERION_TEXT_MAX_CHARS} characters`,
    ),
  priority: z.enum(SuccessCriterionPriority),
});
export type RoleAssessmentSuccessCriterion = z.infer<
  typeof roleAssessmentSuccessCriterionSchema
>;

/** The ordered success criteria a role assessment sets. */
export const roleAssessmentSuccessCriteriaSchema = z
  .array(roleAssessmentSuccessCriterionSchema)
  .max(
    SUCCESS_CRITERIA_MAX,
    `Set at most ${SUCCESS_CRITERIA_MAX} success criteria`,
  );

// Ids are short (`C1`, `C2`) rather than UUIDs because they travel through the
// review prompt and the agent's answer, where short ids are cheaper and safer.
/** The success criteria pinned onto an attempt when it is issued. */
export const successCriterionSnapshotSchema = z
  .array(
    roleAssessmentSuccessCriterionSchema.extend({
      id: z.string().min(1),
    }),
  )
  .min(1)
  .max(SUCCESS_CRITERIA_MAX);
export type SuccessCriterionSnapshot = z.infer<
  typeof successCriterionSnapshotSchema
>;

/** One line a voice call's caller knows but only says when asked the right way. */
export const simulationHiddenFactSchema = z.object({
  id: z.string().min(1),
  fact: z.string().max(SIMULATION_HIDDEN_FACT_MAX_CHARS),
  revealWhen: z.string().max(SIMULATION_HIDDEN_FACT_REVEAL_MAX_CHARS),
});
export type SimulationHiddenFact = z.infer<typeof simulationHiddenFactSchema>;

/** One thing the candidate must do on a voice call, scored by the evaluation. */
export const simulationMustDoSchema = z.object({
  id: z.string().min(1),
  text: z.string().max(SIMULATION_MUST_DO_MAX_CHARS),
});
export type SimulationMustDo = z.infer<typeof simulationMustDoSchema>;

/** The case notes a candidate reads before and during a voice call. */
export const simulationCandidateBriefSchema = z.object({
  role: z.string().max(SIMULATION_BRIEF_ROLE_MAX_CHARS),
  situation: z.string().max(SIMULATION_BRIEF_SITUATION_MAX_CHARS),
  policies: z.string().max(SIMULATION_BRIEF_POLICIES_MAX_CHARS),
  canOffer: z
    .array(z.string().max(SIMULATION_OFFER_MAX_CHARS))
    .max(SIMULATION_OFFERS_MAX),
  cannotOffer: z
    .array(z.string().max(SIMULATION_OFFER_MAX_CHARS))
    .max(SIMULATION_OFFERS_MAX),
});
export type SimulationCandidateBrief = z.infer<
  typeof simulationCandidateBriefSchema
>;

/** Who the AI caller plays, and how they behave; never shown to the candidate. */
export const simulationPersonaSchema = z.object({
  name: z.string().max(SIMULATION_CALLER_NAME_MAX_CHARS),
  background: z.string().max(SIMULATION_CALLER_BACKGROUND_MAX_CHARS),
  temperament: z.enum(SimulationPersonaTemperament),
  speakingStyle: z.string().max(SIMULATION_CALLER_SPEAKING_STYLE_MAX_CHARS),
  voice: z.enum(SimulationPersonaVoice),
  /** Empty lets the caller improvise an opening from the background. */
  openingLine: z.string().max(SIMULATION_CALLER_OPENING_LINE_MAX_CHARS),
  wants: z.string().max(SIMULATION_CALLER_WANTS_MAX_CHARS),
  hiddenFacts: z
    .array(simulationHiddenFactSchema)
    .max(SIMULATION_HIDDEN_FACTS_MAX),
  calmsWhen: z.string().max(SIMULATION_REACTION_MAX_CHARS),
  escalatesWhen: z.string().max(SIMULATION_REACTION_MAX_CHARS),
  hangsUpWhen: z.string().max(SIMULATION_HANGS_UP_MAX_CHARS),
});
export type SimulationPersona = z.infer<typeof simulationPersonaSchema>;

/** The outcomes a voice call is judged against; neither the caller nor the candidate sees them. */
export const simulationResolutionSchema = z.object({
  acceptable: z
    .array(z.string().max(SIMULATION_RESOLUTION_MAX_CHARS))
    .max(SIMULATION_RESOLUTIONS_MAX),
  unacceptable: z
    .array(z.string().max(SIMULATION_RESOLUTION_MAX_CHARS))
    .max(SIMULATION_RESOLUTIONS_MAX),
});
export type SimulationResolution = z.infer<typeof simulationResolutionSchema>;

// Text fields carry only their caps so a half-written draft still autosaves;
// what a candidate needs is checked by the scenario gaps at publish and issue.
/** A live phone call with an AI persona, as one exercise inside a simulation. */
export const voiceCallExerciseSchema = z.object({
  type: z.literal(SimulationExerciseType.VoiceCall),
  id: z.string().min(1),
  title: z.string().max(SIMULATION_TITLE_MAX_CHARS),
  maxCallMinutes: z
    .int()
    .min(
      SIMULATION_CALL_MIN_MINUTES,
      `A call must be at least ${SIMULATION_CALL_MIN_MINUTES} minutes`,
    )
    .max(
      SIMULATION_CALL_MAX_MINUTES,
      `A call can be at most ${SIMULATION_CALL_MAX_MINUTES} minutes`,
    ),
  candidateBrief: simulationCandidateBriefSchema,
  persona: simulationPersonaSchema,
  resolution: simulationResolutionSchema,
  mustDos: z.array(simulationMustDoSchema).max(SIMULATION_MUST_DO_MAX),
});
export type VoiceCallExercise = z.infer<typeof voiceCallExerciseSchema>;

/** One exercise inside a simulation; the `type` picks its runtime. */
export const simulationExerciseSchema = z.discriminatedUnion("type", [
  voiceCallExerciseSchema,
]);
export type SimulationExercise = z.infer<typeof simulationExerciseSchema>;

// v1 simulations hold exactly one call; the array leaves room for more (11).
/** The exercises a simulation role assessment holds, in the order the candidate takes them. */
export const simulationExercisesSchema = z
  .array(simulationExerciseSchema)
  .length(1);

// A take-home keeps no timed fields and a timed one derives its expected hours;
// the service normalises that, so this only refuses a timed row with no limit.
// The kind is chosen once at creation; later saves must repeat it unchanged.
/** How a role gives out one of its assessments: its kind, format, time budget, environment, evals and follow-up. */
export const roleAssessmentSettingsSchema = z
  .object({
    // Defaulted so settings proposed before simulations existed still parse.
    kind: z.enum(AssessmentKind).default(AssessmentKind.Code),
    format: z.enum(AssessmentFormat),
    expectedHours: z
      .int()
      .min(
        ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS,
        "Expected hours must be at least 1",
      )
      .max(ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS),
    deadlineDays: z
      .int()
      .min(
        ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS,
        "Give the candidate at least a day",
      )
      .max(ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS),
    timeLimitMinutes: z
      .int()
      .min(
        SIMULATION_TIME_LIMIT_MIN_MINUTES,
        `A time limit must be at least ${SIMULATION_TIME_LIMIT_MIN_MINUTES} minutes`,
      )
      .max(
        ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES,
        `A time limit can be at most ${ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES} minutes`,
      )
      .nullable(),
    startWindowHours: z
      .int()
      .min(
        ASSESSMENT_MIN_START_WINDOW_HOURS,
        "Give the candidate at least an hour to start",
      )
      .max(
        ASSESSMENT_MAX_START_WINDOW_HOURS,
        `A start window can be at most ${ASSESSMENT_MAX_START_WINDOW_HOURS} hours`,
      )
      .nullable(),
    /** Null exactly when the kind is a simulation, which writes no code. */
    environment: z.enum(AssessmentEnvironment).nullable(),
    // Normalised so copilot proposals stored before the catalog changed still parse.
    enabledEvals: z.preprocess(
      normalizeLegacyEvalList,
      z
        .array(z.enum(AssessmentEval))
        .refine((evals) => new Set(evals).size === evals.length, {
          error: "An eval can only be listed once",
        }),
    ),
    // Defaulted so settings saved before AI keys existed still parse.
    aiKeyProviders: z
      .array(z.enum(AiKeyProvider))
      .refine((providers) => new Set(providers).size === providers.length, {
        error: "A provider can only be listed once",
      })
      .default([]),
    aiBudgetUsd: z
      .int()
      .min(
        AI_BUDGET_MIN_USD,
        `An AI budget must be at least $${AI_BUDGET_MIN_USD}`,
      )
      .max(
        AI_BUDGET_MAX_USD,
        `An AI budget can be at most $${AI_BUDGET_MAX_USD}`,
      )
      .nullable()
      .default(null),
    followUp: roleAssessmentFollowUpSchema,
  })
  .superRefine((input, context) => {
    if (
      input.format === AssessmentFormat.Timed &&
      input.timeLimitMinutes === null
    ) {
      context.addIssue({
        code: "custom",
        path: ["timeLimitMinutes"],
        message: "Choose a time limit",
      });
    }
    if (input.aiKeyProviders.length > 0 && input.aiBudgetUsd === null) {
      context.addIssue({
        code: "custom",
        path: ["aiBudgetUsd"],
        message: "Set an AI budget",
      });
    }
    switch (input.kind) {
      case AssessmentKind.Code:
        if (input.environment === null) {
          context.addIssue({
            code: "custom",
            path: ["environment"],
            message: "Choose where the candidate works",
          });
        }
        if (
          input.timeLimitMinutes !== null &&
          input.timeLimitMinutes < ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES
        ) {
          context.addIssue({
            code: "custom",
            path: ["timeLimitMinutes"],
            message: `A time limit must be at least ${ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES} minutes`,
          });
        }
        return;
      case AssessmentKind.Simulation:
        if (input.format !== AssessmentFormat.Timed) {
          context.addIssue({
            code: "custom",
            path: ["format"],
            message: "A job simulation is always timed",
          });
        }
        if (
          input.timeLimitMinutes !== null &&
          input.timeLimitMinutes > SIMULATION_TIME_LIMIT_MAX_MINUTES
        ) {
          context.addIssue({
            code: "custom",
            path: ["timeLimitMinutes"],
            message: `A job simulation can be at most ${SIMULATION_TIME_LIMIT_MAX_MINUTES} minutes`,
          });
        }
        if (input.environment !== null) {
          context.addIssue({
            code: "custom",
            path: ["environment"],
            message: "A job simulation has no coding environment",
          });
        }
        if (input.followUp.enabled) {
          context.addIssue({
            code: "custom",
            path: ["followUp"],
            message: "A job simulation has no follow-up",
          });
        }
        if (input.aiKeyProviders.length > 0) {
          context.addIssue({
            code: "custom",
            path: ["aiKeyProviders"],
            message: "A job simulation has no AI keys",
          });
        }
        return;
      default: {
        const unhandled: never = input.kind;
        throw new Error(`Unhandled assessment kind: ${String(unhandled)}`);
      }
    }
  });
export type RoleAssessmentSettings = z.infer<
  typeof roleAssessmentSettingsSchema
>;

/** The name a new role assessment is created with. */
export const roleAssessmentTitleSchema = z
  .string()
  .trim()
  .min(1, "Name the assessment")
  .max(ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS);

/** The Markdown brief a code assessment's candidate reads. */
const roleAssessmentBodySchema = z
  .string()
  .max(ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS);

/** The stack a brief is written against, as short tags. */
const roleAssessmentStackTagsSchema = z
  .array(
    z.string().trim().min(1).max(ASSESSMENT_BRIEF_STACK_TAG_MAX_CHARACTERS),
  )
  .max(ASSESSMENT_BRIEF_MAX_STACK_TAGS);

/** The GitHub repository a candidate's repository is copied from; null for an empty one. */
const roleAssessmentTemplateRepositorySchema = z
  .string()
  .trim()
  .regex(
    GITHUB_REPOSITORY_FULL_NAME_PATTERN,
    "Enter the repository as owner/name",
  )
  .nullable();

// Named, set up and written in one flow; a draft may be published later from
// the same flow, under the same gate.
/** An assessment added to the end of a role's assessments with its brief, kept as a draft or published. */
export const addRoleAssessmentSchema = z
  .object({
    organizationId: z.string().min(1),
    roleId: z.string().min(1),
    title: roleAssessmentTitleSchema,
    settings: roleAssessmentSettingsSchema,
    /** The scenario a simulation starts from; null for a code assessment. */
    exercises: simulationExercisesSchema.nullable().default(null),
    body: roleAssessmentBodySchema,
    stackTags: roleAssessmentStackTagsSchema,
    templateRepositoryFullName: roleAssessmentTemplateRepositorySchema,
    /** What a good submission delivers; a code assessment's only. */
    successCriteria: roleAssessmentSuccessCriteriaSchema.default([]),
    intent: z.enum(RoleAssessmentCreateIntent),
  })
  .refine(
    (input) =>
      (input.settings.kind === AssessmentKind.Simulation) ===
      (input.exercises !== null),
    { path: ["exercises"], error: "Pick a scenario for the job simulation" },
  )
  .refine(
    (input) =>
      input.settings.kind !== AssessmentKind.Simulation ||
      input.successCriteria.length === 0,
    {
      path: ["successCriteria"],
      error: "A job simulation has no success criteria",
    },
  );
export type AddRoleAssessmentInput = z.infer<typeof addRoleAssessmentSchema>;

// The title may be empty: a draft is often written before it is named, and the
// body is what the suggestions are grounded in.
/** The brief and criteria a Suggest drafts and lints criteria from. */
export const suggestSuccessCriteriaSchema = z.object({
  organizationId: z.string().min(1),
  roleId: z.string().min(1),
  title: z.string().trim().max(ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS),
  body: roleAssessmentBodySchema.trim().min(1, "Write the brief first"),
  stackTags: roleAssessmentStackTagsSchema,
  /** The criteria as they would save, with blank rows already dropped. */
  criteria: roleAssessmentSuccessCriteriaSchema,
});
export type SuggestSuccessCriteriaInput = z.infer<
  typeof suggestSuccessCriteriaSchema
>;

// No length or range limits: one over-long suggestion or stray number must not
// burn a structured-completion retry, so the resolver drops it instead.
/** The model's suggested criteria and its flags on the existing ones. */
export const successCriteriaSuggestionOutputSchema = z.object({
  suggestions: z.array(
    z.object({
      text: z.string(),
      priority: z.enum(SuccessCriterionPriority),
    }),
  ),
  flags: z.array(
    z.object({
      /** The 1-based number the prompt showed the criterion under. */
      criterion: z.number().int(),
      kind: z.enum(SuccessCriterionLintKind),
      message: z.string(),
      /** A drop-in replacement for the criterion, or null when none fits. */
      rewrite: z.string().nullable(),
    }),
  ),
});
export type SuccessCriteriaSuggestionOutput = z.infer<
  typeof successCriteriaSuggestionOutputSchema
>;

// The whole ordered list is sent on save, so a remove and a reorder land
// together; an id listed twice would get two positions.
/** The assessments a role keeps, in the order its page shows them. */
export const setRoleAssessmentOrderSchema = z.object({
  organizationId: z.string().min(1),
  roleId: z.string().min(1),
  roleAssessmentIds: z
    .array(z.string().min(1))
    .refine((ids) => new Set(ids).size === ids.length, {
      error: "An assessment can only be listed once",
    }),
});
export type SetRoleAssessmentOrderInput = z.infer<
  typeof setRoleAssessmentOrderSchema
>;

// /////////////////////////////////////////////
/* Role candidates */
// /////////////////////////////////////////////

/** A tracked candidate whose resume a workspace member is opening. */
export const candidateResumeUrlSchema = z.object({
  organizationId: z.string().min(1),
  candidateProfileId: z.string().min(1),
});
export type CandidateResumeUrlInput = z.infer<typeof candidateResumeUrlSchema>;

/** A role candidate's outcome being recorded, or the role candidate being reopened. */
export const setRoleCandidateStatusSchema = z.object({
  organizationId: z.string().min(1),
  roleCandidateId: z.string().min(1),
  status: z.enum(RoleCandidateStatus),
});
export type SetRoleCandidateStatusInput = z.infer<
  typeof setRoleCandidateStatusSchema
>;

/** A note being written on a role candidate. */
export const addRoleCandidateNoteSchema = z.object({
  organizationId: z.string().min(1),
  roleCandidateId: z.string().min(1),
  body: z
    .string()
    .trim()
    .min(1, "Write something first")
    .max(ROLE_CANDIDATE_NOTE_MAX_CHARACTERS),
});
export type AddRoleCandidateNoteInput = z.infer<
  typeof addRoleCandidateNoteSchema
>;

/** A note being rewritten by its author. */
export const updateRoleCandidateNoteSchema = z.object({
  organizationId: z.string().min(1),
  noteId: z.string().min(1),
  body: z
    .string()
    .trim()
    .min(1, "Write something first")
    .max(ROLE_CANDIDATE_NOTE_MAX_CHARACTERS),
});
export type UpdateRoleCandidateNoteInput = z.infer<
  typeof updateRoleCandidateNoteSchema
>;

/** Identifies one note inside a workspace. */
export const roleCandidateNoteIdSchema = z.object({
  organizationId: z.string().min(1),
  noteId: z.string().min(1),
});
export type RoleCandidateNoteIdInput = z.infer<
  typeof roleCandidateNoteIdSchema
>;

// /////////////////////////////////////////////
/* GitHub App */
// /////////////////////////////////////////////

// Loose and wholly optional by design. This schema runs at the webhook ingress,
// where rejecting an unfamiliar delivery loses it; it exists to pull out routing
// facts, not to describe GitHub's payloads.
/** The few envelope fields the webhook dispatcher routes on. */
export const githubWebhookEnvelopeSchema = z.looseObject({
  action: z.string().optional(),
  installation: z.looseObject({ id: z.number() }).optional(),
  repository: z.looseObject({ id: z.number() }).optional(),
});
export type GithubWebhookEnvelope = z.infer<typeof githubWebhookEnvelopeSchema>;

/** What GitHub returns to the setup callback after an install or an update. */
export const githubInstallationCallbackSchema = z.object({
  installationId: z.string().min(1),
  setupAction: z.enum(GithubSetupAction),
  state: z.string().min(1),
  /** The user-authorization code, present because OAuth-on-install is enabled. */
  code: z.string().min(1),
});
export type GithubInstallationCallback = z.infer<
  typeof githubInstallationCallbackSchema
>;

// Loose and narrowly-selected for the same reason as the envelope: a delivery
// rejected by a strict schema is a delivery nobody can replay. These describe
// only the fields ingestion stores.

// `pulls.list` returns a summary object without the four size fields, so they
// are optional and the mapper reports no stats rather than zeroes — a reconcile
// must never overwrite stored numbers with nothing.
/** One pull request, from either a webhook payload or the REST list. */
export const githubPullRequestObjectSchema = z.looseObject({
  number: z.number(),
  title: z.string(),
  body: z.string().nullish(),
  state: z.string(),
  draft: z.boolean().optional(),
  created_at: z.string(),
  updated_at: z.string(),
  merged_at: z.string().nullish(),
  closed_at: z.string().nullish(),
  head: z.looseObject({ sha: z.string(), ref: z.string() }),
  additions: z.number().optional(),
  deletions: z.number().optional(),
  changed_files: z.number().optional(),
  commits: z.number().optional(),
});
export type GithubPullRequestObject = z.infer<
  typeof githubPullRequestObjectSchema
>;

/** One submitted review, from either a webhook payload or the REST list. */
export const githubPullRequestReviewObjectSchema = z.looseObject({
  id: z.number(),
  state: z.string(),
  body: z.string().nullish(),
  submitted_at: z.string().nullish(),
  user: z.looseObject({ login: z.string() }).nullish(),
});
export type GithubPullRequestReviewObject = z.infer<
  typeof githubPullRequestReviewObjectSchema
>;

/** One check run, from either a webhook payload or the suite backfill. */
export const githubCheckRunObjectSchema = z.looseObject({
  id: z.number(),
  name: z.string(),
  head_sha: z.string(),
  status: z.string(),
  conclusion: z.string().nullish(),
  started_at: z.string().nullish(),
  completed_at: z.string().nullish(),
  html_url: z.string().nullish(),
});
export type GithubCheckRunObject = z.infer<typeof githubCheckRunObjectSchema>;

/** A `push` delivery, which triggers a commit walk over the ref it names. */
export const githubPushDeliverySchema = z.looseObject({
  ref: z.string(),
  deleted: z.boolean().optional(),
  repository: z.looseObject({ id: z.number() }),
});
export type GithubPushDelivery = z.infer<typeof githubPushDeliverySchema>;

/** A `pull_request` delivery, whose every action carries the current object. */
export const githubPullRequestDeliverySchema = z.looseObject({
  repository: z.looseObject({ id: z.number() }),
  pull_request: githubPullRequestObjectSchema,
});
export type GithubPullRequestDelivery = z.infer<
  typeof githubPullRequestDeliverySchema
>;

/** A `pull_request_review` delivery, which names the pull request it belongs to. */
export const githubPullRequestReviewDeliverySchema = z.looseObject({
  repository: z.looseObject({ id: z.number() }),
  review: githubPullRequestReviewObjectSchema,
  pull_request: z.looseObject({ number: z.number() }),
});
export type GithubPullRequestReviewDelivery = z.infer<
  typeof githubPullRequestReviewDeliverySchema
>;

/** A `check_run` delivery, which carries the run itself. */
export const githubCheckRunDeliverySchema = z.looseObject({
  repository: z.looseObject({ id: z.number() }),
  check_run: githubCheckRunObjectSchema,
});
export type GithubCheckRunDelivery = z.infer<
  typeof githubCheckRunDeliverySchema
>;

// A suite payload carries no runs at all, only the id to fetch them by.
/** A `check_suite` delivery, which the handler backfills runs from. */
export const githubCheckSuiteDeliverySchema = z.looseObject({
  repository: z.looseObject({ id: z.number() }),
  check_suite: z.looseObject({ id: z.number() }),
});
export type GithubCheckSuiteDelivery = z.infer<
  typeof githubCheckSuiteDeliverySchema
>;

// /////////////////////////////////////////////
/* Role assessment content */
// /////////////////////////////////////////////

// The body is allowed to be empty here: a draft is written over several
// sittings, and it is activation that refuses to publish nothing.
/** A role assessment's content, submitted as one save. */
export const updateRoleAssessmentContentSchema = z.object({
  organizationId: z.string().min(1),
  roleAssessmentId: z.string().min(1),
  title: z
    .string()
    .trim()
    .min(1, "Enter a title")
    .max(ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS),
  body: roleAssessmentBodySchema,
  stackTags: roleAssessmentStackTagsSchema,
  templateRepositoryFullName: roleAssessmentTemplateRepositorySchema,
  /** A simulation's scenario; left out by a code assessment, and to keep the saved one. */
  exercises: simulationExercisesSchema.optional(),
  /** A code assessment's success criteria; left out to keep the saved ones. */
  successCriteria: roleAssessmentSuccessCriteriaSchema.optional(),
});
export type UpdateRoleAssessmentContentInput = z.infer<
  typeof updateRoleAssessmentContentSchema
>;

// Content and settings travel together so one save bumps an issued
// assessment's version at most once.
/** Everything the setup flow edits on a saved role assessment, kept as it is or published. */
export const saveRoleAssessmentSchema = updateRoleAssessmentContentSchema
  .extend({
    settings: roleAssessmentSettingsSchema,
    /** Makes a draft active once saved; an active one is re-checked either way. */
    publish: z.boolean(),
  })
  .refine(
    (input) =>
      input.settings.kind !== AssessmentKind.Simulation ||
      (input.successCriteria ?? []).length === 0,
    {
      path: ["successCriteria"],
      error: "A job simulation has no success criteria",
    },
  );
export type SaveRoleAssessmentInput = z.infer<typeof saveRoleAssessmentSchema>;

/** Publishing, un-publishing, or archiving one role assessment. */
export const setRoleAssessmentStatusSchema = z.object({
  organizationId: z.string().min(1),
  roleAssessmentId: z.string().min(1),
  status: z.enum(RoleAssessmentStatus),
});
export type SetRoleAssessmentStatusInput = z.infer<
  typeof setRoleAssessmentStatusSchema
>;

/** A template repository being checked against the workspace's installation. */
export const validateTemplateRepositorySchema = z.object({
  organizationId: z.string().min(1),
  templateRepositoryFullName: z
    .string()
    .trim()
    .regex(
      GITHUB_REPOSITORY_FULL_NAME_PATTERN,
      "Enter the repository as owner/name",
    ),
});
export type ValidateTemplateRepositoryInput = z.infer<
  typeof validateTemplateRepositorySchema
>;

// /////////////////////////////////////////////
/* Assessments */
// /////////////////////////////////////////////

/** An IANA time zone name the runtime can format dates in. */
export const timeZoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, { error: "Unknown time zone" });

// The due date is optional: left null, provisioning computes it from the role
// assessment's deadline at acceptance; set here, this absolute date overrides that.
/** Issuing one of a role's assessments to one of its role candidates. */
export const issueAssessmentSchema = z.object({
  organizationId: z.string().min(1),
  roleCandidateId: z.string().min(1),
  roleAssessmentId: z.string().min(1),
  invitationExpiresAt: z.iso.datetime(),
  dueAt: z.iso.datetime().nullable(),
  timeZone: timeZoneSchema,
});
export type IssueAssessmentInput = z.infer<typeof issueAssessmentSchema>;

/** Sending one of a role's assessments to a candidate found in search, adding them to the role if needed. */
export const sendSearchAssessmentSchema = issueAssessmentSchema
  .omit({ roleCandidateId: true })
  .extend({
    candidateProfileId: z.string().min(1),
  });
export type SendSearchAssessmentInput = z.infer<
  typeof sendSearchAssessmentSchema
>;

// The acknowledgement must be true: the candidate confirms they have read what
// the company will see before the platform provisions anything. Only the
// attempt knows whether it records, so the accept service enforces the
// recording consent against the flag pinned at issue.
/** A candidate accepting an assessment after acknowledging the disclosure and any recording. */
export const acceptAssessmentSchema = z.object({
  assessmentId: z.string().min(1),
  acknowledgedDisclosure: z.literal(true, {
    error: "Acknowledge what the company will see before accepting",
  }),
  acknowledgedRecording: z.boolean(),
});
export type AcceptAssessmentInput = z.infer<typeof acceptAssessmentSchema>;

/** A candidate declining an assessment. */
export const declineAssessmentSchema = z.object({
  assessmentId: z.string().min(1),
});
export type DeclineAssessmentInput = z.infer<typeof declineAssessmentSchema>;

/** A candidate submitting their assessment as done. */
export const submitAssessmentSchema = z.object({
  assessmentId: z.string().min(1),
});
export type SubmitAssessmentInput = z.infer<typeof submitAssessmentSchema>;

/** A candidate agreeing to be recorded before opening their follow-up. */
export const consentToFollowUpSchema = z.object({
  assessmentId: z.string().min(1),
  acknowledgedRecording: z.literal(true, {
    error: "Acknowledge what the follow-up records before opening it",
  }),
});
export type ConsentToFollowUpInput = z.infer<typeof consentToFollowUpSchema>;

/** A candidate starting their follow-up once its recording is capturing. */
export const startFollowUpSchema = z.object({
  assessmentId: z.string().min(1),
});
export type StartFollowUpInput = z.infer<typeof startFollowUpSchema>;

/** A candidate moving on from one follow-up question to the next. */
export const advanceFollowUpQuestionSchema = z.object({
  assessmentId: z.string().min(1),
  questionId: z.string().min(1),
});
export type AdvanceFollowUpQuestionInput = z.infer<
  typeof advanceFollowUpQuestionSchema
>;

/** A candidate finishing their follow-up after the last question. */
export const finishFollowUpSchema = z.object({
  assessmentId: z.string().min(1),
});
export type FinishFollowUpInput = z.infer<typeof finishFollowUpSchema>;

/** A candidate pressing Start on a timed assessment. */
export const startAssessmentSchema = z.object({
  assessmentId: z.string().min(1),
});
export type StartAssessmentInput = z.infer<typeof startAssessmentSchema>;

/** A candidate asking to re-check GitHub for the collaborator invite they accepted. */
export const confirmAssessmentCollaboratorSchema = z.object({
  assessmentId: z.string().min(1),
});
export type ConfirmAssessmentCollaboratorInput = z.infer<
  typeof confirmAssessmentCollaboratorSchema
>;

/** A candidate asking to run repository provisioning again after it failed. */
export const retryAssessmentProvisioningSchema = z.object({
  assessmentId: z.string().min(1),
});
export type RetryAssessmentProvisioningInput = z.infer<
  typeof retryAssessmentProvisioningSchema
>;

/** A candidate starting a new recording take on their assessment. */
export const beginAssessmentRecordingSchema = z.object({
  assessmentId: z.string().min(1),
  kind: z.enum(AssessmentRecordingKind),
});
export type BeginAssessmentRecordingInput = z.infer<
  typeof beginAssessmentRecordingSchema
>;

/** The recorder asking for somewhere to upload one finished segment. */
export const requestRecordingSegmentUploadSchema = z.object({
  assessmentId: z.string().min(1),
  recordingId: z.string().min(1),
  stream: z.enum(AssessmentRecordingStream),
  ordinal: z.number().int().nonnegative(),
  mimeType: z.string().min(1).max(100),
  startedAt: z.date(),
  endedAt: z.date(),
  byteSize: z.number().int().positive(),
});
export type RequestRecordingSegmentUploadInput = z.infer<
  typeof requestRecordingSegmentUploadSchema
>;

/** The recorder reporting that a segment's bytes have reached storage. */
export const confirmRecordingSegmentSchema = z.object({
  assessmentId: z.string().min(1),
  segmentId: z.string().min(1),
});
export type ConfirmRecordingSegmentInput = z.infer<
  typeof confirmRecordingSegmentSchema
>;

/** The recorder ending a take, with the reason it stopped. */
export const endAssessmentRecordingSchema = z.object({
  assessmentId: z.string().min(1),
  recordingId: z.string().min(1),
  // The upload window closing is the server's reason, never the recorder's.
  endReason: z.enum([
    AssessmentRecordingEndReason.Completed,
    AssessmentRecordingEndReason.ShareStopped,
    AssessmentRecordingEndReason.DeviceLost,
    AssessmentRecordingEndReason.PageClosed,
  ]),
});
export type EndAssessmentRecordingInput = z.infer<
  typeof endAssessmentRecordingSchema
>;

/** A workspace member's player asking for fresh playback URLs for a recording. */
export const signRecordingSegmentUrlsSchema = z.object({
  organizationId: z.string().min(1),
  assessmentId: z.string().min(1),
  kind: z.enum(AssessmentRecordingKind),
});
export type SignRecordingSegmentUrlsInput = z.infer<
  typeof signRecordingSegmentUrlsSchema
>;

/** The probe answer the Gemini video smoke asks for, one entry per clip. */
export const recordingObservationSmokeSchema = z.object({
  clips: z.array(
    z.object({
      clip: z.number().int().positive(),
      foregroundApp: z.string(),
      activity: z.string(),
      /** What the candidate said aloud in the clip; empty when silent. */
      speech: z.string(),
    }),
  ),
});
export type RecordingObservationSmoke = z.infer<
  typeof recordingObservationSmokeSchema
>;

// Caps live in descriptions, not validators: a schema miss re-sends the window's
// whole video, so over-long text and lists are cut by the normaliser instead.
const clipTimeDescription = "Offset within the clip as mm:ss, e.g. 01:07.";
const clipIndexDescription =
  "The clip's number from its label, counted from 1.";
const noteDescription = `At most ${RECORDING_OBSERVATION_NOTE_CHARS} characters.`;

// A turn key is optional and checked against the window's context by the
// normaliser, so a made-up key costs the link, never the step.
/** What Gemini returns for one window of footage: a description, never a judgement. */
export const recordingObservationSchema = z.object({
  visibility: z.enum(ObservationVisibility),
  steps: z
    .array(
      z.object({
        clip: z.number().int().describe(clipIndexDescription),
        start: z.string().describe(clipTimeDescription),
        end: z.string().describe(clipTimeDescription),
        app: z.enum(ObservedApp),
        activity: z.enum(ObservedActivity),
        description: z.string().describe(noteDescription),
        turnKey: z
          .string()
          .optional()
          .describe(
            "The E: key of the agent turn this step works on, copied from <capture>; omit when none fits.",
          ),
      }),
    )
    .describe(
      `At most ${RECORDING_OBSERVATION_MAX_STEPS} steps, in time order.`,
    ),
  unhookedAgentMoments: z
    .array(
      z.object({
        clip: z.number().int().describe(clipIndexDescription),
        at: z.string().describe(clipTimeDescription),
        tool: z
          .string()
          .describe(`At most ${RECORDING_OBSERVATION_TOOL_CHARS} characters.`),
        description: z.string().describe(noteDescription),
      }),
    )
    .describe(`At most ${RECORDING_OBSERVATION_MAX_UNHOOKED_MOMENTS} moments.`),
  saidAloud: z
    .array(
      z.object({
        clip: z.number().int().describe(clipIndexDescription),
        at: z.string().describe(clipTimeDescription),
        quote: z.string().describe(`Verbatim. ${noteDescription}`),
      }),
    )
    .describe(`At most ${RECORDING_OBSERVATION_MAX_SAID_ALOUD} quotes.`),
});
export type RecordingObservation = z.infer<typeof recordingObservationSchema>;

/** A workspace cancelling an assessment it issued. */
export const cancelAssessmentSchema = z.object({
  organizationId: z.string().min(1),
  assessmentId: z.string().min(1),
});
export type CancelAssessmentInput = z.infer<typeof cancelAssessmentSchema>;

/** A manager's request to re-run one eval on an assessment's submitted head. */
export const rerunAssessmentEvalSchema = z.object({
  organizationId: z.string().min(1),
  assessmentId: z.string().min(1),
  eval: z.enum(AssessmentEval),
});
export type RerunAssessmentEvalInput = z.infer<
  typeof rerunAssessmentEvalSchema
>;

/** A workspace completing a submitted assessment. */
export const completeAssessmentSchema = z.object({
  organizationId: z.string().min(1),
  assessmentId: z.string().min(1),
});
export type CompleteAssessmentInput = z.infer<typeof completeAssessmentSchema>;

// Only the plan and where the run is in it: the copy each step is shown with
// lives in ASSESSMENT_PROVISIONING_STEP_COPY, so no GitHub text reaches the page.
/** A provisioning run's live progress, as the workflow reports it. */
export const assessmentProvisioningProgressSchema = z.object({
  /** Every step this run takes, in order; a templated repository skips the brief. */
  steps: z.array(z.enum(AssessmentProvisioningStep)),
  activeStep: z.enum(AssessmentProvisioningStep),
  outcome: z.enum(AssessmentProvisioningOutcome),
  /** Zero-based; above zero, the active step failed before and is being tried again. */
  attempt: z.number().int().nonnegative(),
  startedAt: z.iso.datetime(),
});
export type AssessmentProvisioningProgress = z.infer<
  typeof assessmentProvisioningProgressSchema
>;

/** One frame of an assessment's provisioning progress stream. */
export const assessmentProvisioningStreamMessageSchema = z.discriminatedUnion(
  "event",
  [
    z.object({
      event: z.literal(AssessmentProvisioningStreamEvent.Progress),
      progress: assessmentProvisioningProgressSchema,
    }),
    z.object({
      event: z.literal(AssessmentProvisioningStreamEvent.Settled),
    }),
  ],
);
export type AssessmentProvisioningStreamMessage = z.infer<
  typeof assessmentProvisioningStreamMessageSchema
>;

// /////////////////////////////////////////////
/* Assessment evals */
// /////////////////////////////////////////////
// The judge output is also the stored jsonb shape, so these are canonical here
// and every eval builds its own output schema from the one factory.

/** A level on an eval's anchored 1–5 scale. */
export const evalLevelSchema = z.number().int().min(1).max(5);

/** One hand-labelled calibration recording: the assessment and what truly happened in it. */
export const recordingCalibrationFixtureSchema = z.object({
  assessmentId: z.string().min(1),
  activities: z.array(
    z.object({
      startedAt: z.iso.datetime({ offset: true }),
      endedAt: z.iso.datetime({ offset: true }),
      activity: z.enum(ObservedActivity),
    }),
  ),
  /** AI use the capture can't see, such as a browser chat or inline completions. */
  unhookedAgentMoments: z.array(
    z.object({
      at: z.iso.datetime({ offset: true }),
      tool: z.string().min(1),
    }),
  ),
  saidAloud: z.array(
    z.object({
      at: z.iso.datetime({ offset: true }),
      quote: z.string().min(1),
    }),
  ),
});
export type RecordingCalibrationFixture = z.infer<
  typeof recordingCalibrationFixtureSchema
>;

/** A hunk citation from v1 code-eval runs; kept to display stored rows. */
export const codeCitationSchema = z.object({
  path: z
    .string()
    .min(1)
    .describe("The file's path, exactly as in its <file path> tag."),
  hunkHeader: z
    .string()
    .min(1)
    .describe("The @@ line of the hunk the quote is from, copied verbatim."),
  quote: z
    .string()
    .min(1)
    .max(ASSESSMENT_EVAL_QUOTE_MAX_CHARS)
    .describe("A verbatim run of code copied from that hunk."),
});
export type CodeCitation = z.infer<typeof codeCitationSchema>;

// The range rules are verifier rejections, not refinements, so one bad range
// drops one citation instead of failing the whole answer's parse.
/** A line range of one file at the submitted head, and a verbatim quote from inside it. */
export const codeLineCitationSchema = z.object({
  path: z
    .string()
    .min(1)
    .describe("The file's path from the repository root, as git prints it."),
  startLine: z
    .number()
    .int()
    .min(1)
    .describe("First cited line, 1-based, in the file at HEAD."),
  endLine: z
    .number()
    .int()
    .min(1)
    .describe(
      `Last cited line; at most ${CODE_REVIEW_MAX_CITATION_LINES} lines after startLine.`,
    ),
  quote: z
    .string()
    .min(1)
    .max(ASSESSMENT_EVAL_QUOTE_MAX_CHARS)
    .describe(
      "A verbatim run of code copied from inside those lines, without line-number prefixes.",
    ),
});
export type CodeLineCitation = z.infer<typeof codeLineCitationSchema>;

// Refinements never reach the JSON schema the model sees, but safeParse
// enforces them and the structured completion feeds the error back.
/** Builds one eval's judge output schema from its dimension keys and citation kind. */
export function buildEvalJudgeOutputSchema<
  TDimension extends z.core.util.EnumLike,
  TCitation extends z.ZodType,
>({
  dimension,
  citation,
  limits = DEFAULT_EVAL_OUTPUT_LIMITS,
}: BuildEvalJudgeOutputSchemaInput<TDimension, TCitation>) {
  const dimensionKey = z.enum(dimension);
  const dimensionKeys: readonly string[] = dimensionKey.options.map(String);
  const citations = z
    .array(citation)
    .min(1)
    .max(ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM);
  const finding = z.object({
    text: z.string().min(1).max(limits.findingMaxChars),
    citations,
  });
  return z
    .object({
      level: evalLevelSchema.describe(
        "The overall level, between the lowest and highest dimension level.",
      ),
      summary: z.string().min(1).max(limits.summaryMaxChars),
      dimensions: z
        .array(
          z.object({
            key: dimensionKey,
            level: evalLevelSchema,
            rationale: z.string().min(1).max(limits.rationaleMaxChars),
            citations,
          }),
        )
        .length(dimensionKeys.length)
        .describe("Exactly one entry per dimension."),
      strengths: z.array(finding).max(limits.maxFindings),
      concerns: z.array(finding).max(limits.maxFindings),
    })
    .superRefine((output, context) => {
      const judgedKeys = output.dimensions.map((dimension) =>
        String(dimension.key),
      );
      const missingKeys = dimensionKeys.filter(
        (key) => !judgedKeys.includes(key),
      );
      if (
        missingKeys.length > 0 ||
        new Set(judgedKeys).size !== judgedKeys.length
      ) {
        context.addIssue({
          code: "custom",
          path: ["dimensions"],
          message: `Judge each dimension exactly once: ${dimensionKeys.join(", ")}.`,
        });
      }
      const levels = output.dimensions.map((dimension) => dimension.level);
      if (
        levels.length > 0 &&
        (output.level < Math.min(...levels) ||
          output.level > Math.max(...levels))
      ) {
        context.addIssue({
          code: "custom",
          path: ["level"],
          message:
            "The overall level must lie between the lowest and highest dimension level.",
        });
      }
    });
}

/** What the agent code reviewer returns, and what a completed agent run stores. */
export const codeEvalAgentOutputSchema = buildEvalJudgeOutputSchema({
  dimension: CodeDimension,
  citation: codeLineCitationSchema,
  limits: CODE_REVIEW_OUTPUT_LIMITS,
});
export type CodeEvalAgentOutput = z.infer<typeof codeEvalAgentOutputSchema>;

// No minimum on citations: missed and not applicable cite nothing, and "met
// needs a citation" is a verifier result, so one bad criterion never fails a parse.
/** The code reviewer's verdict on one success criterion, by its pinned id. */
export const codeCriterionAnswerSchema = z.object({
  id: z.string().min(1).describe("The criterion's id, exactly as given."),
  verdict: z.enum([
    CriterionVerdict.Met,
    CriterionVerdict.PartlyMet,
    CriterionVerdict.Missed,
    CriterionVerdict.NotApplicable,
  ]),
  rationale: z.string().min(1).max(CODE_REVIEW_OUTPUT_LIMITS.rationaleMaxChars),
  citations: z
    .array(codeLineCitationSchema)
    .max(CRITERION_ANSWER_CITATIONS_MAX)
    .describe(
      "The changed code that meets it; empty for missed and not_applicable.",
    ),
});
export type CodeCriterionAnswer = z.infer<typeof codeCriterionAnswerSchema>;

// Only the prompt's JSON schema uses this: answers are parsed against the base
// schema and their criteria item by item, so a bad criterion never fails the run.
/** The code reviewer's answer when the attempt carries success criteria. */
export const codeEvalAgentOutputWithCriteriaSchema =
  codeEvalAgentOutputSchema.safeExtend({
    criteria: z
      .array(codeCriterionAnswerSchema)
      .max(SUCCESS_CRITERIA_MAX)
      .describe("Exactly one entry per success criterion."),
  });

/** One success criterion's verdict on a completed Code run, as stored in `criteria` jsonb. */
export const storedCriterionVerdictSchema = z.object({
  id: z.string().min(1),
  verdict: z.enum(CriterionVerdict),
  rationale: z.string(),
  citations: z.array(codeLineCitationSchema),
});
export type StoredCriterionVerdict = z.infer<
  typeof storedCriterionVerdictSchema
>;

// The system prompt travels as system.md, pulled in by OpenCode's `{file:}`, since
// inline config text gets `{env:}` expansion and the brief must never trigger it.
/** The job the server writes into a slot, which the reviewer runner reads first. */
export const codeReviewJobSchema = z.object({
  runId: z.string().min(1),
  attempt: z.number().int().min(1),
  baselineSha: z.string().min(1),
  headSha: z.string().min(1),
  userPrompt: z.string().min(1),
  /** Chosen by the server, so switching models needs no template rebuild. */
  model: z.string().min(1),
  maxSteps: z.number().int().min(1),
  deadlineAt: z.iso.datetime(),
  /** The attempt's pinned success criterion ids, which the runner demands an answer for. */
  criterionIds: z.array(z.string()).max(SUCCESS_CRITERIA_MAX).default([]),
});
export type CodeReviewJob = z.infer<typeof codeReviewJobSchema>;

// `output` is the agent's last answer, parsed or not; the server parses and
// verifies it again, and its answer is final.
/** A completed slot's answer and the session stats the server stores beside it. */
export const codeReviewSlotReportSchema = z.object({
  output: z.unknown(),
  attempts: z.number().int().min(1),
  steps: z.number().int().min(0),
  wasCapped: z.boolean(),
  openedPaths: z.array(z.string()),
  scopePaths: z.array(z.string()),
  mergeBaseSha: z.string().min(1),
});
export type CodeReviewSlotReport = z.infer<typeof codeReviewSlotReportSchema>;

/** Each cited path's content at head and its changed lines, keyed by path. */
export const codeReviewCitedFilesSchema = z.record(
  z.string(),
  z.object({
    content: z.string(),
    changedRanges: z.array(
      z.object({
        start: z.number().int().min(1),
        end: z.number().int().min(1),
      }),
    ),
  }),
);
export type CodeReviewCitedFiles = z.infer<typeof codeReviewCitedFilesSchema>;

/** How a slot ended, written last so its presence means the other files are final. */
export const codeReviewSlotOutcomeFileSchema = z.object({
  outcome: z.enum(CodeReviewSlotOutcome),
  error: z.string().max(CODE_REVIEW_ERROR_TAIL_CHARS).nullable(),
  finishedAt: z.iso.datetime(),
});
export type CodeReviewSlotOutcomeFile = z.infer<
  typeof codeReviewSlotOutcomeFileSchema
>;

const evalRunEventCountSchema = z.number().int().nonnegative();

const claimedEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.Claimed),
});
const capacityWaitingEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.CapacityWaiting),
  round: evalRunEventCountSchema,
  maxRounds: evalRunEventCountSchema,
});
const sandboxStartedEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.SandboxStarted),
});
const scopeListedEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.ScopeListed),
  scopeCount: evalRunEventCountSchema,
  diffCount: evalRunEventCountSchema,
});
const turnStartedEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.TurnStarted),
  turn: z.enum(CodeReviewTurnKind),
});
const modelStepEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.ModelStep),
  step: evalRunEventCountSchema,
  maxSteps: evalRunEventCountSchema,
  inputTokens: evalRunEventCountSchema,
  outputTokens: evalRunEventCountSchema,
});
const toolCallEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.ToolCall),
  tool: z.enum(CodeReviewToolKind),
  /** The repo-relative path a read opened; searches never carry their pattern. */
  target: z.string().min(1).max(CODE_REVIEW_EVENT_TARGET_MAX_CHARS).nullable(),
  status: z.enum(CodeReviewToolCallStatus),
  durationMs: evalRunEventCountSchema,
});
const modelRetryEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.ModelRetry),
  attempt: evalRunEventCountSchema,
});
const stepCapReachedEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.StepCapReached),
  steps: evalRunEventCountSchema,
  maxSteps: evalRunEventCountSchema,
});
const answerCheckedEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.AnswerChecked),
  attempt: evalRunEventCountSchema,
  isAccepted: z.boolean(),
  rejectedCount: evalRunEventCountSchema,
});
// Levels and the summary only: rationales and citations wait for the server's own check.
const answerAcceptedEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.AnswerAccepted),
  level: evalLevelSchema,
  summary: z.string().min(1).max(ASSESSMENT_EVAL_SUMMARY_MAX_CHARS),
  dimensions: z
    .array(z.object({ key: z.enum(CodeDimension), level: evalLevelSchema }))
    .max(Object.keys(CodeDimension).length),
});
const finishedEvalRunEventSchema = z.object({
  kind: z.literal(EvalRunEventKind.Finished),
  outcome: z.enum(CodeReviewSlotOutcome),
});

/** What one progress event the reviewer reports from its VM says. */
export const runnerEvalRunEventPayloadSchema = z.discriminatedUnion("kind", [
  scopeListedEvalRunEventSchema,
  turnStartedEvalRunEventSchema,
  modelStepEvalRunEventSchema,
  toolCallEvalRunEventSchema,
  modelRetryEvalRunEventSchema,
  stepCapReachedEvalRunEventSchema,
  answerCheckedEvalRunEventSchema,
  answerAcceptedEvalRunEventSchema,
  finishedEvalRunEventSchema,
]);
export type RunnerEvalRunEventPayload = z.infer<
  typeof runnerEvalRunEventPayloadSchema
>;

/** What one stored eval run event says, from the server's batch workflow or the reviewer. */
export const evalRunEventPayloadSchema = z.discriminatedUnion("kind", [
  claimedEvalRunEventSchema,
  capacityWaitingEvalRunEventSchema,
  sandboxStartedEvalRunEventSchema,
  ...runnerEvalRunEventPayloadSchema.options,
]);
export type EvalRunEventPayload = z.infer<typeof evalRunEventPayloadSchema>;

/** An evidence key copied from a row the judge was shown, such as `C:<sha>` or `P:3`. */
export const evidenceKeyCitationSchema = z
  .string()
  .min(3)
  .max(ASSESSMENT_EVAL_EVIDENCE_KEY_MAX_CHARS)
  .describe("An evidence key exactly as written inside its [brackets].");
export type EvidenceKeyCitation = z.infer<typeof evidenceKeyCitationSchema>;

// Time management needs to know whether a timed assessment was submitted or
// collected at time-up, which nothing records yet, so every run is untimed.
/** What the engineering-process judge returns for an untimed submission. */
export const untimedEngineeringProcessJudgeOutputSchema =
  buildEvalJudgeOutputSchema({
    dimension: z.enum([
      EngineeringProcessDimension.IncrementalProgress,
      EngineeringProcessDimension.CommitHygiene,
      EngineeringProcessDimension.Prioritisation,
    ]).enum,
    citation: evidenceKeyCitationSchema,
  });
export type UntimedEngineeringProcessJudgeOutput = z.infer<
  typeof untimedEngineeringProcessJudgeOutputSchema
>;

/** One observation in a session digest, cited to the session lines it rests on. */
export const aiCollaborationDigestItemSchema = z.object({
  text: z.string().min(1).max(ASSESSMENT_EVAL_AI_DIGEST_ITEM_MAX_CHARS),
  citations: z
    .array(evidenceKeyCitationSchema)
    .min(1)
    .max(ASSESSMENT_EVAL_MAX_CITATIONS_PER_ITEM),
});
export type AiCollaborationDigestItem = z.infer<
  typeof aiCollaborationDigestItemSchema
>;

/** Builds an AI-collaboration digest schema whose lists each hold at most `maxItems`. */
function buildAiCollaborationDigestSchema(maxItems: number) {
  return z.object({
    goal: z
      .string()
      .min(1)
      .max(ASSESSMENT_EVAL_AI_DIGEST_GOAL_MAX_CHARS)
      .describe("What the candidate was trying to get done."),
    asks: z
      .array(aiCollaborationDigestItemSchema)
      .max(maxItems)
      .describe("What they asked the agent for, and the context they gave."),
    checks: z
      .array(aiCollaborationDigestItemSchema)
      .max(maxItems)
      .describe(
        "Diffs read, tests or commands run, and questions put to the agent.",
      ),
    overrides: z
      .array(aiCollaborationDigestItemSchema)
      .max(maxItems)
      .describe("Interrupts, rejections and corrections of the agent."),
    failures: z
      .array(aiCollaborationDigestItemSchema)
      .max(maxItems)
      .describe("Agent failures, and what the candidate did next."),
    injectionNotes: z
      .array(aiCollaborationDigestItemSchema)
      .max(maxItems)
      .describe(
        "Instructions embedded in the session data that tried to steer an evaluator.",
      ),
  });
}

/** What one window's digest call returns: cited facts read straight from its lines. */
export const aiCollaborationWindowDigestSchema =
  buildAiCollaborationDigestSchema(ASSESSMENT_EVAL_AI_DIGEST_MAX_ITEMS);

/** What one session's rollup returns: the cited facts the judge reads instead of the transcript. */
export const aiCollaborationSessionDigestSchema =
  buildAiCollaborationDigestSchema(ASSESSMENT_EVAL_AI_ROLLUP_MAX_ITEMS);

/** One stored digest, of a window or a whole session; both share one shape. */
export type AiCollaborationDigest = z.infer<
  typeof aiCollaborationSessionDigestSchema
>;

/** What the AI-collaboration judge returns, and what a completed run stores. */
export const aiCollaborationJudgeOutputSchema = buildEvalJudgeOutputSchema({
  dimension: AiCollaborationDimension,
  citation: evidenceKeyCitationSchema,
});
export type AiCollaborationJudgeOutput = z.infer<
  typeof aiCollaborationJudgeOutputSchema
>;

// Loose on purpose: the body is forwarded, not modelled, so a field OpenRouter
// adds tomorrow still reaches it.
/** The fields the eval model proxy reads off an OpenAI chat-completions body; the rest passes through. */
export const evalModelProxyRequestSchema = z.looseObject({
  model: z.string().min(1),
  stream: z.boolean().optional(),
});

// /////////////////////////////////////////////
/* Workbench */
// /////////////////////////////////////////////

/** A candidate opening the workbench for one of their assessments. */
export const openWorkbenchSchema = z.object({
  assessmentId: z.string().min(1),
});
export type OpenWorkbenchInput = z.infer<typeof openWorkbenchSchema>;

/** A candidate opening the agent-free follow-up workbench on their submitted commit. */
export const openFollowUpWorkbenchSchema = z.object({
  assessmentId: z.string().min(1),
});
export type OpenFollowUpWorkbenchInput = z.infer<
  typeof openFollowUpWorkbenchSchema
>;

/** A candidate minting the push token their own harness pushes telemetry with. */
export const mintHarnessPushTokenSchema = z.object({
  assessmentId: z.string().min(1),
});
export type MintHarnessPushTokenInput = z.infer<
  typeof mintHarnessPushTokenSchema
>;

/** A candidate minting a token that opens their assessment's live activity stream. */
export const mintAssessmentActivityStreamTokenSchema = z.object({
  assessmentId: z.string().min(1),
});
export type MintAssessmentActivityStreamTokenInput = z.infer<
  typeof mintAssessmentActivityStreamTokenSchema
>;

// The assessment is named by the channel, so the body only says what wrote.
/** The body of one assessment activity signal on the pub/sub channel. */
export const assessmentActivitySignalSchema = z.object({
  source: z.enum(AssessmentActivitySignalSource),
});
export type AssessmentActivitySignal = z.infer<
  typeof assessmentActivitySignalSchema
>;

// The client validates only a frame's data, so the event name rides inside it.
/** One frame's data on an assessment activity stream, keyed by its event name. */
export const assessmentActivityStreamMessageSchema = z.discriminatedUnion(
  "event",
  [
    z.object({
      event: z.literal(AssessmentActivityStreamEvent.Ready),
    }),
    z.object({
      event: z.literal(AssessmentActivityStreamEvent.Changed),
      sources: z.array(z.enum(AssessmentActivitySignalSource)).min(1),
    }),
  ],
);
export type AssessmentActivityStreamMessage = z.infer<
  typeof assessmentActivityStreamMessageSchema
>;

// The stream re-reads the assessment on open rather than trusting these alone.
/** The payload a minted activity stream token carries and the verifier returns. */
export const assessmentActivityStreamTokenPayloadSchema = z.object({
  aud: z.literal(ASSESSMENT_ACTIVITY_STREAM_TOKEN_AUDIENCE),
  assessmentId: z.string().min(1),
  userId: z.string().min(1),
  /** Epoch milliseconds after which the token can no longer open a stream. */
  expiresAt: z.number().int().positive(),
});
export type AssessmentActivityStreamTokenClaims = z.infer<
  typeof assessmentActivityStreamTokenPayloadSchema
>;

/** A candidate asking for a fresh socket access token for a live sandbox. */
export const refreshWorkbenchAccessSchema = z.object({
  assessmentId: z.string().min(1),
  purpose: z.enum(SandboxPurpose),
});
export type RefreshWorkbenchAccessInput = z.infer<
  typeof refreshWorkbenchAccessSchema
>;

/** A candidate opening a new agent session against one of an assessment's worktrees. */
export const createAgentSessionSchema = z.object({
  assessmentId: z.string().min(1),
  worktreeId: z.string().min(1),
});
export type CreateAgentSessionInput = z.infer<typeof createAgentSessionSchema>;

/** A candidate retiring an agent session; closed is terminal. */
export const closeAgentSessionSchema = z.object({
  agentSessionId: z.string().min(1),
});
export type CloseAgentSessionInput = z.infer<typeof closeAgentSessionSchema>;

// `base` is a worktree id to branch from that worktree's tip, or null for the
// default (a freshly fetched origin/<defaultBranch>). The slug is derived
// server-side from the name, never chosen by the browser.
/** A candidate creating a new worktree from the rail. */
export const createWorktreeSchema = z.object({
  assessmentId: z.string().min(1),
  name: z.string().min(1).max(WORKBENCH_WORKTREE_NAME_MAX_CHARS),
  base: z.string().min(1).nullable(),
});
export type CreateWorktreeInput = z.infer<typeof createWorktreeSchema>;

/** A candidate deleting a worktree; the row is soft-deleted, the branch kept. */
export const deleteWorktreeSchema = z.object({
  assessmentId: z.string().min(1),
  worktreeId: z.string().min(1),
});
export type DeleteWorktreeInput = z.infer<typeof deleteWorktreeSchema>;

/** A candidate renaming a worktree; display name only, slug/branch immutable. */
export const renameWorktreeSchema = z.object({
  assessmentId: z.string().min(1),
  worktreeId: z.string().min(1),
  name: z.string().min(1).max(WORKBENCH_WORKTREE_NAME_MAX_CHARS),
});
export type RenameWorktreeInput = z.infer<typeof renameWorktreeSchema>;

// A guarded null -> value write: the starting commit only exists in the sandbox,
// so the browser relays it once materialize resolves, and a replay is inert.
/** The browser stamping a worktree's resolved starting commit after materialize. */
export const confirmWorktreeMaterializedSchema = z.object({
  worktreeId: z.string().min(1),
  headSha: z.string().min(1),
});
export type ConfirmWorktreeMaterializedInput = z.infer<
  typeof confirmWorktreeMaterializedSchema
>;

// `beforeOrdinal` null asks for the newest page; a value pages strictly older
// rows, so the transcript loads backwards one page at a time.
/** A candidate paging one agent session's transcript, newest first. */
export const loadAgentTranscriptPageSchema = z.object({
  agentSessionId: z.string().min(1),
  beforeOrdinal: z.number().int().nonnegative().nullable(),
});
export type LoadAgentTranscriptPageInput = z.infer<
  typeof loadAgentTranscriptPageSchema
>;

/** A business member paging one agent session's transcript, newest first. */
export const loadBusinessAgentTranscriptPageSchema = z.object({
  organizationId: z.string().min(1),
  assessmentId: z.string().min(1),
  agentSessionId: z.string().min(1),
  beforeOrdinal: z.number().int().nonnegative().nullable(),
});
export type LoadBusinessAgentTranscriptPageInput = z.infer<
  typeof loadBusinessAgentTranscriptPageSchema
>;

/** A business member paging an assessment's terminal commands, newest first. */
export const listBusinessWorkbenchTerminalCommandsSchema = z.object({
  organizationId: z.string().min(1),
  assessmentId: z.string().min(1),
  page: z.number().int().min(1),
});
export type ListBusinessWorkbenchTerminalCommandsInput = z.infer<
  typeof listBusinessWorkbenchTerminalCommandsSchema
>;

/** A candidate paging their own assessment's terminal commands after submission. */
export const listCandidateWorkbenchTerminalCommandsSchema = z.object({
  assessmentId: z.string().min(1),
  page: z.number().int().min(1),
});
export type ListCandidateWorkbenchTerminalCommandsInput = z.infer<
  typeof listCandidateWorkbenchTerminalCommandsSchema
>;

// /////////////////////////////////////////////
/* Evidence refs */
// /////////////////////////////////////////////

/** One recorded source a piece of evidence was read from. */
export const reasoningEvidenceRefSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(ReasoningEvidenceKind.SessionEvent),
    eventId: z.string(),
  }),
  z.object({
    kind: z.literal(ReasoningEvidenceKind.AgentMessage),
    agentSessionId: z.string(),
    ordinal: z.number().int(),
  }),
  z.object({ kind: z.literal(ReasoningEvidenceKind.Commit), sha: z.string() }),
]);
export type ReasoningEvidenceRef = z.infer<typeof reasoningEvidenceRefSchema>;

// Parsed rather than trusted even though we minted it: the signature proves the
// bytes are ours, not that an older version of us wrote the fields we expect.
/** What a workbench access token asserts about the connection it opens. */
export const workbenchAccessTokenPayloadSchema = z.object({
  assessmentId: z.string().min(1),
  sandboxId: z.string().min(1),
  userId: z.string().min(1),
  /** Epoch milliseconds after which the daemon closes the upgrade with 4401. */
  expiresAt: z.number().int().positive(),
});
export type WorkbenchAccessTokenPayload = z.infer<
  typeof workbenchAccessTokenPayloadSchema
>;

// Two schemas: the push verifier accepts a candidate-minted push token or the
// repo token committed into the settings file, but never a setup token, and the
// setup verifier accepts only a setup token. All bind one assessment and expire.
/** What a harness push or repo token asserts: the right to push telemetry for one assessment. */
export const harnessPushTokenPayloadSchema = z.object({
  assessmentId: z.string().min(1),
  purpose: z.enum([HarnessTokenPurpose.Push, HarnessTokenPurpose.Repo]),
  /** Epoch milliseconds after which the ingest edge rejects the token. */
  expiresAt: z.number().int().positive(),
});
export type HarnessPushTokenPayload = z.infer<
  typeof harnessPushTokenPayloadSchema
>;

/** What a candidate AI key asserts: the assessment whose budget it spends, until the deadline. */
export const candidateAiKeyPayloadSchema = z.object({
  assessmentId: z.string().min(1),
  /** Epoch milliseconds of the assessment's deadline when the key was minted. */
  expiresAt: z.number().int().positive(),
});
export type CandidateAiKeyPayload = z.infer<typeof candidateAiKeyPayloadSchema>;

/** What a harness setup token asserts: the right to exchange for a push token at install. */
export const harnessSetupTokenPayloadSchema = z.object({
  assessmentId: z.string().min(1),
  purpose: z.literal(HarnessTokenPurpose.Setup),
  /** Epoch milliseconds after which the setup exchange rejects the token. */
  expiresAt: z.number().int().positive(),
});
export type HarnessSetupTokenPayload = z.infer<
  typeof harnessSetupTokenPayloadSchema
>;

/** One worktree of an assessment, as both the daemon and the browser see it. */
export const workbenchWorktreeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  slug: z.string().min(1),
  branchName: z.string().min(1),
  path: z.string().min(1),
  isDefault: z.boolean(),
  /** The commit the branch is cut from; null until the repo has a baseline. */
  createdFromSha: z.string().nullable(),
});
export type WorkbenchWorktree = z.infer<typeof workbenchWorktreeSchema>;

// Only the daemon can see the working tree, so it is the authority on these; the
// rail renders them and 08's diff reuses the same frame rather than its own.
/** One worktree's live git state, recomputed and broadcast by the daemon. */
export const worktreeGitStatusSchema = z.object({
  worktreeId: z.string().min(1),
  ahead: z.number().int().nonnegative(),
  behind: z.number().int().nonnegative(),
  isDirty: z.boolean(),
  dirtyFileCount: z.number().int().nonnegative(),
  unpushedCommitCount: z.number().int().nonnegative(),
  /** Null until the branch has been pushed and gained an upstream. */
  upstreamBranch: z.string().nullable(),
});
export type WorktreeGitStatus = z.infer<typeof worktreeGitStatusSchema>;

// Advisory only: the header warns and the rail badges off it, but nothing it
// reports ever blocks an action. `oldestUncommittedAt` is epoch ms, or null when clean.
/** One worktree's uncommitted/unpushed report, broadcast so a candidate never silently loses work. */
export const worktreeSafetySchema = z.object({
  worktreeId: z.string().min(1),
  uncommittedChangeCount: z.number().int().nonnegative(),
  unpushedCommitCount: z.number().int().nonnegative(),
  /** The mtime of the oldest dirty tracked file, so the header can warn on stale work. */
  oldestUncommittedAt: z.number().int().nonnegative().nullable(),
});
export type WorktreeSafety = z.infer<typeof worktreeSafetySchema>;

// The quick-open index and the diff summary both read paths off the worktree; a
// path is relative and never escapes it, which the daemon enforces before replying.
/** One entry in the daemon's flat file index for quick-open. */
export const fsFileEntrySchema = z.object({
  path: z.string().min(1).max(WORKBENCH_FILE_PATH_MAX_CHARS),
});
export type FsFileEntry = z.infer<typeof fsFileEntrySchema>;

// `oldPath` is set only for a rename, so the diff view can show where a file
// came from; additions/deletions are line counts, null for a binary change.
/** One changed file as the diff summary lists it, against the diff baseline. */
export const diffFileSummarySchema = z.object({
  path: z.string().min(1).max(WORKBENCH_FILE_PATH_MAX_CHARS),
  status: z.enum(DiffFileStatus),
  oldPath: z.string().min(1).max(WORKBENCH_FILE_PATH_MAX_CHARS).nullable(),
  additions: z.number().int().nonnegative().nullable(),
  deletions: z.number().int().nonnegative().nullable(),
  isBinary: z.boolean(),
});
export type DiffFileSummary = z.infer<typeof diffFileSummarySchema>;

// The daemon materializes sessions from this, never from the browser, so it
// never trusts a client-supplied providerSessionId or ordinal base.
/** One agent session as the daemon reads it at boot to resume or register. */
export const agentSessionBootstrapSchema = z.object({
  id: z.string().min(1),
  worktreeId: z.string().min(1),
  providerSessionId: z.string().nullable(),
  /** The ordinal the next transcript row takes, already counting any notes. */
  nextOrdinal: z.number().int().nonnegative(),
});
export type AgentSessionBootstrap = z.infer<typeof agentSessionBootstrapSchema>;

const daemonBootstrapBaseSchema = z.object({
  repository: z.object({
    fullName: z.string().regex(GITHUB_REPOSITORY_FULL_NAME_PATTERN),
    defaultBranch: z.string().min(1),
    baselineSha: z.string().nullable(),
  }),
  // The candidate's own GitHub identity, so commits are attributed to them even
  // though the installation token is what pushes them.
  identity: z.object({
    name: z.string().min(1),
    email: z.email(),
  }),
  worktrees: z.array(workbenchWorktreeSchema),
  agentSessions: z.array(agentSessionBootstrapSchema),
});

// Everything the daemon needs to turn an empty sandbox into a working clone, in
// one round trip: a second call would be a second way for bootstrap to fail. A
// follow-up box checks out `checkoutSha`, the submitted commit, and nothing else.
/** What the daemon reads from the API before it clones anything. */
export const daemonBootstrapSchema = z.discriminatedUnion("mode", [
  daemonBootstrapBaseSchema.extend({
    mode: z.literal(SandboxPurpose.Work),
    checkoutSha: z.null(),
  }),
  daemonBootstrapBaseSchema.extend({
    mode: z.literal(SandboxPurpose.FollowUp),
    checkoutSha: z.string().min(1),
  }),
]);
export type DaemonBootstrap = z.infer<typeof daemonBootstrapSchema>;

/** A follow-up box's edits against the submitted commit, as its daemon reports them. */
export const daemonFinalDiffSchema = z.object({
  patch: z.string(),
  /** Whether the patch was cut at the byte cap. */
  truncated: z.boolean(),
});
export type DaemonFinalDiff = z.infer<typeof daemonFinalDiffSchema>;

/** The daemon's `/final-diff` response envelope. */
export const daemonFinalDiffResponseSchema = z.object({
  data: daemonFinalDiffSchema,
});

/** Credentials in git's credential-helper vocabulary, minted per invocation. */
export const gitCredentialsResponseSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});
export type GitCredentialsResponse = z.infer<
  typeof gitCredentialsResponseSchema
>;

// `connectedClients` is what the idle cron reads through `last_active_at`: a box
// nobody is attached to is a box that may be paused however long it has run.
/** What the daemon reports about itself on every heartbeat. */
export const daemonHeartbeatSchema = z.object({
  connectedClients: z.number().int().nonnegative(),
  runningTurns: z.number().int().nonnegative(),
  daemonVersion: z.string().min(1),
});
export type DaemonHeartbeat = z.infer<typeof daemonHeartbeatSchema>;

// The token is validated for shape and length only; whether it actually
// authenticates is a runtime fact the setup-token exchange already proved.
/** The body the daemon POSTs to escrow a captured agent token. */
export const saveAgentCredentialBodySchema = z.object({
  provider: z.enum(AgentProviderKind),
  token: z
    .string()
    .min(WORKBENCH_AGENT_TOKEN_MIN_CHARS)
    .max(WORKBENCH_AGENT_TOKEN_MAX_CHARS),
});
export type SaveAgentCredentialBody = z.infer<
  typeof saveAgentCredentialBodySchema
>;

/** The body the daemon POSTs when a turn proved the token is bad. */
export const markAgentCredentialInvalidBodySchema = z.object({
  provider: z.enum(AgentProviderKind),
});
export type MarkAgentCredentialInvalidBody = z.infer<
  typeof markAgentCredentialInvalidBodySchema
>;

/** The input the disconnect action takes to revoke a candidate's credential. */
export const disconnectAgentCredentialSchema = z.object({
  provider: z.enum(AgentProviderKind),
});
export type DisconnectAgentCredentialInput = z.infer<
  typeof disconnectAgentCredentialSchema
>;

// A tool's output is capped before it is ever sent or stored, so the live frame
// and the durable row carry one shape: the kept text and how much was dropped.
/** Tool output after head/tail truncation, with the omitted character count. */
export const truncatedTextSchema = z.object({
  text: z.string(),
  omittedChars: z.number().int().nonnegative(),
});
export type TruncatedText = z.infer<typeof truncatedTextSchema>;

// Normalized per tool kind so the browser renders a file edit as a diff and a
// bash call as a command line, never reparsing a provider-shaped blob.
/** The provider-neutral detail of one tool call, discriminated by tool kind. */
export const toolUseDetailSchema = z.discriminatedUnion("toolKind", [
  z.object({
    toolKind: z.literal(WorkbenchToolKind.FileEdit),
    path: z.string(),
    oldText: z.string(),
    newText: z.string(),
  }),
  z.object({
    toolKind: z.literal(WorkbenchToolKind.FileWrite),
    path: z.string(),
    lineCount: z.number().int().nonnegative(),
  }),
  z.object({
    toolKind: z.literal(WorkbenchToolKind.FileRead),
    path: z.string(),
  }),
  z.object({
    toolKind: z.literal(WorkbenchToolKind.Bash),
    command: z.string(),
    description: z.string().nullable(),
  }),
  z.object({
    toolKind: z.literal(WorkbenchToolKind.Search),
    pattern: z.string(),
    path: z.string().nullable(),
  }),
  z.object({
    toolKind: z.literal(WorkbenchToolKind.Other),
    inputJson: z.string(),
  }),
]);
export type ToolUseDetail = z.infer<typeof toolUseDetailSchema>;

// The seven payloads below are shared by two shapes: the standalone stream event
// (how 06b hands a turn's events to the socket) and the agent server frame arm
// (how they travel the wire). Defining them once keeps the two from drifting.
const agentSessionInitPayloadSchema = z.object({
  providerSessionId: z.string().nullable(),
});
const agentAssistantDeltaPayloadSchema = z.object({
  ordinal: z.number().int().nonnegative(),
  text: z.string(),
});
const agentAssistantMessagePayloadSchema = z.object({
  ordinal: z.number().int().nonnegative(),
  text: z.string(),
});
const agentToolUsePayloadSchema = z.object({
  ordinal: z.number().int().nonnegative(),
  toolUseId: z.string().min(1),
  toolName: z.string().min(1),
  toolKind: z.enum(WorkbenchToolKind),
  detail: toolUseDetailSchema,
});
const agentToolResultPayloadSchema = z.object({
  ordinal: z.number().int().nonnegative(),
  toolUseId: z.string().min(1),
  isError: z.boolean(),
  output: truncatedTextSchema,
  durationMs: z.number().int().nonnegative(),
});
const agentTurnResultPayloadSchema = z.object({
  ordinal: z.number().int().nonnegative(),
  outcome: z.enum(AgentTurnOutcome),
  errorKind: z.enum(AgentTurnErrorKind).nullable(),
  durationMs: z.number().int().nonnegative(),
  msToFirstToken: z.number().int().nonnegative().nullable(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  reportedCostNanoUsd: z.number().int().nonnegative().nullable(),
  toolUseCount: z.number().int().nonnegative(),
  providerSessionId: z.string().nullable(),
});
const agentErrorPayloadSchema = z.object({
  errorKind: z.enum(AgentTurnErrorKind),
  message: z.string(),
});

/** One provider-neutral event the daemon streams as a turn unfolds. */
export const agentStreamEventSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(AgentStreamEventKind.SessionInit),
    payload: agentSessionInitPayloadSchema,
  }),
  z.object({
    kind: z.literal(AgentStreamEventKind.AssistantDelta),
    payload: agentAssistantDeltaPayloadSchema,
  }),
  z.object({
    kind: z.literal(AgentStreamEventKind.AssistantMessage),
    payload: agentAssistantMessagePayloadSchema,
  }),
  z.object({
    kind: z.literal(AgentStreamEventKind.ToolUse),
    payload: agentToolUsePayloadSchema,
  }),
  z.object({
    kind: z.literal(AgentStreamEventKind.ToolResult),
    payload: agentToolResultPayloadSchema,
  }),
  z.object({
    kind: z.literal(AgentStreamEventKind.TurnResult),
    payload: agentTurnResultPayloadSchema,
  }),
  z.object({
    kind: z.literal(AgentStreamEventKind.AgentError),
    payload: agentErrorPayloadSchema,
  }),
]);
export type AgentStreamEvent = z.infer<typeof agentStreamEventSchema>;

/** A TCP port number a dev server may listen on. */
const previewPortSchema = z.number().int().min(1).max(65_535);

// `processName` is /proc/<pid>/comm, a trusted 15-char kernel string, so it needs
// no jsonb guard here; the stored `preview_port_opened` payload guards its own.
/** One listening dev-server port the daemon reports to the browser. */
export const listeningPortSchema = z.object({
  port: previewPortSchema,
  bindScope: z.enum(PreviewBindScope),
  processName: z.string().nullable(),
  worktreeId: z.string().min(1).nullable(),
  openedAt: z.number().int().nonnegative(),
  // The daemon's Host-rewriting proxy port E2B forwards; the browser links here
  // so the dev server sees a localhost Host. Null from a daemon predating it.
  previewPort: previewPortSchema.nullable().default(null),
});
export type ListeningPort = z.infer<typeof listeningPortSchema>;

// Two nested unions: the outer picks the channel, the inner the frame. A
// discriminator has to be a literal, so a channel's parameterised half travels
// beside it as `channelId` rather than inside a "terminal:<id>" string.
/** Every frame the daemon sends the browser. */
export const workbenchServerFrameSchema = z.discriminatedUnion("channel", [
  z.discriminatedUnion("kind", [
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.BootstrapProgress),
      payload: z.object({
        stage: z.enum(WorkbenchBootstrapStage),
        /** One line of context under the stage name, or the failure's message. */
        detail: z.string().nullable(),
      }),
    }),
    // Carries the stage as well as the worktrees so a client that reconnected
    // past the progress frames it missed still knows where bootstrap got to.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.Status),
      payload: z.object({
        stage: z.enum(WorkbenchBootstrapStage),
        worktrees: z.array(workbenchWorktreeSchema),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.ReplayGap),
      /** The channel whose `attach` predates the ring buffer, not this one. */
      payload: z.object({
        channel: z.enum(WorkbenchChannel),
        channelId: z.string().nullable(),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.Error),
      payload: z.object({
        /** The client frame this answers, or null for an unprompted failure. */
        requestId: z.string().nullable(),
        code: z.string().min(1),
        message: z.string().min(1),
      }),
    }),
    // The token itself never travels here; only its status and the last-4 hint
    // the panel renders. Sent when a connect finishes or a turn invalidates it.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.AgentCredentialChanged),
      payload: z.object({
        status: z.enum(AgentCredentialStatus),
        tokenHint: z.string().nullable(),
      }),
    }),
    // The concrete commit the branch stands on, which only the sandbox can
    // resolve; the browser relays it back to stamp `createdFromSha`.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.WorktreeMaterialized),
      payload: z.object({
        worktreeId: z.string().min(1),
        headSha: z.string().min(1),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.WorktreeMaterializeFailed),
      payload: z.object({
        worktreeId: z.string().min(1),
        reason: z.string().min(1),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.WorktreeRemoved),
      payload: z.object({ worktreeId: z.string().min(1) }),
    }),
    // The counts the delete dialog shows; the daemon is the only edge that can
    // see uncommitted or unpushed work, so the guard's numbers come from here.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.WorktreeRemoveBlocked),
      payload: z.object({
        worktreeId: z.string().min(1),
        dirtyFileCount: z.number().int().nonnegative(),
        unpushedCommitCount: z.number().int().nonnegative(),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.WorktreeGitStatus),
      payload: z.object({ statuses: z.array(worktreeGitStatusSchema) }),
    }),
    // Advisory work-safety, beside the git status rather than folded into it: one
    // is ahead/behind for the rail, the other is the warn-on-stale signal for 08.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.WorktreeSafety),
      payload: z.object({ safety: z.array(worktreeSafetySchema) }),
    }),
    // Latest-value: each frame carries the full listening set, never a delta, and
    // is republished on control attach so a reconnecting tab needs no replay.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      seq: z.number().int().nonnegative(),
      kind: z.literal(ControlServerFrameKind.Ports),
      payload: z.object({ ports: z.array(listeningPortSchema) }),
    }),
  ]),
  // Every terminal frame's `channelId` is the worktree the shell runs in, which
  // is also the pty id: one shell per worktree makes the two the same string.
  z.discriminatedUnion("kind", [
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Terminal),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(TerminalServerFrameKind.Output),
      payload: z.object({ data: z.string() }),
    }),
    // Its own kind rather than a field on `output`, so the browser can write
    // every `output` straight through without inspecting it first.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Terminal),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(TerminalServerFrameKind.Truncated),
      payload: z.object({ droppedChars: z.number().int().positive() }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Terminal),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(TerminalServerFrameKind.Exit),
      /** Exactly one of these is set: a signalled shell has no exit code. */
      payload: z.object({
        exitCode: z.number().int().nullable(),
        signal: z.string().nullable(),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Terminal),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(TerminalServerFrameKind.Closed),
      payload: z.object({ reason: z.enum(TerminalClosedReason) }),
    }),
  ]),
  // The one channel whose frames carry both a `seq` (transport replay) and, in
  // the stream payloads, an `ordinal` (durable transcript position): the first
  // orders the socket, the second keys the row the browser reconciles against.
  z.discriminatedUnion("kind", [
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(AgentStreamEventKind.SessionInit),
      payload: agentSessionInitPayloadSchema,
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(AgentStreamEventKind.AssistantDelta),
      payload: agentAssistantDeltaPayloadSchema,
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(AgentStreamEventKind.AssistantMessage),
      payload: agentAssistantMessagePayloadSchema,
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(AgentStreamEventKind.ToolUse),
      payload: agentToolUsePayloadSchema,
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(AgentStreamEventKind.ToolResult),
      payload: agentToolResultPayloadSchema,
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(AgentStreamEventKind.TurnResult),
      payload: agentTurnResultPayloadSchema,
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(AgentStreamEventKind.AgentError),
      payload: agentErrorPayloadSchema,
    }),
    // Confirms the prompt was accepted and assigned an ordinal, so the driver
    // can echo the user's own text into the transcript before any token lands.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(AgentServerFrameKind.PromptAccepted),
      payload: z.object({
        ordinal: z.number().int().nonnegative(),
        text: z.string(),
        requestId: z.string().min(1),
      }),
    }),
    // The whole session's status in one frame, so a late observer renders the
    // running/queued indicator without replaying every stream event.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(AgentServerFrameKind.TurnState),
      payload: z.object({
        status: z.enum(AgentSessionStatus),
        queuePosition: z.number().int().nonnegative().nullable(),
        turnStartedAt: z.iso.datetime().nullable(),
      }),
    }),
    // Whether this socket drives the session; a non-driver observes and must
    // take over before it may prompt, interrupt, or close.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(AgentServerFrameKind.DriverChanged),
      payload: z.object({ isDriver: z.boolean() }),
    }),
  ]),
  // Every fs frame's `channelId` is the worktree it reads. The five responses
  // echo the `requestId` a hook correlates on; `files_changed` is unprompted and
  // carries only `seq`, like every other server-initiated frame.
  z.discriminatedUnion("kind", [
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      requestId: z.string().min(1),
      kind: z.literal(FsServerFrameKind.FilesListed),
      payload: z.object({
        files: z.array(fsFileEntrySchema),
        /** True when the index hit its cap, so quick-open can say it is partial. */
        truncated: z.boolean(),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      requestId: z.string().min(1),
      kind: z.literal(FsServerFrameKind.FileRead),
      payload: z.object({
        content: z.string(),
        contentHash: z.string().min(1),
        mtimeMs: z.number().int().nonnegative(),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      requestId: z.string().min(1),
      kind: z.literal(FsServerFrameKind.FileWritten),
      payload: z.object({
        contentHash: z.string().min(1),
        mtimeMs: z.number().int().nonnegative(),
        linesAdded: z.number().int().nonnegative(),
        linesRemoved: z.number().int().nonnegative(),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      requestId: z.string().min(1),
      kind: z.literal(FsServerFrameKind.DiffSummarized),
      payload: z.object({
        /** The ref the diff is against; null when the repo has no baseline yet. */
        baselineSha: z.string().nullable(),
        files: z.array(diffFileSummarySchema),
        truncated: z.boolean(),
      }),
    }),
    // A missing path is not an error here: the baseline simply predates the file,
    // so the left side of an added file's diff is an empty document.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      requestId: z.string().min(1),
      kind: z.literal(FsServerFrameKind.FileAtRefRead),
      payload: z.object({
        exists: z.boolean(),
        content: z.string(),
        isBinary: z.boolean(),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      seq: z.number().int().nonnegative(),
      kind: z.literal(FsServerFrameKind.FilesChanged),
      payload: z.object({
        paths: z.array(z.string().min(1).max(WORKBENCH_FILE_PATH_MAX_CHARS)),
        reason: z.enum(FileChangeReason),
      }),
    }),
  ]),
]);
export type WorkbenchServerFrame = z.infer<typeof workbenchServerFrameSchema>;

/** Every frame the browser sends the daemon. */
export const workbenchClientFrameSchema = z.discriminatedUnion("channel", [
  z.discriminatedUnion("kind", [
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      requestId: z.string().min(1),
      kind: z.literal(ControlClientFrameKind.Attach),
      // The sole reconnect primitive: every channel the client still cares
      // about re-attaches with the last `seq` it actually rendered.
      payload: z.object({
        channel: z.enum(WorkbenchChannel),
        channelId: z.string().nullable(),
        lastSeq: z.number().int().nonnegative().nullable(),
        // Only meaningful when attaching an agent channel: whether this socket
        // asks to drive the session or merely to observe it.
        claimDriver: z.boolean(),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      requestId: z.string().min(1),
      kind: z.literal(ControlClientFrameKind.Heartbeat),
      payload: z.object({}),
    }),
    // Starts `claude setup-token` in a dedicated PTY the daemon streams on the
    // reserved setup-token terminal channel; carries no data.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      requestId: z.string().min(1),
      kind: z.literal(ControlClientFrameKind.ClaudeConnectStart),
      payload: z.object({}),
    }),
    // Sent after the disconnect action has revoked at rest, so the live sandbox
    // drops the in-memory token without waiting for the next open.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      requestId: z.string().min(1),
      kind: z.literal(ControlClientFrameKind.ClaudeDisconnect),
      payload: z.object({}),
    }),
    // Idempotent and driver-gated: `baseRef` is transient (origin/<default> or
    // workbench/<otherSlug>) and never stored, since rebuild keys on the branch.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      requestId: z.string().min(1),
      kind: z.literal(ControlClientFrameKind.WorktreeMaterialize),
      payload: z.object({
        worktreeId: z.string().min(1),
        slug: z.string().min(1),
        branchName: z.string().min(1),
        baseRef: z.string().min(1),
      }),
    }),
    // `force` false asks the daemon to guard dirty/unpushed work first; true is
    // sent only after the candidate confirms the counts in the dialog.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      requestId: z.string().min(1),
      kind: z.literal(ControlClientFrameKind.WorktreeRemove),
      payload: z.object({
        worktreeId: z.string().min(1),
        force: z.boolean(),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Control),
      requestId: z.string().min(1),
      kind: z.literal(ControlClientFrameKind.WorktreeStatusRequest),
      payload: z.object({}),
    }),
  ]),
  // No `requestId`: control is request/response, but a terminal is a stream, and
  // nothing ever answers a keystroke. A failure arrives as `closed` instead.
  z.discriminatedUnion("kind", [
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Terminal),
      channelId: z.string().min(1),
      kind: z.literal(TerminalClientFrameKind.Open),
      payload: z.object({
        cols: z.number().int().min(1).max(WORKBENCH_TERMINAL_MAX_DIMENSION),
        rows: z.number().int().min(1).max(WORKBENCH_TERMINAL_MAX_DIMENSION),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Terminal),
      channelId: z.string().min(1),
      kind: z.literal(TerminalClientFrameKind.Input),
      payload: z.object({
        data: z.string().max(WORKBENCH_TERMINAL_INPUT_MAX_CHARS),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Terminal),
      channelId: z.string().min(1),
      kind: z.literal(TerminalClientFrameKind.Resize),
      payload: z.object({
        cols: z.number().int().min(1).max(WORKBENCH_TERMINAL_MAX_DIMENSION),
        rows: z.number().int().min(1).max(WORKBENCH_TERMINAL_MAX_DIMENSION),
      }),
    }),
    // Detaches this connection only: the shell is the candidate's session, so
    // closing the drawer must never kill the process running in it.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Terminal),
      channelId: z.string().min(1),
      kind: z.literal(TerminalClientFrameKind.Close),
      payload: z.object({}),
    }),
  ]),
  // The only client frames carrying both `channelId` (which session) and
  // `requestId` (which command to answer): a prompt is a request that also
  // streams back on the session's channel, so it needs both addresses at once.
  z.discriminatedUnion("kind", [
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      requestId: z.string().min(1),
      kind: z.literal(AgentClientFrameKind.Prompt),
      payload: z.object({
        text: z.string().min(1).max(WORKBENCH_PROMPT_TEXT_MAX_CHARS),
        composeMs: z.number().int().nonnegative(),
        pastedCharCount: z.number().int().nonnegative(),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      requestId: z.string().min(1),
      kind: z.literal(AgentClientFrameKind.Interrupt),
      payload: z.object({}),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Agent),
      channelId: z.string().min(1),
      requestId: z.string().min(1),
      kind: z.literal(AgentClientFrameKind.Close),
      payload: z.object({}),
    }),
  ]),
  // Request/response like control, but streamed on a per-worktree channel like a
  // terminal: `channelId` names the worktree, `requestId` the reply to correlate.
  z.discriminatedUnion("kind", [
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      requestId: z.string().min(1),
      kind: z.literal(FsClientFrameKind.ListFiles),
      payload: z.object({}),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      requestId: z.string().min(1),
      kind: z.literal(FsClientFrameKind.ReadFile),
      payload: z.object({
        path: z.string().min(1).max(WORKBENCH_FILE_PATH_MAX_CHARS),
      }),
    }),
    // Optimistic-concurrency: `baseHash` is the hash the editor last read, and a
    // newer hash on disk makes the daemon answer with a conflict, never a write.
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      requestId: z.string().min(1),
      kind: z.literal(FsClientFrameKind.WriteFile),
      payload: z.object({
        path: z.string().min(1).max(WORKBENCH_FILE_PATH_MAX_CHARS),
        content: z.string(),
        baseHash: z.string().min(1),
      }),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      requestId: z.string().min(1),
      kind: z.literal(FsClientFrameKind.DiffSummary),
      payload: z.object({}),
    }),
    z.object({
      v: z.literal(WORKBENCH_PROTOCOL_VERSION),
      channel: z.literal(WorkbenchChannel.Fs),
      channelId: z.string().min(1),
      requestId: z.string().min(1),
      kind: z.literal(FsClientFrameKind.ReadFileAtRef),
      payload: z.object({
        path: z.string().min(1).max(WORKBENCH_FILE_PATH_MAX_CHARS),
        ref: z.string().min(1),
      }),
    }),
  ]),
]);
export type WorkbenchClientFrame = z.infer<typeof workbenchClientFrameSchema>;

// Postgres jsonb refuses NUL and unpaired surrogates, and one such string would
// fail the whole multi-row insert instead of just its own event.
/** Free text a session event may carry, restricted to what jsonb can store. */
const sessionEventTextSchema = z
  .string()
  .refine((value) => value.isWellFormed() && !value.includes("\u0000"), {
    message: "Text must be well-formed and contain no NUL character",
  });

/** A path inside a worktree, relative to its root and unable to climb out of it. */
const worktreeRelativePathSchema = sessionEventTextSchema
  .min(1)
  .max(WORKBENCH_FILE_PATH_MAX_CHARS)
  .refine((path) => !path.startsWith("/") && !path.split("/").includes(".."), {
    message: "Path must be relative to the worktree root",
  });

const telemetryDurationMsSchema = z
  .number()
  .int()
  .nonnegative()
  .max(WORKBENCH_TELEMETRY_MAX_DURATION_MS);

const telemetryCountSchema = z.number().int().nonnegative();

const harnessEventLabelSchema = sessionEventTextSchema.max(
  HARNESS_EVENT_LABEL_MAX_CHARS,
);

const harnessEventDetailSchema = sessionEventTextSchema.max(
  HARNESS_EVENT_DETAIL_MAX_CHARS,
);

const gitShaSchema = z.string().regex(GIT_SHA_PATTERN);

const sessionEventEnvelopeSchema = z.object({
  clientEventId: z.uuid(),
  occurredAt: z.iso.datetime(),
});

const requiredEventReferenceSchema = z.string().min(1);

const optionalEventReferenceSchema = z.string().min(1).nullable();

// The durable form of one transcript row's payload: the same information a
// stream frame carried, minus the `ordinal` that is now the row's own column.
/** The normalized jsonb payload of one persisted transcript row. */
export const agentTranscriptEntrySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(AgentTranscriptEntryKind.UserPrompt),
    text: sessionEventTextSchema,
  }),
  z.object({
    kind: z.literal(AgentTranscriptEntryKind.AssistantText),
    text: sessionEventTextSchema,
    // A message still streaming: the final row for the same ordinal clears it.
    isPartial: z.boolean(),
  }),
  z.object({
    kind: z.literal(AgentTranscriptEntryKind.ToolUse),
    toolUseId: z.string().min(1),
    toolName: z.string().min(1),
    toolKind: z.enum(WorkbenchToolKind),
    detail: toolUseDetailSchema,
  }),
  z.object({
    kind: z.literal(AgentTranscriptEntryKind.ToolResult),
    toolUseId: z.string().min(1),
    isError: z.boolean(),
    output: truncatedTextSchema,
    durationMs: z.number().int().nonnegative(),
  }),
  z.object({
    kind: z.literal(AgentTranscriptEntryKind.TurnResult),
    outcome: z.enum(AgentTurnOutcome),
    errorKind: z.enum(AgentTurnErrorKind).nullable(),
    durationMs: z.number().int().nonnegative(),
    msToFirstToken: z.number().int().nonnegative().nullable(),
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    reportedCostNanoUsd: z.number().int().nonnegative().nullable(),
    toolUseCount: z.number().int().nonnegative(),
    providerSessionId: z.string().nullable(),
  }),
  z.object({
    kind: z.literal(AgentTranscriptEntryKind.SystemNote),
    note: z.enum(AgentSystemNoteKind),
    // Only a compaction carries one: the agent's own redacted summary of the work.
    detail: z.string().max(HARNESS_COMPACT_SUMMARY_MAX_CHARS).optional(),
  }),
]);
export type AgentTranscriptEntry = z.infer<typeof agentTranscriptEntrySchema>;

// The daemon batches these on /telemetry; the row's ordinal makes the write
// idempotent, so a replayed batch conflicts on (agentSessionId, ordinal).
/** One transcript row as the daemon posts it for durable persistence. */
export const agentTranscriptEntryInputSchema = z.object({
  agentSessionId: requiredEventReferenceSchema,
  ordinal: z.number().int().nonnegative(),
  role: z.enum(AgentMessageRole),
  occurredAt: z.iso.datetime(),
  entry: agentTranscriptEntrySchema,
});
export type AgentTranscriptEntryInput = z.infer<
  typeof agentTranscriptEntryInputSchema
>;

const terminalCommandExecutedEventSchema = sessionEventEnvelopeSchema.extend({
  kind: z.literal(AssessmentSessionEventKind.TerminalCommandExecuted),
  worktreeId: requiredEventReferenceSchema,
  agentSessionId: z.null(),
  payload: z.object({
    command: sessionEventTextSchema.max(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS),
    commandTruncated: z.boolean(),
    exitCode: z.number().int().nullable(),
    durationMs: telemetryDurationMsSchema,
  }),
});

const fileSavedEventSchema = sessionEventEnvelopeSchema.extend({
  kind: z.literal(AssessmentSessionEventKind.FileSaved),
  worktreeId: requiredEventReferenceSchema,
  agentSessionId: z.null(),
  payload: z.object({
    path: worktreeRelativePathSchema,
    linesAdded: telemetryCountSchema,
    linesRemoved: telemetryCountSchema,
  }),
});

const idleStartedEventSchema = sessionEventEnvelopeSchema.extend({
  kind: z.literal(AssessmentSessionEventKind.IdleStarted),
  worktreeId: optionalEventReferenceSchema,
  agentSessionId: z.null(),
  payload: z.object({ thresholdMs: telemetryDurationMsSchema }),
});

const idleEndedEventSchema = sessionEventEnvelopeSchema.extend({
  kind: z.literal(AssessmentSessionEventKind.IdleEnded),
  worktreeId: optionalEventReferenceSchema,
  agentSessionId: z.null(),
  payload: z.object({ idleMs: telemetryDurationMsSchema }),
});

const diffPanelDwellEventSchema = sessionEventEnvelopeSchema.extend({
  kind: z.literal(AssessmentSessionEventKind.DiffPanelDwell),
  worktreeId: requiredEventReferenceSchema,
  agentSessionId: z.null(),
  payload: z.object({
    ms: telemetryDurationMsSchema,
    startedAfter: z.enum(DiffRefreshReason).nullable(),
  }),
});

const diffFileViewedEventSchema = sessionEventEnvelopeSchema.extend({
  kind: z.literal(AssessmentSessionEventKind.DiffFileViewed),
  worktreeId: requiredEventReferenceSchema,
  agentSessionId: z.null(),
  payload: z.object({
    path: worktreeRelativePathSchema,
    ms: telemetryDurationMsSchema,
  }),
});

// One branch per kind, each declaring whether the event needs a worktree or an
// agent session, so the envelope is checked by the same parse as the payload.
/** One behavioral fact as an emitter posts it; the edge adds source and receivedAt. */
export const sessionEventInputSchema = z.discriminatedUnion("kind", [
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.SandboxCreated),
    worktreeId: z.null(),
    agentSessionId: z.null(),
    payload: z.object({
      provider: z.enum(SandboxProviderKind),
      replacedSandboxId: z.string().min(1).nullable(),
    }),
  }),
  // Null when the provider paused the box on its own and the row never knew.
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.SandboxResumed),
    worktreeId: z.null(),
    agentSessionId: z.null(),
    payload: z.object({ pausedMs: z.number().int().nonnegative().nullable() }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.SandboxPaused),
    worktreeId: z.null(),
    agentSessionId: z.null(),
    payload: z.object({ idleMs: z.number().int().nonnegative() }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.SandboxTerminated),
    worktreeId: z.null(),
    agentSessionId: z.null(),
    payload: z.object({ reason: z.enum(SandboxTerminationReason) }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.SandboxBooted),
    worktreeId: z.null(),
    agentSessionId: z.null(),
    payload: z.object({
      daemonVersion: sessionEventTextSchema.min(1),
      bootMs: telemetryDurationMsSchema,
      stage: z.enum(WorkbenchBootstrapStage),
    }),
  }),
  terminalCommandExecutedEventSchema,
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.BranchPushed),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({
      branch: sessionEventTextSchema.min(1),
      headSha: gitShaSchema,
      previousRemoteSha: gitShaSchema.nullable(),
      pushedShas: z.array(gitShaSchema).max(WORKBENCH_BRANCH_PUSH_MAX_SHAS),
      shasTruncated: z.boolean(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentCredentialConnected),
    worktreeId: z.null(),
    agentSessionId: z.null(),
    payload: z.object({ provider: z.enum(AgentProviderKind) }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentSessionStarted),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    // Everything past `resumed` is harness-only and absent on a sandbox session.
    payload: z.object({
      provider: z.enum(AgentProviderKind),
      resumed: z.boolean(),
      source: harnessEventLabelSchema.optional(),
      model: harnessEventLabelSchema.optional(),
      isSubagent: z.boolean().optional(),
      agentType: harnessEventLabelSchema.optional(),
      secondsSinceLastResponse: telemetryCountSchema.optional(),
      contextTokens: telemetryCountSchema.optional(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentSessionClosed),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({ turnCount: telemetryCountSchema }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.PromptSubmitted),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      text: sessionEventTextSchema.max(WORKBENCH_PROMPT_TEXT_MAX_CHARS),
      textTruncated: z.boolean(),
      charCount: telemetryCountSchema,
      wordCount: telemetryCountSchema,
      composeMs: telemetryDurationMsSchema,
      pastedCharCount: telemetryCountSchema,
      permissionMode: harnessEventLabelSchema.optional(),
      effort: harnessEventLabelSchema.optional(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentTurnCompleted),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      durationMs: telemetryDurationMsSchema,
      msToFirstToken: telemetryDurationMsSchema.nullable(),
      inputTokens: telemetryCountSchema,
      outputTokens: telemetryCountSchema,
      reportedCostNanoUsd: telemetryCountSchema.nullable(),
      toolUseCount: telemetryCountSchema,
      backgroundTaskCount: telemetryCountSchema.optional(),
      sessionCronCount: telemetryCountSchema.optional(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentTurnInterrupted),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({ durationMs: telemetryDurationMsSchema }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentTurnFailed),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      errorKind: z.enum(AgentTurnErrorKind),
      durationMs: telemetryDurationMsSchema,
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentToolUsed),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      toolName: sessionEventTextSchema.min(1),
      toolKind: z.enum(WorkbenchToolKind),
      path: worktreeRelativePathSchema.nullable(),
      durationMs: telemetryDurationMsSchema,
      isError: z.boolean(),
      // Harness-only: the candidate cancelled the tool rather than it failing.
      isInterrupt: z.boolean().optional(),
    }),
  }),
  // A compaction is recorded at both edges so its duration survives an unordered
  // delivery; only the completed edge carries the duration and summary size.
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.ContextCompacted),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      phase: z.enum(ContextCompactionPhase),
      trigger: harnessEventLabelSchema,
      durationMs: telemetryDurationMsSchema.nullable(),
      summaryChars: telemetryCountSchema.nullable(),
      // Only the started edge knows whether `/compact` was given instructions.
      hadCustomInstructions: z.boolean().nullable(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentCommandExpanded),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      expansionType: harnessEventLabelSchema,
      commandName: harnessEventLabelSchema,
      commandSource: harnessEventLabelSchema.nullable(),
      commandArgs: harnessEventDetailSchema,
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentPermissionRequested),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      toolName: harnessEventLabelSchema.min(1),
      toolKind: z.enum(WorkbenchToolKind),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentPermissionDenied),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      toolName: harnessEventLabelSchema.min(1),
      toolKind: z.enum(WorkbenchToolKind),
      reason: harnessEventDetailSchema.nullable(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentToolBatchCompleted),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({ size: telemetryCountSchema }),
  }),
  // The notification's message is never stored: it can quote the tool input.
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentNotification),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({ notificationType: harnessEventLabelSchema }),
  }),
  // Null path for a file outside the repository, so no home-directory path lands.
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentInstructionsLoaded),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      memoryType: harnessEventLabelSchema,
      loadReason: harnessEventLabelSchema,
      path: worktreeRelativePathSchema.nullable(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentConfigChanged),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      source: harnessEventLabelSchema,
      path: worktreeRelativePathSchema.nullable(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentModelSwitched),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      fromModel: harnessEventLabelSchema.nullable(),
      toModel: harnessEventLabelSchema,
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentCwdChanged),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    // The new directory relative to the one it left; null when it climbed out.
    payload: z.object({ path: worktreeRelativePathSchema.nullable() }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentTaskCreated),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      taskId: harnessEventLabelSchema.min(1),
      subject: harnessEventDetailSchema,
      teammateName: harnessEventLabelSchema.nullable(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.AgentTaskCompleted),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: requiredEventReferenceSchema,
    payload: z.object({
      taskId: harnessEventLabelSchema.min(1),
      subject: harnessEventDetailSchema,
      teammateName: harnessEventLabelSchema.nullable(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.WorktreeCreated),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({
      slug: sessionEventTextSchema.min(1),
      branchName: sessionEventTextSchema.min(1),
      createdFromSha: gitShaSchema,
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.WorktreeDeleted),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({
      slug: sessionEventTextSchema.min(1),
      branchName: sessionEventTextSchema.min(1),
    }),
  }),
  fileSavedEventSchema,
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.WorkbenchOpened),
    worktreeId: optionalEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({
      viewportWidth: telemetryCountSchema,
      viewportHeight: telemetryCountSchema,
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.WorkbenchHeartbeat),
    worktreeId: optionalEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({
      visible: z.boolean(),
      focused: z.boolean(),
      activeSurface: z.enum(TelemetrySurface).nullable(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.VisibilityChanged),
    worktreeId: optionalEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({ visible: z.boolean() }),
  }),
  idleStartedEventSchema,
  idleEndedEventSchema,
  // The terminal drawer has its own kind, so only the side panes are panels.
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.PanelToggled),
    worktreeId: optionalEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({
      panel: z.enum([WorkbenchPane.WorktreeRail, WorkbenchPane.DiffPanel]),
      open: z.boolean(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.TerminalToggled),
    worktreeId: optionalEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({ open: z.boolean() }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.TabSwitched),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: optionalEventReferenceSchema,
    payload: z.object({ tabKind: z.enum(WorkbenchTabKind) }),
  }),
  // The envelope names the worktree switched to; the one before is the prior event's.
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.WorktreeSwitched),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({}),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.FileOpened),
    worktreeId: requiredEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({ path: worktreeRelativePathSchema }),
  }),
  diffPanelDwellEventSchema,
  diffFileViewedEventSchema,
  // A server outside every worktree has no worktree to name, so `worktreeId` is
  // optional on all three; `processName` is guarded like every stored string.
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.PreviewPortOpened),
    worktreeId: optionalEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({
      port: previewPortSchema,
      bindScope: z.enum(PreviewBindScope),
      processName: sessionEventTextSchema.nullable(),
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.PreviewPortClosed),
    worktreeId: optionalEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({
      port: previewPortSchema,
      openMs: telemetryDurationMsSchema,
    }),
  }),
  sessionEventEnvelopeSchema.extend({
    kind: z.literal(AssessmentSessionEventKind.PreviewOpened),
    worktreeId: optionalEventReferenceSchema,
    agentSessionId: z.null(),
    payload: z.object({ port: previewPortSchema }),
  }),
]);
export type SessionEventInput = z.infer<typeof sessionEventInputSchema>;
export type SessionEventPayload = SessionEventInput["payload"];

// `events` is deliberately unknown: each one is parsed on its own, so a single
// bad event is dropped without costing the batch it came in.
/** A batch from the workbench page, sent by fetch or sendBeacon. */
export const browserTelemetryBatchSchema = z.object({
  assessmentId: z.string().min(1),
  sentAt: z.iso.datetime(),
  events: z.array(z.unknown()).max(WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS),
});
export type BrowserTelemetryBatch = z.infer<typeof browserTelemetryBatchSchema>;

/** A batch from the sandbox daemon, whose assessment the bearer token already names. */
export const daemonTelemetryBatchSchema = z.object({
  sentAt: z.iso.datetime(),
  events: z.array(z.unknown()).max(WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS),
  // Durable transcript rows ride the same batch as the behavioral events, so
  // one round trip both records what happened and persists what was said. A
  // daemon that produces no transcript rows omits the field; the server reads [].
  transcript: z
    .array(agentTranscriptEntryInputSchema)
    .max(WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS)
    .default([]),
});
export type DaemonTelemetryBatch = z.infer<typeof daemonTelemetryBatchSchema>;

// Every field is read from the candidate's own git by the snapshot script; the
// root is a basename only, since a full path would leak their home directory.
/** The real git worktree a harness session runs in, as the snapshot script reports it. */
export const harnessGitContextSchema = z.object({
  worktreeKey: z.string().regex(HARNESS_GIT_WORKTREE_KEY_PATTERN),
  worktreeRootName: z.string().min(1).max(HARNESS_GIT_NAME_MAX_CHARS),
  // Absent on a detached HEAD, and absent base fields mean no origin/HEAD.
  branchName: z.string().min(1).max(HARNESS_GIT_NAME_MAX_CHARS).optional(),
  headSha: gitShaSchema.optional(),
  baseBranchName: z.string().min(1).max(HARNESS_GIT_NAME_MAX_CHARS).optional(),
  mergeBaseSha: gitShaSchema.optional(),
});
export type HarnessGitContext = z.infer<typeof harnessGitContextSchema>;

/** One harness session a hook or snapshot names, upserted before its rows land. */
export const harnessSessionInputSchema = z.object({
  providerSessionId: z.string().min(1),
  provider: z.enum(AgentProviderKind),
  // The harness's working directory, taken from the first session seen; the
  // assessment's one worktree is created at this path.
  worktreePath: z.string().min(1).optional(),
  // Set for a sub-agent: the child session nests under the one named by
  // providerSessionId and inherits its worktree.
  agentId: z.string().min(1).optional(),
  agentType: z.string().min(1).max(HARNESS_EVENT_LABEL_MAX_CHARS).optional(),
  // Set by a working-tree snapshot, which binds the session to its real worktree.
  gitContext: harnessGitContextSchema.optional(),
});
export type HarnessSessionInput = z.infer<typeof harnessSessionInputSchema>;

// Events stay unparsed here so one bad event is rejected alone, not the batch.
/** A batch pushed from a candidate's own harness, its assessment named by the token. */
export const harnessTelemetryBatchSchema = z.object({
  sentAt: z.iso.datetime(),
  events: z.array(z.unknown()).max(WORKBENCH_TELEMETRY_MAX_BATCH_EVENTS),
});
export type HarnessTelemetryBatch = z.infer<typeof harnessTelemetryBatchSchema>;

/** One editor extension event of a kind capture keeps. */
export const harnessExtensionEventSchema = z.discriminatedUnion("kind", [
  terminalCommandExecutedEventSchema,
  fileSavedEventSchema,
  idleStartedEventSchema,
  idleEndedEventSchema,
  diffPanelDwellEventSchema,
  diffFileViewedEventSchema,
]);
export type HarnessExtensionEvent = z.infer<typeof harnessExtensionEventSchema>;

/** One recent agent file-write the extension matches a save against to suppress it. */
export const harnessAgentFileWriteSchema = z.object({
  path: worktreeRelativePathSchema,
  at: z.iso.datetime(),
});

// The editor extension has no agent session and does not know the server's
// worktree ids, so it reads the one worktree and the turn context to anchor on.
/** What GET /me returns: the assessment's worktree and the turn context the extension anchors on. */
export const harnessIdentitySchema = z.object({
  assessmentId: z.string().min(1),
  worktreeId: z.string().min(1),
  /** The last turn the harness reported completing, for tagging post-turn diff review. */
  lastTurnCompletedAt: z.iso.datetime().nullable(),
  recentAgentFileWrites: z
    .array(harnessAgentFileWriteSchema)
    .max(HARNESS_RECENT_AGENT_WRITES_LIMIT)
    .default([]),
});
export type HarnessIdentity = z.infer<typeof harnessIdentitySchema>;

/** The query GET /me accepts: the extension's workspace folder, stamped as the worktree path. */
export const harnessIdentityQuerySchema = z.object({
  cwd: z.string().min(1).max(WORKBENCH_FILE_PATH_MAX_CHARS).optional(),
});

// Every member is `.loose()` so a newer Claude Code that adds fields still parses:
// the mapper reads only what it knows and an unknown extra rides along untouched.
// `tool_input`/`tool_output` are raw provider blobs, normalized downstream.
const claudeHookBaseSchema = z.object({
  session_id: z.string().min(1),
  cwd: z.string().optional(),
  // Present only within a turn; the setup one-liner never sets it. Used to pair a
  // Stop back to its prompt and to key events for idempotent redelivery.
  prompt_id: z.string().optional(),
  // Set when the hook fired inside a sub-agent, which lands on its own child
  // session; an empty `agent_type` marks an internal agent (compaction, `/btw`).
  agent_id: z.string().optional(),
  agent_type: z.string().optional(),
  // Free strings: Claude Code adds modes and effort levels between releases.
  permission_mode: z.string().optional(),
  effort: z.looseObject({ level: z.string().optional() }).optional(),
});

const claudeToolCallSchema = z.looseObject({
  tool_name: z.string(),
  tool_use_id: z.string().optional(),
});

/** One Claude Code hook payload, discriminated by its `hook_event_name`. */
export const claudeHookEventSchema = z.discriminatedUnion("hook_event_name", [
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.SessionStart),
      // A free string, classified against ClaudeSessionStartSource in the mapper
      // so a source Claude Code adds later still ingests as a fresh session.
      source: z.string().optional(),
      // Stable across a resume of the same session, so it keys a deterministic id.
      transcript_path: z.string().optional(),
      // Only a compact start names the model; a resume or fork carries the gap.
      model: z.string().optional(),
      seconds_since_last_response: z.number().optional(),
      context_tokens: z.number().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.UserPromptSubmit),
      prompt: z.string(),
    })
    .loose(),
  // Registered only for the edit tools; the edit ledger reads its `tool_input`.
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.PreToolUse),
      tool_name: z.string(),
      tool_input: z.unknown(),
      tool_use_id: z.string().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.PostToolUse),
      tool_name: z.string(),
      tool_input: z.unknown(),
      tool_use_id: z.string().optional(),
      // `tool_output` is the live field; `tool_response` is the older/newer alias.
      // Either may be absent, so both are optional and the mapper falls back.
      tool_output: z.unknown().optional(),
      tool_response: z.unknown().optional(),
      duration_ms: z.number().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.PostToolUseFailure),
      tool_name: z.string(),
      tool_input: z.unknown(),
      tool_use_id: z.string().optional(),
      error: z.string().optional(),
      is_interrupt: z.boolean().optional(),
      duration_ms: z.number().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.Stop),
      last_assistant_message: z.string().optional(),
      background_tasks: z.array(z.unknown()).optional(),
      session_crons: z.array(z.unknown()).optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.StopFailure),
      // Claude Code sends `error`; `error_type` is the field doc 02 first assumed and
      // stays accepted. Classified against ClaudeStopFailureKind, preferring `error`.
      error: z.string().optional(),
      error_type: z.string().optional(),
      error_details: z.string().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.SessionEnd),
      reason: z.string().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.UserPromptExpansion),
      expansion_type: z.string(),
      command_name: z.string(),
      command_args: z.string().optional(),
      command_source: z.string().optional(),
    })
    .loose(),
  // Neither permission hook carries a tool_use_id, so each is keyed randomly.
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.PermissionRequest),
      tool_name: z.string(),
      tool_input: z.unknown(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.PermissionDenied),
      tool_name: z.string(),
      tool_input: z.unknown(),
      reason: z.string().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.PostToolBatch),
      tool_calls: z.array(claudeToolCallSchema),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.Notification),
      notification_type: z.string(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.SubagentStart),
      agent_id: z.string().min(1),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.SubagentStop),
      agent_id: z.string().min(1),
      last_assistant_message: z.string().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.PreCompact),
      trigger: z.string(),
      custom_instructions: z.string().nullish(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.PostCompact),
      trigger: z.string(),
      compact_summary: z.string().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.InstructionsLoaded),
      file_path: z.string(),
      memory_type: z.string(),
      load_reason: z.string(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.ConfigChange),
      source: z.string(),
      file_path: z.string().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.PostModelSwitch),
      from_model: z.string().optional(),
      to_model: z.string(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.CwdChanged),
      old_cwd: z.string().optional(),
      new_cwd: z.string(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.TaskCreated),
      task_id: z.string().min(1),
      task_subject: z.string(),
      teammate_name: z.string().optional(),
    })
    .loose(),
  claudeHookBaseSchema
    .extend({
      hook_event_name: z.literal(ClaudeHookEventName.TaskCompleted),
      task_id: z.string().min(1),
      task_subject: z.string(),
      teammate_name: z.string().optional(),
    })
    .loose(),
]);
export type ClaudeHookEvent = z.infer<typeof claudeHookEventSchema>;

// A repeated multipart key arrives as an array and a lone one as itself.
const snapshotBlobFilesSchema = z
  .union([z.instanceof(File), z.array(z.instanceof(File))])
  .optional()
  .transform((blobs) =>
    blobs === undefined ? [] : Array.isArray(blobs) ? blobs : [blobs],
  );

const snapshotOpenerFieldSchema = z
  .string()
  .optional()
  .transform((value) => (value === "-" || value === "" ? undefined : value));

// Multipart string fields, so flags arrive as "1"/"0". The hook payload rides
// as raw JSON text in `event`, parsed here so a bad one fails like any field.
/** One working-tree snapshot the committed script uploads at a hook edge. */
export const harnessSnapshotUploadSchema = harnessGitContextSchema.extend({
  event: z
    .string()
    .transform((text, context) => {
      try {
        return JSON.parse(text) as unknown;
      } catch {
        context.addIssue({ code: "custom", message: "event is not JSON" });
        return z.NEVER;
      }
    })
    .pipe(claudeHookEventSchema),
  // Raw `git diff-tree -r -z -M --raw` output; absent when the trees match.
  manifest: z.instanceof(File).optional(),
  // Each named by its git blob sha: the versions the missing call asked for.
  blob: snapshotBlobFilesSchema,
  boundary: z.enum([
    SnapshotBoundary.Prompt,
    SnapshotBoundary.Stop,
    SnapshotBoundary.ToolPre,
    SnapshotBoundary.ToolPost,
  ]),
  // The observation before this one, uploaded or not: the hook that opened the
  // window. The script sends `-` for a field its hook did not carry.
  openedByBoundary: z.enum(SnapshotBoundary).default(SnapshotBoundary.None),
  openedBySessionId: snapshotOpenerFieldSchema,
  openedByHookKey: snapshotOpenerFieldSchema,
  tree: gitShaSchema,
  prevTree: gitShaSchema.optional(),
  // The previous tree is no baseline for this one: HEAD was switched, merged,
  // rebased or reset between the two, or gc pruned it.
  headMoved: z.stringbool().default(false),
  // The script cut the manifest at its byte cap, so some changed files are missing.
  filesTruncated: z.stringbool().default(false),
});
export type HarnessSnapshotUpload = z.infer<typeof harnessSnapshotUploadSchema>;

// The range is raw bytes past the script's offset; the server consumes only up
// to its last complete line, and the script advances by what it was told.
/** One slice of a Claude Code transcript file the committed script uploads. */
export const harnessTranscriptUploadSchema = z.object({
  sessionId: z.string().min(1),
  sentAt: z.iso.datetime(),
  range: z.instanceof(File),
});
export type HarnessTranscriptUpload = z.infer<
  typeof harnessTranscriptUploadSchema
>;

/** The manifest the snapshot script sends first, to learn which file versions to upload. */
export const harnessSnapshotMissingSchema = z.object({
  manifest: z.instanceof(File),
});

// The edit tools' inputs and results, parsed out of a hook's raw `tool_input` and
// `tool_response` with safeParse, so a shape change degrades to the input-only diff.
/** An `Edit` tool call's input: one string replacement in one file. */
export const claudeEditToolInputSchema = z.looseObject({
  file_path: z.string(),
  old_string: z.string(),
  new_string: z.string(),
});

/** A `Write` tool call's input: a whole file's new content. */
export const claudeWriteToolInputSchema = z.looseObject({
  file_path: z.string(),
  content: z.string(),
});

/** A `NotebookEdit` tool call's input: one cell's new source. */
export const claudeNotebookEditToolInputSchema = z.looseObject({
  notebook_path: z.string(),
  new_source: z.string(),
});

/** One hunk of the unified diff Claude Code reports for a file it changed. */
export const claudeStructuredPatchHunkSchema = z.looseObject({
  oldStart: z.number(),
  oldLines: z.number(),
  newStart: z.number(),
  newLines: z.number(),
  lines: z.array(z.string()),
});

// Edit and Write share it: `originalFile` is null for a new or too-large file, and
// a Write `create` reports no hunks since there was nothing to diff against.
/** What an `Edit` or `Write` tool result says about the file before and after. */
export const claudeFileEditToolResponseSchema = z.looseObject({
  originalFile: z.string().nullable(),
  structuredPatch: z.array(claudeStructuredPatchHunkSchema),
  userModified: z.boolean().optional(),
  // Write only: whether it created the file, and the content it wrote.
  type: z.string().optional(),
  content: z.string().optional(),
});

/** What a `NotebookEdit` tool result says about the notebook file before and after. */
export const claudeNotebookEditToolResponseSchema = z.looseObject({
  original_file: z.string(),
  updated_file: z.string(),
});

// A foreground agent reports its totals; a background one returns `async_launched`
// with only its id and model, so every total is optional.
/** The parent's `Agent` tool response, read to fill the child session's model and totals. */
export const claudeAgentToolResponseSchema = z.looseObject({
  agentId: z.string().min(1),
  status: z.string().optional(),
  resolvedModel: z.string().optional(),
  totalDurationMs: z.number().int().nonnegative().optional(),
  usage: z
    .looseObject({
      input_tokens: z.number().int().nonnegative().optional(),
      output_tokens: z.number().int().nonnegative().optional(),
      cache_creation_input_tokens: z.number().int().nonnegative().optional(),
      cache_read_input_tokens: z.number().int().nonnegative().optional(),
    })
    .optional(),
});
export type ClaudeAgentToolResponse = z.infer<
  typeof claudeAgentToolResponseSchema
>;

// A Stop names every task still running, so the projector can tell which other
// writers were live across the window that follows it.
/** One background task a Claude Code `Stop` reports as still running. */
export const claudeBackgroundTaskSchema = z.looseObject({
  id: z.string().min(1),
  type: z.string().optional(),
  status: z.string().optional(),
  agent_type: z.string().optional(),
});

/** The `Bash` tool result fields that say whether it was cut short or left running. */
export const claudeBashToolResponseSchema = z.looseObject({
  interrupted: z.boolean().optional(),
  backgroundTaskId: z.string().optional(),
});

/** Any JSON value a capture payload stores as the provider sent it, redacted. */
export const captureJsonSchema = z.json();
export type CaptureJson = z.infer<typeof captureJsonSchema>;

/** Lowercase hex sha256, the key a capture body is stored under. */
export const sha256HexSchema = z.string().regex(/^[0-9a-f]{64}$/);

// Kept out of the payload so each large text is stored once per scope, however
// many events and L1 rows hold it.
/** The sha256 of each large text a capture event carries, by field. */
export const captureBodyRefsSchema = z.partialRecord(
  z.enum(CaptureBodyField),
  sha256HexSchema,
);
export type CaptureBodyRefs = z.infer<typeof captureBodyRefsSchema>;

// Each hook payload keeps Claude Code's own field names, trimmed to what the
// projector reads; the stream carries the session id, so no payload repeats it.
const captureHookPayloadBaseSchema = z.object({
  cwd: z.string().optional(),
  prompt_id: z.string().optional(),
  agent_id: z.string().optional(),
  agent_type: z.string().optional(),
  permission_mode: z.string().optional(),
  effort: z.object({ level: z.string().optional() }).optional(),
  // Set when the route refused the hook, as it does an unrecorded timed prompt.
  blocked: z.boolean(),
});

/** A parent's `Agent` tool result, trimmed to the child session's id, model and totals. */
export const captureAgentResultSchema = z.object({
  agentId: z.string(),
  status: z.string().optional(),
  resolvedModel: z.string().optional(),
  totalDurationMs: z.number().optional(),
  usage: z
    .object({
      input_tokens: z.number().optional(),
      output_tokens: z.number().optional(),
      cache_creation_input_tokens: z.number().optional(),
      cache_read_input_tokens: z.number().optional(),
    })
    .optional(),
});
export type CaptureAgentResult = z.infer<typeof captureAgentResultSchema>;

/** One background task as a captured `Stop` keeps it. */
export const captureBackgroundTaskSchema = z.object({
  id: z.string(),
  type: z.string().optional(),
  status: z.string().optional(),
  agent_type: z.string().optional(),
});
export type CaptureBackgroundTask = z.infer<typeof captureBackgroundTaskSchema>;

// The edit tools keep only their path inline; the full input and result are the
// event's bodies. Every other tool's input is redacted with each string capped.
// Prompts, replies, summaries, plans and tool output are bodies, never inline.
/** The payload of one raw `agent_hooks` capture event, by Claude Code hook name. */
export const captureHookPayloadSchema = z.discriminatedUnion(
  "hook_event_name",
  [
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.SessionStart),
      source: z.string().optional(),
      model: z.string().optional(),
      seconds_since_last_response: z.number().optional(),
      context_tokens: z.number().optional(),
    }),
    // The counts are of the prompt as sent, before redaction and the length cap.
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.UserPromptSubmit),
      prompt_truncated: z.boolean(),
      prompt_char_count: z.number().int().nonnegative(),
      prompt_word_count: z.number().int().nonnegative(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.PreToolUse),
      tool_name: z.string(),
      tool_use_id: z.string().optional(),
      tool_input: captureJsonSchema,
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.PostToolUse),
      tool_name: z.string(),
      tool_use_id: z.string().optional(),
      tool_input: captureJsonSchema,
      duration_ms: z.number().optional(),
      // Absent for an edit tool, whose result is its edit_response body.
      tool_output_omitted_chars: z.number().int().nonnegative().optional(),
      interrupted: z.boolean().optional(),
      background_task_id: z.string().optional(),
      agent_result: captureAgentResultSchema.optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.PostToolUseFailure),
      tool_name: z.string(),
      tool_use_id: z.string().optional(),
      tool_input: captureJsonSchema,
      duration_ms: z.number().optional(),
      error_omitted_chars: z.number().int().nonnegative(),
      is_interrupt: z.boolean().optional(),
      interrupted: z.boolean().optional(),
      background_task_id: z.string().optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.Stop),
      background_tasks: z.array(captureBackgroundTaskSchema).optional(),
      session_cron_count: z.number().int().nonnegative().optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.StopFailure),
      error: z.string().optional(),
      error_type: z.string().optional(),
      error_details: z.string().optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.SessionEnd),
      reason: z.string().optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.UserPromptExpansion),
      expansion_type: z.string(),
      command_name: z.string(),
      command_args: z.string().optional(),
      command_source: z.string().optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.PermissionRequest),
      tool_name: z.string(),
      tool_input: captureJsonSchema,
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.PermissionDenied),
      tool_name: z.string(),
      tool_input: captureJsonSchema,
      reason: z.string().optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.PostToolBatch),
      tool_calls: z.array(
        z.object({
          tool_name: z.string(),
          tool_use_id: z.string().optional(),
        }),
      ),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.Notification),
      notification_type: z.string(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.SubagentStart),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.SubagentStop),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.PreCompact),
      trigger: z.string(),
      custom_instructions: z.string().optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.PostCompact),
      trigger: z.string(),
      compact_summary_char_count: z.number().int().nonnegative().optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.InstructionsLoaded),
      file_path: z.string(),
      memory_type: z.string(),
      load_reason: z.string(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.ConfigChange),
      source: z.string(),
      file_path: z.string().optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.PostModelSwitch),
      from_model: z.string().optional(),
      to_model: z.string(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.CwdChanged),
      old_cwd: z.string().optional(),
      new_cwd: z.string(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.TaskCreated),
      task_id: z.string(),
      task_subject: z.string(),
      teammate_name: z.string().optional(),
    }),
    captureHookPayloadBaseSchema.extend({
      hook_event_name: z.literal(ClaudeHookEventName.TaskCompleted),
      task_id: z.string(),
      task_subject: z.string(),
      teammate_name: z.string().optional(),
    }),
  ],
);
export type CaptureHookPayload = z.infer<typeof captureHookPayloadSchema>;

// The tool fields pair a window with its tool hook on the agent stream, whose
// time is the window's true one: the upload itself can trail by seconds.
/** The hook that fired a working-tree snapshot, as its window keeps it. */
export const captureSnapshotHookSchema = z.object({
  hook_event_name: z.enum(ClaudeHookEventName),
  session_id: z.string(),
  prompt_id: z.string().optional(),
  agent_id: z.string().optional(),
  tool_use_id: z.string().optional(),
  tool_name: z.string().optional(),
  cwd: z.string().optional(),
});
export type CaptureSnapshotHook = z.infer<typeof captureSnapshotHookSchema>;

// Paths are repository-relative and redacted; a credential file never appears.
/** One file a snapshot window changed, named by git's blob sha on each side. */
export const snapshotManifestFileSchema = z.object({
  path: z.string(),
  /** The name before a rename, or null when the file kept its name. */
  previousPath: z.string().nullable(),
  /** Null when the window created the file. */
  beforeSha: gitShaSchema.nullable(),
  /** Null when the window deleted the file. */
  afterSha: gitShaSchema.nullable(),
});
export type SnapshotManifestFile = z.infer<typeof snapshotManifestFileSchema>;

// The script records every observation, so the opener can be a command that
// changed nothing and was never uploaded itself.
/** The hook edge whose observation a snapshot window opened at. */
export const snapshotOpenerSchema = z.object({
  boundary: z.enum(SnapshotBoundary),
  sessionId: z.string().nullable(),
  /** The firing hook's tool use id, else its prompt id. */
  hookKey: z.string().nullable(),
});
export type SnapshotOpener = z.infer<typeof snapshotOpenerSchema>;

// The contents themselves are capture_file_version rows keyed by these shas.
/** The payload of one raw `snapshot_window` capture event. */
export const snapshotWindowPayloadSchema = harnessGitContextSchema.extend({
  boundary: z.enum(SnapshotBoundary),
  /** The observation that opened the window, or null on a checkout's first. */
  openedBy: snapshotOpenerSchema.nullable(),
  tree: gitShaSchema,
  prevTree: gitShaSchema.optional(),
  headMoved: z.boolean(),
  files: z.array(snapshotManifestFileSchema),
  // The manifest hit a cap, so the window changed files it does not list.
  filesTruncated: z.boolean(),
  provider: z.enum(AgentProviderKind),
  hook: captureSnapshotHookSchema,
});
export type SnapshotWindowPayload = z.infer<typeof snapshotWindowPayloadSchema>;

// Every transcript payload carries its own kind, so a reader narrows the payload
// alone; the line's uuid is the event's seq, so no payload repeats it.
const transcriptPayloadBaseSchema = z.object({
  parentUuid: z.string().nullable(),
  /** Set on a sub-agent's own lines, which ride the parent session's stream. */
  agentId: z.string().nullable(),
  isSidechain: z.boolean(),
  /** The Claude Code version that wrote the line. */
  version: z.string().nullable(),
});

const transcriptTokenUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadInputTokens: z.number().int().nonnegative(),
  cacheCreationInputTokens: z.number().int().nonnegative(),
});

// The text itself stays with the hooks, which already store the prompt.
/** A prompt the human typed, as its transcript line keeps it. */
const transcriptUserPromptPayloadSchema = transcriptPayloadBaseSchema.extend({
  kind: z.literal(CaptureEventKind.TranscriptUserPrompt),
  promptId: z.string().nullable(),
  chars: z.number().int().nonnegative(),
});

/** One tool result, as a size and outcome: the output itself is never kept. */
const transcriptToolResultSchema = z.object({
  toolUseId: z.string(),
  isError: z.boolean(),
  outputBytes: z.number().int().nonnegative(),
});

/** A transcript line of tool results. */
const transcriptToolResultsPayloadSchema = transcriptPayloadBaseSchema.extend({
  kind: z.literal(CaptureEventKind.TranscriptToolResults),
  promptId: z.string().nullable(),
  isToolInterrupted: z.boolean(),
  results: z.array(transcriptToolResultSchema),
});

// Text goes to the `assistant_message` body; thinking is a count and a length,
// and a tool use its id and name, since the hooks keep its redacted input.
/** One assistant transcript line. */
const transcriptAssistantPayloadSchema = transcriptPayloadBaseSchema.extend({
  kind: z.literal(CaptureEventKind.TranscriptAssistant),
  messageId: z.string().nullable(),
  requestId: z.string().nullable(),
  model: z.string().nullable(),
  usage: transcriptTokenUsageSchema.nullable(),
  toolUses: z.array(z.object({ toolUseId: z.string(), toolName: z.string() })),
  thinkingBlockCount: z.number().int().nonnegative(),
  thinkingChars: z.number().int().nonnegative(),
});

// A retry line says a request failed and will be retried; the final reply Claude
// Code writes once it gives up is the one marked final.
/** A failed model request, from a retry line or the final error reply. */
const transcriptApiErrorPayloadSchema = transcriptPayloadBaseSchema.extend({
  kind: z.literal(CaptureEventKind.TranscriptApiError),
  status: z.number().int().nullable(),
  connectionCode: z.string().nullable(),
  retryAttempt: z.number().int().nullable(),
  maxRetries: z.number().int().nullable(),
  errorType: z.string().nullable(),
  isFinal: z.boolean(),
});

/** A compaction boundary, with what the context held before it. */
const transcriptCompactionPayloadSchema = transcriptPayloadBaseSchema.extend({
  kind: z.literal(CaptureEventKind.TranscriptCompaction),
  trigger: z.enum(ClaudeCompactTrigger).nullable(),
  preTokens: z.number().int().nonnegative().nullable(),
});

/** A prompt the human typed while the agent was busy, as a mode and a length. */
const transcriptQueuedCommandPayloadSchema = transcriptPayloadBaseSchema.extend(
  {
    kind: z.literal(CaptureEventKind.TranscriptQueuedCommand),
    commandMode: z.enum(ClaudeQueuedCommandMode).nullable(),
    chars: z.number().int().nonnegative(),
  },
);

/** The payload of any raw `agent_transcript` capture event, by its kind. */
export const transcriptCapturePayloadSchema = z.discriminatedUnion("kind", [
  transcriptUserPromptPayloadSchema,
  transcriptToolResultsPayloadSchema,
  transcriptAssistantPayloadSchema,
  transcriptApiErrorPayloadSchema,
  transcriptCompactionPayloadSchema,
  transcriptQueuedCommandPayloadSchema,
]);
export type TranscriptCapturePayload = z.infer<
  typeof transcriptCapturePayloadSchema
>;
export type TranscriptAssistantPayload = z.infer<
  typeof transcriptAssistantPayloadSchema
>;

// The extension's worktree id is not kept: a scope has one checkout.
/** A file the candidate saved in their editor. */
const editorFileSavedPayloadSchema = z.object({
  kind: z.literal(CaptureEventKind.EditorFileSaved),
  path: worktreeRelativePathSchema,
  linesAdded: telemetryCountSchema,
  linesRemoved: telemetryCountSchema,
});

/** A command the candidate ran in their editor's terminal, redacted. */
const editorTerminalCommandPayloadSchema = z.object({
  kind: z.literal(CaptureEventKind.EditorTerminalCommand),
  command: sessionEventTextSchema.max(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS),
  commandTruncated: z.boolean(),
  exitCode: z.number().int().nullable(),
  durationMs: telemetryDurationMsSchema,
});

/** The editor went idle after this long without input. */
const editorIdleStartedPayloadSchema = z.object({
  kind: z.literal(CaptureEventKind.EditorIdleStarted),
  thresholdMs: telemetryDurationMsSchema,
});

/** The editor came back from an idle spell this long. */
const editorIdleEndedPayloadSchema = z.object({
  kind: z.literal(CaptureEventKind.EditorIdleEnded),
  idleMs: telemetryDurationMsSchema,
});

/** Time the candidate spent on one file's diff. */
const editorDiffFileViewedPayloadSchema = z.object({
  kind: z.literal(CaptureEventKind.EditorDiffFileViewed),
  path: worktreeRelativePathSchema,
  ms: telemetryDurationMsSchema,
});

/** Time the candidate spent on the whole diff panel. */
const editorDiffPanelDwellPayloadSchema = z.object({
  kind: z.literal(CaptureEventKind.EditorDiffPanelDwell),
  ms: telemetryDurationMsSchema,
  startedAfter: z.enum(DiffRefreshReason).nullable(),
});

/** The payload of any raw `editor_extension` capture event, by its kind. */
export const extensionCapturePayloadSchema = z.discriminatedUnion("kind", [
  editorFileSavedPayloadSchema,
  editorTerminalCommandPayloadSchema,
  editorIdleStartedPayloadSchema,
  editorIdleEndedPayloadSchema,
  editorDiffFileViewedPayloadSchema,
  editorDiffPanelDwellPayloadSchema,
]);
export type ExtensionCapturePayload = z.infer<
  typeof extensionCapturePayloadSchema
>;

// Kind-specific facts nothing filters on; anything a query filters on is a column.
/** The typed `detail` of one projected agent span, by span kind. */
export const agentSpanDetailSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(AgentSpanKind.ToolCall),
    /** The redacted tool input as L0 kept it; an edit tool's is its path only. */
    input: captureJsonSchema,
    durationMs: z.number().nullable(),
    /** A PreToolUse opened the span, so its start is the call's real start. */
    hasPreHook: z.boolean(),
    backgroundTaskId: z.string().nullable(),
    /** The end of a check's output or error; null on a call that runs no check. */
    outputTail: z.string().nullable(),
  }),
  z.object({
    kind: z.literal(AgentSpanKind.Permission),
    input: captureJsonSchema,
    deniedReason: z.string().nullable(),
  }),
  z.object({
    kind: z.literal(AgentSpanKind.Subagent),
    agentId: z.string(),
    agentType: z.string().nullable(),
  }),
  z.object({
    kind: z.literal(AgentSpanKind.Compaction),
    trigger: z.string(),
    summaryChars: z.number().int().nonnegative().nullable(),
    /** The context's size before compacting, from the transcript; null without one. */
    preTokens: z.number().int().nonnegative().nullable(),
  }),
  z.object({
    kind: z.literal(AgentSpanKind.Task),
    taskId: z.string(),
    subject: z.string(),
  }),
  z.object({
    kind: z.literal(AgentSpanKind.ConfigChange),
    source: z.string(),
    filePath: z.string().nullable(),
  }),
  z.object({
    kind: z.literal(AgentSpanKind.InstructionsLoaded),
    filePath: z.string(),
    memoryType: z.string(),
    loadReason: z.string(),
  }),
  z.object({
    kind: z.literal(AgentSpanKind.Notification),
    notificationType: z.string(),
  }),
  z.object({
    kind: z.literal(AgentSpanKind.ModelSwitch),
    fromModel: z.string().nullable(),
    toModel: z.string(),
  }),
  z.object({
    kind: z.literal(AgentSpanKind.AssistantMessage),
    /** The `capture_body` holding the reply, already stored on its transcript event. */
    textSha256: sha256HexSchema,
    messageId: z.string().nullable(),
  }),
  z.object({
    kind: z.literal(AgentSpanKind.ApiError),
    status: z.number().int().nullable(),
    connectionCode: z.string().nullable(),
    retryAttempt: z.number().int().nullable(),
    maxRetries: z.number().int().nullable(),
    isFinal: z.boolean(),
  }),
]);
export type AgentSpanDetail = z.infer<typeof agentSpanDetailSchema>;

/** How many sub-agents of each `agent_type` an assessment's sessions started. */
export const subagentTypeCountsSchema = z.record(
  z.string(),
  z.number().int().nonnegative(),
);
export type SubagentTypeCounts = z.infer<typeof subagentTypeCountsSchema>;

// Only the keys the capture merge reads are typed; permissions, env and every
// other key a template sets ride through the merge untouched.
/** A Claude Code settings file a template repository already carries. */
export const claudeSettingsFileSchema = z.looseObject({
  $comment: z.string().optional(),
  hooks: z.record(z.string(), z.array(z.unknown())).optional(),
  allowedHttpHookUrls: z.array(z.string()).optional(),
  disableAllHooks: z.boolean().optional(),
  allowManagedHooksOnly: z.boolean().optional(),
});
export type ClaudeSettingsFile = z.infer<typeof claudeSettingsFileSchema>;

/** The setup token carried in the install one-liner's URL, and the hook transport to render. */
export const claudeHookSetupQuerySchema = z.object({
  token: z.string().min(1),
  transport: z.enum(HarnessHookTransport).optional(),
});

/** The setup token a running install exchanges for a push token. */
export const harnessSetupExchangeSchema = z.object({
  token: z.string().min(1),
});

// The cursor is decoded here, so the service compares real instants and ids.
/** An events page cursor, read from its URL as an occurred-at instant and an event id. */
export const captureEventCursorSchema = z
  .string()
  .regex(CAPTURE_EVENT_CURSOR_PATTERN)
  .transform((value) => {
    const separatorIndex = value.indexOf("_");
    return {
      occurredAt: new Date(value.slice(0, separatorIndex)),
      id: value.slice(separatorIndex + 1),
    };
  });

// Every field falls back rather than failing, so a hand-edited URL shows the
// unfiltered newest page instead of an error.
/** The business capture event log's filter and cursor, read from its URL. */
export const captureEventLogSearchParamsSchema = z.object({
  stream: z.string().min(1).nullable().catch(null),
  kind: z.enum(CaptureEventKind).nullable().catch(null),
  before: captureEventCursorSchema.nullable().catch(null),
  after: captureEventCursorSchema.nullable().catch(null),
});

// The shell hook base64-encodes the command because bash cannot JSON-escape
// arbitrary bytes, and its epoch-millisecond times are the shell's own clock.
/** What the sandbox's shell and git hooks post to the daemon's local socket. */
export const daemonIpcEventSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(DaemonIpcEventKind.TerminalCommand),
    ptyId: z.string().min(1),
    commandBase64: z.base64().max(WORKBENCH_IPC_COMMAND_BASE64_MAX_CHARS),
    exitCode: z.number().int(),
    startedAt: z.number().int().nonnegative(),
    endedAt: z.number().int().nonnegative(),
  }),
  z.object({
    kind: z.literal(DaemonIpcEventKind.BranchPushed),
    ref: z.string().startsWith(WORKBENCH_REMOTE_BRANCH_REF_PREFIX),
    oldSha: gitShaSchema,
    newSha: gitShaSchema,
  }),
]);
export type DaemonIpcEvent = z.infer<typeof daemonIpcEventSchema>;

// /////////////////////////////////////////////
/* Capture annotations */
// /////////////////////////////////////////////

// The model cites an item by its number in the prompt and quotes the prompt it
// read, so a label is checkable against a known range and a known text.
/** Intent labels for one batch of numbered prompts. */
export const promptIntentBatchSchema = z.object({
  labels: z.array(
    z.object({
      /** 1-based position of the prompt in the batch. */
      item: z.number().int(),
      intent: z.enum(PromptIntent),
      scope: z.enum(PromptScope),
      /** A span copied from the prompt that shows the intent. */
      quote: z.string(),
    }),
  ),
});
export type PromptIntentBatch = z.infer<typeof promptIntentBatchSchema>;

/** A stored `prompt_intent` row's value, read back from jsonb. */
export const promptIntentLabelSchema = z.object({
  intent: z.enum(PromptIntent),
  scope: z.enum(PromptScope),
}) satisfies z.ZodType<PromptIntentLabel>;

/** A stored `recording_observation` row's value, read back from jsonb. */
export const recordingObservationValueSchema = z.discriminatedUnion("item", [
  z.object({
    item: z.literal(RecordingObservationItem.Window),
    outcome: z.enum(RecordingObservationWindowOutcome),
    visibility: z.enum(ObservationVisibility).nullable(),
    segmentCount: z.number().int(),
  }),
  z.object({
    item: z.literal(RecordingObservationItem.Step),
    app: z.enum(ObservedApp),
    activity: z.enum(ObservedActivity),
    description: z.string(),
  }),
  z.object({
    item: z.literal(RecordingObservationItem.UnhookedAgent),
    tool: z.string(),
    description: z.string(),
  }),
  z.object({ item: z.literal(RecordingObservationItem.SaidAloud) }),
]) satisfies z.ZodType<RecordingObservationValue>;

// Model annotation ids are random UUIDs, so an `O:` key with any other body is
// a retired observation key and belongs to the older resolver.
/** The id inside an `O:` capture key. */
export const captureObservationIdSchema = z.uuid();

// /////////////////////////////////////////////
/* Evaluation harness */
// /////////////////////////////////////////////
// scripts/eval/golden-queries.json is a hand-authored artifact, so it is parsed
// rather than trusted: a typo here is a silently unmeasurable query, and the
// harness would report it as an honest zero rather than as a broken file.

/** One human judgement of one candidate against one golden query. */
export const goldenQueryLabelSchema = z.object({
  candidateProfileId: z.string().min(1),
  grade: z.enum(RelevanceGrade),
  /** Why this grade, so a re-labeller can disagree with a reason rather than a guess. */
  rationale: z.string(),
});
export type GoldenQueryLabel = z.infer<typeof goldenQueryLabelSchema>;

// Mirrors SearchIntent's filter fields rather than reusing the schema: this is
// what the query was authored to mean, and softSignals and semanticQuery are
// the model's business rather than the author's.
/** The filters a golden query asserts query understanding should extract. */
export const goldenQueryIntentSchema = z.object({
  // Refined rather than normalized on read. A hand-authored "Golang" that we
  // quietly repaired would hide the fact that the file disagrees with the
  // corpus; profile_chunk.languages stores normalizeSkillName output, so the
  // authored value has to already be in that space.
  /** Already normalized, so an unnormalized spelling fails the load rather than matching nothing. */
  languages: z.array(
    z
      .string()
      .min(1)
      .refine((language) => normalizeSkillName(language) === language, {
        error: (issue) =>
          `Language "${String(issue.input)}" must be written as "${normalizeSkillName(String(issue.input))}"`,
      }),
  ),
  locations: z.array(z.string()),
  minYearsExperience: z.number().nullable(),
  claimsToVerify: z.array(z.string()),
});
export type GoldenQueryIntent = z.infer<typeof goldenQueryIntentSchema>;

/** One recruiter query, with what it should find and why it is in the set. */
export const goldenQuerySchema = z.object({
  id: z.string().min(1),
  shape: z.enum(GoldenQueryShape),
  query: z.string().min(1).max(SEARCH_QUERY_MAX_CHARACTERS),
  expectedIntent: goldenQueryIntentSchema,
  /** What this query is here to catch, in the author's words. */
  notes: z.string(),
  // Nullable and not optional, so the difference is stated rather than implied.
  // `null` is unlabeled and every label-dependent metric reports Unlabeled; `[]`
  // is labeled and nothing is relevant, which is fully measurable and the
  // correct answer for an empty-by-design query.
  /** Human judgements, or null where none have been made. */
  labels: z.array(goldenQueryLabelSchema).nullable(),
});
export type GoldenQuery = z.infer<typeof goldenQuerySchema>;

/** The whole authored set, rejected as a unit so a bad row fails the run. */
export const goldenQuerySetSchema = z
  .array(goldenQuerySchema)
  .min(1)
  .refine(
    (queries) =>
      new Set(queries.map((query) => query.id)).size === queries.length,
    { message: "Golden query ids must be unique" },
  );
export type GoldenQuerySet = z.infer<typeof goldenQuerySetSchema>;

/** Cached stage-0 parses, keyed by query id so a re-run re-pays nothing. */
export const goldenIntentCacheSchema = z.record(z.string(), searchIntentSchema);
export type GoldenIntentCache = z.infer<typeof goldenIntentCacheSchema>;

// /////////////////////////////////////////////
/* Model bake-off fixtures */
// /////////////////////////////////////////////
// scripts/eval/adjudication-fixtures.json is hand-labelled ground truth, so it
// is parsed rather than trusted: a malformed bundle is a prompt with the word
// "undefined" rendered into it, scored identically against every arm.

// Structural rather than a Zod mirror. ClaimEvidenceBundle is a large
// hand-written type, the column it comes from is already typed as that shape,
// and mirroring it would be the duplicate definition the rules forbid.
/** A stored evidence bundle, checked for the defects hand-editing introduces. */
export const claimEvidenceBundleSchema = z.custom<ClaimEvidenceBundle>(
  (value) => readClaimEvidenceBundleDefect(value) === null,
  {
    error: (issue) =>
      readClaimEvidenceBundleDefect(issue.input) ?? "is not an evidence bundle",
  },
);

// The Iso suffixes say plainly that the file holds strings, while
// VerifiableClaim wants Dates — so the revive happens once here rather than at
// every call site. The input and output shapes differing is the point.
/** The claim half of a fixture, revived into what the prompt builder takes. */
export const adjudicationFixtureClaimSchema = z
  .object({
    id: z.string().min(1),
    claimType: z.enum(ClaimType),
    statement: z.string().min(1),
    subject: z.string().min(1),
    normalizedSubject: z.string().min(1),
    assertedFromIso: z.iso.datetime().nullable(),
    assertedUntilIso: z.iso.datetime().nullable(),
    isCurrent: z.boolean(),
  })
  .transform((claim) => ({
    id: claim.id,
    claimType: claim.claimType,
    statement: claim.statement,
    subject: claim.subject,
    normalizedSubject: claim.normalizedSubject,
    assertedFrom:
      claim.assertedFromIso === null ? null : new Date(claim.assertedFromIso),
    assertedUntil:
      claim.assertedUntilIso === null ? null : new Date(claim.assertedUntilIso),
    isCurrent: claim.isCurrent,
  })) satisfies z.ZodType<VerifiableClaim, unknown>;

/** One labelled fixture: a claim, its bundle, and what a correct arm returns. */
export const adjudicationFixtureSchema = z
  .object({
    /** Readable and stable, so a confusion matrix row can be traced to a case. */
    id: z.string().min(1),
    claim: adjudicationFixtureClaimSchema,
    evidence: claimEvidenceBundleSchema,
    // Nullable and not optional. `null` is the exported draft state — a row
    // nobody has judged — so the draft file and the graded file are one schema
    // rather than two, and the loader is what refuses to grade a draft.
    /** The verdict a correct arm returns, or null where nobody has judged it. */
    expectedVerdict: z.enum(ClaimVerdict).nullable(),
    // An array and never nullable: `[]` means only the primary verdict passes,
    // and expectedVerdict already carries the unjudged state.
    /** Verdicts graded as non-misses, because the call is genuinely a judgement. */
    acceptableVerdicts: z.array(z.enum(ClaimVerdict)),
    /** Every hand-edit made to the bundle, in the author's words. */
    groundTruthNote: z.string(),
    // Nullable because a hand-authored fixture never ran through production, and
    // omitting the key would make "never run" and "forgot to record it" the same
    // file. Stripped on load: grading must never see the incumbent's answer.
    /** What the incumbent returned, kept only as a labelling aid. */
    producedVerdict: z.enum(ClaimVerdict).nullable(),
  })
  // The prompt takes its heading from the claim and its body from the bundle, so
  // a mismatch renders a technology heading over ownership facts and nothing
  // downstream notices.
  .refine(
    (fixture) => fixture.evidence.facts.claimType === fixture.claim.claimType,
    { error: "the bundle's facts must discriminate on the claim's own type" },
  )
  .refine((fixture) => fixture.evidence.profileClaimId === fixture.claim.id, {
    error: "the bundle must belong to the claim it is filed under",
  })
  .refine(
    (fixture) =>
      fixture.expectedVerdict === null ||
      !fixture.acceptableVerdicts.includes(fixture.expectedVerdict),
    { error: "acceptableVerdicts must not repeat expectedVerdict" },
  )
  // Tolerating a contradiction on a claim that is not contradicted would exempt
  // the exact failure the false-contradicted rate exists to measure.
  .refine(
    (fixture) =>
      fixture.expectedVerdict === ClaimVerdict.Contradicted ||
      !fixture.acceptableVerdicts.includes(ClaimVerdict.Contradicted),
    { error: "contradicted is never an acceptable alternative verdict" },
  );
export type AdjudicationFixtureRecord = z.infer<
  typeof adjudicationFixtureSchema
>;

/** The whole authored set, rejected as a unit so a bad row fails the run. */
export const adjudicationFixtureSetSchema = z
  .array(adjudicationFixtureSchema)
  .min(1)
  .refine(
    (fixtures) =>
      new Set(fixtures.map((fixture) => fixture.id)).size === fixtures.length,
    { error: "Adjudication fixture ids must be unique" },
  );
export type AdjudicationFixtureSet = z.infer<
  typeof adjudicationFixtureSetSchema
>;

// Only the two fields a bake-off reads. OpenRouter's catalogue carries dozens
// more per model and validating them would fail a run over a field nothing uses.
/** One model in OpenRouter's catalogue, as the dry run reads it. */
export const openRouterModelSchema = z.object({
  id: z.string(),
  pricing: z.object({
    /** Per-token USD, quoted as a decimal string. */
    prompt: z.string(),
    completion: z.string(),
  }),
});
export type OpenRouterModel = z.infer<typeof openRouterModelSchema>;

/** The catalogue response, which liveness and pricing both come out of. */
export const openRouterModelsResponseSchema = z.object({
  data: z.array(openRouterModelSchema),
});
export type OpenRouterModelsResponse = z.infer<
  typeof openRouterModelsResponseSchema
>;

// `supports_implicit_caching` is the endpoint's own declaration, which the cache
// probe exists to check against what usage actually reports.
/** One serving endpoint for a model, as the cache probe reads it. */
export const openRouterEndpointSchema = z.object({
  provider_name: z.string(),
  /** The routing slug, which is what `provider.only` takes. */
  tag: z.string(),
  quantization: z.string().nullable(),
  supported_parameters: z.array(z.string()),
  supports_implicit_caching: z.boolean(),
});
export type OpenRouterEndpoint = z.infer<typeof openRouterEndpointSchema>;

/** Every endpoint that can serve one model. */
export const openRouterEndpointsResponseSchema = z.object({
  data: z.object({
    endpoints: z.array(openRouterEndpointSchema),
  }),
});
export type OpenRouterEndpointsResponse = z.infer<
  typeof openRouterEndpointsResponseSchema
>;

// The OpenAI SDK has no method for OpenRouter's image route, so its response is
// validated here rather than trusted.
/** OpenRouter's image generation response, down to the base64 images it drew. */
export const openRouterImageGenerationSchema = z.object({
  data: z.array(z.object({ b64_json: z.string() })).min(1),
});
export type OpenRouterImageGeneration = z.infer<
  typeof openRouterImageGenerationSchema
>;

// /////////////////////////////////////////////
/* Inngest event payloads */
// /////////////////////////////////////////////
// One schema per event name in src/lib/constants/inngest-events.ts. These type
// both ends of the wire — inngest.send() and the function handler.

/** Payload for a GitHub ingestion run over one candidate's account. */
export const githubAccountIngestEventSchema = z.object({
  candidateProfileId: z.string(),
});
export type GithubAccountIngestEvent = z.infer<
  typeof githubAccountIngestEventSchema
>;

/** Payload for parsing one uploaded resume document. */
export const resumeParseEventSchema = z.object({
  candidateProfileId: z.string(),
  resumeId: z.string(),
});
export type ResumeParseEvent = z.infer<typeof resumeParseEventSchema>;

/** Payload for normalizing one company document into versioned markdown. */
export const companyDocumentIngestEventSchema = z.object({
  organizationId: z.string(),
  sourceId: z.string(),
  documentId: z.string(),
});
export type CompanyDocumentIngestEvent = z.infer<
  typeof companyDocumentIngestEventSchema
>;

/** Payload for splitting, situating and embedding one company document version. */
export const companyDocumentIndexEventSchema = z.object({
  organizationId: z.string(),
  documentId: z.string(),
  version: z.number().int(),
});
export type CompanyDocumentIndexEvent = z.infer<
  typeof companyDocumentIndexEventSchema
>;

/** Payload for one bounded page of a company source sync. */
export const companySourceSyncEventSchema = z.object({
  sourceId: z.string(),
  // Read by the per-org concurrency key, which can only see event data.
  organizationId: z.string(),
  /** The cursor version this run continues from; null for a kick (create, schedule, Sync now). */
  expectedCursorVersion: z.number().int().nullable(),
});
export type CompanySourceSyncEvent = z.infer<
  typeof companySourceSyncEventSchema
>;

/** Payload for decomposing one parsed resume into claims. */
export const claimsExtractEventSchema = z.object({
  candidateProfileId: z.string(),
  resumeId: z.string(),
  /** Experience row ids to extract from, or null to cover every experience. */
  scopedExperienceIds: z.array(z.string()).nullable(),
  /** False when a revision preserved the skill set and its claims wholesale. */
  includeSkillClaims: z.boolean(),
});
export type ClaimsExtractEvent = z.infer<typeof claimsExtractEventSchema>;

/** Payload for re-adjudicating a candidate's claims against current evidence. */
export const claimsVerifyEventSchema = z.object({
  candidateProfileId: z.string(),
});
export type ClaimsVerifyEvent = z.infer<typeof claimsVerifyEventSchema>;

/** Payload for re-embedding a candidate's chunks after a source row changes. */
export const chunksEmbedEventSchema = z.object({
  candidateProfileId: z.string(),
});
export type ChunksEmbedEvent = z.infer<typeof chunksEmbedEventSchema>;

// Our row's primary key, not GitHub's delivery id: the latter is unique only
// per provider on a table every signed ingress writes to.
/** Payload for processing one logged GitHub webhook delivery. */
export const githubWebhookProcessEventSchema = z.object({
  webhookDeliveryId: z.string(),
  // Read by the function's concurrency expression, which can only see event
  // data — so it travels on the event rather than being resolved in a step.
  /** The bucket deliveries are serialized within, one per repository. */
  concurrencyKey: z.string(),
});
export type GithubWebhookProcessEvent = z.infer<
  typeof githubWebhookProcessEventSchema
>;

/** Payload for provisioning the repository behind one accepted assessment. */
export const assessmentProvisionEventSchema = z.object({
  assessmentId: z.string(),
});
export type AssessmentProvisionEvent = z.infer<
  typeof assessmentProvisionEventSchema
>;

/** Payload for reconciling one assessment's activity against GitHub. */
export const assessmentActivityReconcileEventSchema = z.object({
  assessmentId: z.string(),
});
export type AssessmentActivityReconcileEvent = z.infer<
  typeof assessmentActivityReconcileEventSchema
>;

/** Payload for freezing one submitted or cancelled assessment's repository. */
export const assessmentFreezeEventSchema = z.object({
  assessmentId: z.string(),
});
export type AssessmentFreezeEvent = z.infer<typeof assessmentFreezeEventSchema>;

/** Payload for taking push access back from one assessment's candidate. */
export const assessmentCollaboratorDowngradeEventSchema = z.object({
  assessmentId: z.string(),
});
export type AssessmentCollaboratorDowngradeEvent = z.infer<
  typeof assessmentCollaboratorDowngradeEventSchema
>;

/** Payload for a timed assessment whose clock started, with the deadline it runs to. */
export const assessmentStartedEventSchema = z.object({
  assessmentId: z.string(),
  dueAt: z.iso.datetime(),
});
export type AssessmentStartedEvent = z.infer<
  typeof assessmentStartedEventSchema
>;

/** Payload for a timed assessment's start window, with the instant it closes. */
export const assessmentStartWindowOpenedEventSchema = z.object({
  assessmentId: z.string(),
  startBy: z.iso.datetime(),
});
export type AssessmentStartWindowOpenedEvent = z.infer<
  typeof assessmentStartWindowOpenedEventSchema
>;

/** Payload for a submission's recorded follow-up, with when it opened and when it is due. */
export const assessmentFollowUpOpenedEventSchema = z.object({
  assessmentId: z.string(),
  openedAt: z.iso.datetime(),
  dueAt: z.iso.datetime(),
});
export type AssessmentFollowUpOpenedEvent = z.infer<
  typeof assessmentFollowUpOpenedEventSchema
>;

/** Payload for finalizing an assessment's recording once its upload window closes. */
export const assessmentRecordingFinalizeEventSchema = z.object({
  assessmentId: z.string(),
  finalizeAt: z.iso.datetime(),
});
export type AssessmentRecordingFinalizeEvent = z.infer<
  typeof assessmentRecordingFinalizeEventSchema
>;

/** Payload for a recording whose takes are closed and coverage stamped. */
export const assessmentRecordingFinalizedEventSchema = z.object({
  assessmentId: z.string(),
});
export type AssessmentRecordingFinalizedEvent = z.infer<
  typeof assessmentRecordingFinalizedEventSchema
>;

/** Payload for a follow-up that closed before its window ran out. */
export const assessmentFollowUpClosedEventSchema = z.object({
  assessmentId: z.string(),
});
export type AssessmentFollowUpClosedEvent = z.infer<
  typeof assessmentFollowUpClosedEventSchema
>;

/** Payload for recomputing one assessment's activity metrics rollup. */
export const activityMetricsRollupEventSchema = z.object({
  assessmentId: z.string(),
});
export type ActivityMetricsRollupEvent = z.infer<
  typeof activityMetricsRollupEventSchema
>;

/** Payload for projecting one capture scope's L0 events and external inputs into L1. */
export const captureScopeAppendedEventSchema = z.object({
  scopeId: z.string(),
});
export type CaptureScopeAppendedEvent = z.infer<
  typeof captureScopeAppendedEventSchema
>;

/** Payload for re-projecting every scope a projector version bump left stale. */
export const captureProjectionReplayRequestedEventSchema = z.object({});
export type CaptureProjectionReplayRequestedEvent = z.infer<
  typeof captureProjectionReplayRequestedEventSchema
>;

/** Payload for labelling one ready session record's items with one model kind. */
export const captureAnnotationRequestedEventSchema = z.object({
  sessionRecordId: z.string(),
  kind: z.enum([
    CaptureAnnotationKind.PromptIntent,
    CaptureAnnotationKind.RecordingObservation,
  ]),
});
export type CaptureAnnotationRequestedEvent = z.infer<
  typeof captureAnnotationRequestedEventSchema
>;

/** Payload for fanning one submission out into a run per pinned eval. */
export const assessmentEvalsRequestedEventSchema = z.object({
  assessmentId: z.string(),
  headSha: z.string(),
});
export type AssessmentEvalsRequestedEvent = z.infer<
  typeof assessmentEvalsRequestedEventSchema
>;

// organizationId keys the per-org concurrency cap; attempt lets onFailure
// ignore a failure from an attempt a re-run has already replaced.
/** Payload for judging one eval run. */
export const assessmentEvalRunRequestedEventSchema = z.object({
  runId: z.string(),
  eval: z.enum(AssessmentEval),
  organizationId: z.string(),
  attempt: z.number().int(),
});
export type AssessmentEvalRunRequestedEvent = z.infer<
  typeof assessmentEvalRunRequestedEventSchema
>;

// /////////////////////////////////////////////
/* Copilot — entities and focus */
// /////////////////////////////////////////////

// Bounded rather than `z.uuid()`: ids reach here from the model and from a URL, and
// the org-scoped lookup is what rejects a wrong one, not its format.
/** One workspace record id as the copilot's tools and focus refs accept it. */
export const copilotEntityIdSchema = z.string().min(1).max(64);

/** A pointer at one workspace record, as a deep link or a client frame carries it. */
export const copilotEntityRefSchema = z.object({
  kind: z.enum(CopilotEntityKind),
  id: copilotEntityIdSchema,
});
export type CopilotEntityRef = z.infer<typeof copilotEntityRefSchema>;

// The label always comes from the database, never from the client, so a crafted
// ref cannot smuggle text into the model's prompt.
/** A workspace record resolved and labeled by the server. */
export const copilotEntitySchema = copilotEntityRefSchema.extend({
  label: z.string(),
  sublabel: z.string().nullable(),
});
export type CopilotEntity = z.infer<typeof copilotEntitySchema>;

// /////////////////////////////////////////////
/* Copilot — tool inputs */
// /////////////////////////////////////////////
// Optional inputs are `.nullable()`, not `.optional()`: the strict JSON schema the
// model receives forces every key required, so the model passes `null` to omit one.

/** Resolve a name to workspace records the other tools can take an id of. */
export const searchWorkspaceInputSchema = z.object({
  query: z.string().min(1).max(COPILOT_ENTITY_SEARCH_QUERY_MAX_CHARS),
  kinds: z.array(z.enum(CopilotEntityKind)).min(1).nullable(),
  limit: z
    .number()
    .int()
    .min(1)
    .max(COPILOT_ENTITY_SEARCH_LIMIT_MAX)
    .nullable(),
});
export type SearchWorkspaceInput = z.infer<typeof searchWorkspaceInputSchema>;

/** Search the workspace's own company documents for passages to cite. */
export const searchCompanyContextInputSchema = z.object({
  query: z.string().trim().min(1).max(COMPANY_CONTEXT_SEARCH_QUERY_MAX_CHARS),
  documentTypes: z.array(z.enum(CompanyDocumentType)).min(1).nullable(),
  limit: z
    .number()
    .int()
    .min(1)
    .max(COMPANY_CONTEXT_SEARCH_MAX_LIMIT)
    .nullable(),
});
export type SearchCompanyContextInput = z.infer<
  typeof searchCompanyContextInputSchema
>;

// The client re-parses the stored result to link K: keys, so the model-facing
// shape is a schema rather than a type.
/** What search_company_context returns to the model, one cited passage per hit. */
export const companyContextToolResultSchema = z.object({
  hits: z.array(
    z.object({
      key: z.string(),
      document: z.object({
        id: z.string(),
        title: z.string(),
        uri: z.string().nullable(),
        type: z.enum(CompanyDocumentType),
      }),
      headingPath: z.array(z.string()),
      text: z.string(),
    }),
  ),
  isRerankApplied: z.boolean(),
});
export type CompanyContextToolResult = z.infer<
  typeof companyContextToolResultSchema
>;

/** The one assessment a tool reads, re-checked against the workspace on every call. */
export const copilotAssessmentInputSchema = z.object({
  assessmentId: copilotEntityIdSchema.describe(
    "The assessment's id, from search_workspace or the pinned context.",
  ),
});
export type CopilotAssessmentInput = z.infer<
  typeof copilotAssessmentInputSchema
>;

/** A cursor-paged listing request over one assessment's activity. */
export const copilotPageInputSchema = copilotAssessmentInputSchema.extend({
  cursor: z.string().nullable(),
  limit: z.number().int().min(1).max(COPILOT_LIST_LIMIT_MAX).nullable(),
});
export type CopilotPageInput = z.infer<typeof copilotPageInputSchema>;

/** A bounded window of one agent session's transcript rows. */
export const getTranscriptWindowInputSchema =
  copilotAssessmentInputSchema.extend({
    agentSessionId: z.string().min(1),
    fromOrdinal: z.number().int().nonnegative(),
    toOrdinal: z.number().int().nonnegative(),
  });
export type GetTranscriptWindowInput = z.infer<
  typeof getTranscriptWindowInputSchema
>;

/** A batch of evidence keys to resolve back to their underlying items. */
export const resolveEvidenceInputSchema = copilotAssessmentInputSchema.extend({
  keys: z.array(z.string().min(1)).min(1).max(CAPTURE_QUERY_MAX_KEYS),
});
export type ResolveEvidenceInput = z.infer<typeof resolveEvidenceInputSchema>;

/** A case-insensitive search over one assessment's activity. */
export const searchActivityInputSchema = copilotAssessmentInputSchema.extend({
  query: z.string().min(1).max(COPILOT_SEARCH_QUERY_MAX_CHARS),
  limit: z.number().int().min(1).max(COPILOT_SEARCH_LIMIT_MAX).nullable(),
});
export type SearchActivityInput = z.infer<typeof searchActivityInputSchema>;

// Times are plain strings, parsed by the tool, so the model's schema carries no
// datetime pattern.
/** Turns in one assessment's latest session record that match every set filter. */
export const listTurnsInputSchema = copilotAssessmentInputSchema.extend({
  agentSessionKey: z
    .string()
    .min(1)
    .nullable()
    .describe("An S: key; null for every session."),
  from: z.string().min(1).nullable().describe("ISO 8601 date-time."),
  to: z.string().min(1).nullable().describe("ISO 8601 date-time."),
  outcomes: z.array(z.enum(CaptureAgentTurnOutcome)).min(1).nullable(),
  intents: z.array(z.enum(PromptIntent)).min(1).nullable(),
  pathTouched: z
    .string()
    .min(1)
    .nullable()
    .describe("A file path, or a directory for everything under it."),
  planMode: z.boolean().nullable(),
  verification: z.enum(CaptureTurnVerification).nullable(),
  failedVerificationAfter: z
    .boolean()
    .nullable()
    .describe("A check failed after the turn ended, before the next prompt."),
  cursor: z.string().nullable(),
  limit: z.number().int().min(1).max(CAPTURE_QUERY_LIST_LIMIT_MAX).nullable(),
});
export type ListTurnsInput = z.infer<typeof listTurnsInputSchema>;

/** One stretch of one assessment's latest session record, by turns or by time. */
export const getWindowInputSchema = copilotAssessmentInputSchema
  .extend({
    fromTurnKey: z.string().min(1).nullable().describe("An E: turn key."),
    toTurnKey: z
      .string()
      .min(1)
      .nullable()
      .describe("An E: turn key; null reads the from turn alone."),
    from: z.string().min(1).nullable().describe("ISO 8601 date-time."),
    to: z.string().min(1).nullable().describe("ISO 8601 date-time."),
    includePatches: z.boolean(),
    cursor: z.string().nullable(),
  })
  .refine(
    ({ fromTurnKey, toTurnKey, from, to }) =>
      fromTurnKey === null
        ? toTurnKey === null && from !== null && to !== null
        : from === null && to === null,
    {
      message:
        "Pass fromTurnKey (and optionally toTurnKey), or both from and to, never both.",
    },
  );
export type GetWindowInput = z.infer<typeof getWindowInputSchema>;

/** File changes in one assessment's latest session record, optionally under one path. */
export const listChangesInputSchema = copilotAssessmentInputSchema.extend({
  path: z
    .string()
    .min(1)
    .nullable()
    .describe(
      "A file path, or a directory for everything under it; null for all.",
    ),
  cursor: z.string().nullable(),
  limit: z.number().int().min(1).max(CAPTURE_QUERY_LIST_LIMIT_MAX).nullable(),
});
export type ListChangesInput = z.infer<typeof listChangesInputSchema>;

/** Every role in the workspace, optionally only those with one status. */
export const listRolesInputSchema = z.object({
  status: z.enum(RoleStatus).nullable(),
});
export type ListRolesToolInput = z.infer<typeof listRolesInputSchema>;

/** One role and its candidates, optionally only those with one decision. */
export const getRoleInputSchema = z.object({
  roleId: copilotEntityIdSchema.describe(
    "The role's id, from search_workspace, list_roles or the pinned context.",
  ),
  status: z
    .enum(RoleCandidateStatus)
    .nullable()
    .describe("Only candidates with this decision; null for every candidate."),
});
export type GetRoleToolInput = z.infer<typeof getRoleInputSchema>;

/** The one role candidate a tool reads or proposes a change to. */
export const copilotRoleCandidateInputSchema = z.object({
  roleCandidateId: copilotEntityIdSchema.describe(
    "The role candidate's id (a candidate in one role), from search_workspace, get_role or the pinned context.",
  ),
});
export type CopilotRoleCandidateInput = z.infer<
  typeof copilotRoleCandidateInputSchema
>;

/** One role's assessments, or every role's, optionally only those with one status. */
export const listRoleAssessmentsInputSchema = z.object({
  roleId: copilotEntityIdSchema
    .nullable()
    .describe("Only this role's assessments; null for every role's."),
  status: z
    .enum(RoleAssessmentStatus)
    .nullable()
    .describe(
      "Only assessments with this status; null for drafts and active ones.",
    ),
});
export type ListRoleAssessmentsToolInput = z.infer<
  typeof listRoleAssessmentsInputSchema
>;

/** The one role assessment a tool reads or proposes a change to. */
export const copilotRoleAssessmentInputSchema = z.object({
  roleAssessmentId: copilotEntityIdSchema.describe(
    "The role assessment's id, from search_workspace, get_role, list_role_assessments or the pinned context.",
  ),
});
export type CopilotRoleAssessmentInput = z.infer<
  typeof copilotRoleAssessmentInputSchema
>;

/** The workspace's tracked candidates, filtered and paged. */
export const listCandidatesInputSchema = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .max(COPILOT_CANDIDATE_QUERY_MAX_CHARS)
    .nullable()
    .describe("Only candidates whose name or headline contains this text."),
  roleId: copilotEntityIdSchema
    .nullable()
    .describe("Only candidates with a role candidate in this role."),
  roleCandidateStatus: z
    .enum(RoleCandidateStatus)
    .nullable()
    .describe(
      "Only candidates with at least one role candidate in this status.",
    ),
  cursor: z.string().nullable(),
  limit: z.number().int().min(1).max(COPILOT_LIST_LIMIT_MAX).nullable(),
});
export type ListCandidatesToolInput = z.infer<typeof listCandidatesInputSchema>;

/** The one tracked candidate a tool reads. */
export const copilotCandidateInputSchema = z.object({
  candidateProfileId: copilotEntityIdSchema.describe(
    "The candidate's id, from search_workspace, list_candidates or the pinned context.",
  ),
});
export type CopilotCandidateInput = z.infer<typeof copilotCandidateInputSchema>;

// Days, not an instant: the model reckons "this week" more reliably than it
// writes a timestamp, and the turn's clock turns it into one.
/** The workspace's assessments, newest activity first, filtered. */
export const listAssessmentsInputSchema = z.object({
  status: z.enum(AssessmentStatus).nullable(),
  roleAssessmentId: copilotEntityIdSchema
    .nullable()
    .describe("Only assessments sent from this role assessment."),
  updatedWithinDays: z
    .number()
    .int()
    .min(1)
    .max(365)
    .nullable()
    .describe("Only assessments with activity in the last this-many days."),
  limit: z.number().int().min(1).max(COPILOT_LIST_LIMIT_MAX).nullable(),
});
export type ListAssessmentsToolInput = z.infer<
  typeof listAssessmentsInputSchema
>;

/** Two to four assessments or candidates to lay side by side, in the order given. */
export const compareInputSchema = z
  .object({
    kind: z.enum(CopilotCompareKind),
    ids: z
      .array(copilotEntityIdSchema)
      .min(COPILOT_COMPARE_MIN_SUBJECTS)
      .max(COPILOT_COMPARE_MAX_SUBJECTS)
      .describe(
        "Assessment ids or candidate ids, matching kind, in the order to show them.",
      ),
    fields: z
      .array(z.enum(CopilotCompareField))
      .min(1)
      .nullable()
      .describe("The rows to show; null for every field of the kind."),
  })
  .superRefine((input, context) => {
    const allowed = COPILOT_COMPARE_FIELDS[input.kind];
    const foreign = (input.fields ?? []).filter(
      (field) => !allowed.includes(field),
    );
    if (foreign.length > 0) {
      context.addIssue({
        code: "custom",
        path: ["fields"],
        message: `Not a ${input.kind} field: ${foreign.join(", ")}. Use one of: ${allowed.join(", ")}.`,
      });
    }
    if (new Set(input.ids).size !== input.ids.length) {
      context.addIssue({
        code: "custom",
        path: ["ids"],
        message: "Each id may appear once.",
      });
    }
  });
export type CompareToolInput = z.infer<typeof compareInputSchema>;

/** Propose recording a role candidate's outcome, or reopening it. */
export const setRoleCandidateStatusInputSchema =
  copilotRoleCandidateInputSchema.extend({
    status: z.enum(RoleCandidateStatus),
  });
export type SetRoleCandidateStatusToolInput = z.infer<
  typeof setRoleCandidateStatusInputSchema
>;

/** Propose writing a note on a role candidate. */
export const addRoleCandidateNoteInputSchema =
  copilotRoleCandidateInputSchema.extend({
    body: z.string().trim().min(1).max(ROLE_CANDIDATE_NOTE_MAX_CHARACTERS),
  });
export type AddRoleCandidateNoteToolInput = z.infer<
  typeof addRoleCandidateNoteInputSchema
>;

/** Propose opening a new role. */
export const createRoleInputSchema = z.object({
  name: z.string().trim().min(1).max(ROLE_NAME_MAX_CHARACTERS),
  description: z
    .string()
    .trim()
    .max(ROLE_DESCRIPTION_MAX_CHARACTERS)
    .nullable(),
  category: z
    .enum(RoleCategory)
    .nullable()
    .describe("Leave null to have it guessed from the name."),
});
export type CreateRoleToolInput = z.infer<typeof createRoleInputSchema>;

/** Propose putting a workspace candidate into another role. */
export const shortlistCandidateInputSchema = z.object({
  roleId: copilotEntityIdSchema.describe("The role's id to shortlist into."),
  candidateProfileId: copilotEntityIdSchema.describe(
    "The candidate's id, from search_workspace or get_role.",
  ),
});
export type ShortlistCandidateToolInput = z.infer<
  typeof shortlistCandidateInputSchema
>;

// Days, not instants: the model does not know the recruiter's time zone, so the
// deadlines are resolved in it when the recruiter confirms.
/** Propose sending a role candidate one of its role's active assessments. */
export const issueAssessmentInputSchema =
  copilotRoleCandidateInputSchema.extend({
    roleAssessmentId: copilotEntityIdSchema.describe(
      "The role assessment's id, from get_role or list_role_assessments.",
    ),
    expiresInDays: z
      .number()
      .int()
      .min(ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS)
      .max(ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS)
      .nullable()
      .describe("Days until the invitation lapses; null for the default."),
    dueInDays: z
      .number()
      .int()
      .min(ASSESSMENT_INVITATION_MIN_EXPIRY_DAYS)
      .max(
        ASSESSMENT_INVITATION_MAX_EXPIRY_DAYS +
          ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS,
      )
      .nullable()
      .describe(
        "Days until the work is due, no sooner than the invitation lapses; null to set it from the assessment's deadline when the candidate accepts.",
      ),
  });
export type IssueAssessmentToolInput = z.infer<
  typeof issueAssessmentInputSchema
>;

// Null keeps a field as it is, so a proposal names only what it changes.
/** Propose renaming, re-describing, re-categorising, opening or closing a role. */
export const updateRoleInputSchema = z.object({
  roleId: copilotEntityIdSchema.describe(
    "The role's id, from search_workspace or list_roles.",
  ),
  name: z.string().trim().min(1).max(ROLE_NAME_MAX_CHARACTERS).nullable(),
  description: z
    .string()
    .trim()
    .max(ROLE_DESCRIPTION_MAX_CHARACTERS)
    .nullable()
    .describe("Null keeps it; an empty string clears it."),
  category: z.enum(RoleCategory).nullable(),
  status: z.enum(RoleStatus).nullable(),
});
export type UpdateRoleToolInput = z.infer<typeof updateRoleInputSchema>;

/** A role assessment title as a copilot tool takes it. */
const copilotRoleAssessmentTitleSchema = z
  .string()
  .trim()
  .min(1)
  .max(ASSESSMENT_BRIEF_TITLE_MAX_CHARACTERS);

/** A whole brief body as a copilot tool writes it. */
const copilotBriefBodySchema = z
  .string()
  .trim()
  .min(1)
  .max(ASSESSMENT_BRIEF_BODY_MAX_CHARACTERS);

/** A take-home's expected hours as a copilot tool takes them. */
const copilotExpectedHoursSchema = z
  .number()
  .int()
  .min(ASSESSMENT_BRIEF_MIN_EXPECTED_HOURS)
  .max(ASSESSMENT_BRIEF_MAX_EXPECTED_HOURS);

/** A timed assessment's working time as a copilot tool takes it. */
const copilotTimeLimitSchema = z
  .number()
  .int()
  .min(ASSESSMENT_TIMED_MIN_TIME_LIMIT_MINUTES)
  .max(ASSESSMENT_TIMED_MAX_TIME_LIMIT_MINUTES);

/** A take-home's days to submit as a copilot tool takes them. */
const copilotDeadlineDaysSchema = z
  .number()
  .int()
  .min(ASSESSMENT_BRIEF_MIN_DEADLINE_DAYS)
  .max(ASSESSMENT_BRIEF_MAX_DEADLINE_DAYS);

/** A role assessment's stack tags as a copilot tool takes them. */
const copilotStackTagsSchema = z
  .array(
    z.string().trim().min(1).max(ASSESSMENT_BRIEF_STACK_TAG_MAX_CHARACTERS),
  )
  .max(ASSESSMENT_BRIEF_MAX_STACK_TAGS);

/** A follow-up response window as a copilot tool takes it. */
const copilotFollowUpWindowHoursSchema = z
  .number()
  .int()
  .min(ASSESSMENT_FOLLOW_UP_MIN_WINDOW_HOURS)
  .max(ASSESSMENT_FOLLOW_UP_MAX_WINDOW_HOURS);

/** Propose a new assessment on a role: its brief, how the role gives it out, and whether it goes live. */
export const addRoleAssessmentInputSchema = z
  .object({
    roleId: copilotEntityIdSchema.describe(
      "The role's id, from search_workspace, list_roles or the pinned context.",
    ),
    title: copilotRoleAssessmentTitleSchema,
    body: copilotBriefBodySchema.describe(
      "The whole brief in Markdown, exactly as the candidate will read it.",
    ),
    stackTags: copilotStackTagsSchema.describe(
      "Languages and frameworks it uses, e.g. TypeScript, Postgres.",
    ),
    format: z
      .enum(AssessmentFormat)
      .describe(
        "take_home, or timed for a clock that runs from when they press Start. A timed one always screen records the candidate; a take-home never does.",
      ),
    expectedHours: copilotExpectedHoursSchema
      .nullable()
      .describe(
        "A take-home's expected hours; null for the default. Timed derives it from the time limit.",
      ),
    timeLimitMinutes: copilotTimeLimitSchema
      .nullable()
      .describe(
        "Timed working time in minutes; required when timed, ignored for a take-home.",
      ),
    deadlineDays: copilotDeadlineDaysSchema
      .nullable()
      .describe(
        "Days a candidate has to submit after accepting; null for the default.",
      ),
    followUpQuestions: roleAssessmentFollowUpQuestionsSchema
      .nullable()
      .describe(
        "Questions the candidate answers on camera after submitting, in order; null or empty for no recorded follow-up.",
      ),
    followUpWindowHours: copilotFollowUpWindowHoursSchema
      .nullable()
      .describe(
        "Hours after submitting to record the follow-up; null for the default.",
      ),
    successCriteria: roleAssessmentSuccessCriteriaSchema
      .nullable()
      .describe(
        'What a good submission must do, in order; the code reviewer judges each and the candidate sees the text. Write each as an outcome ("Adds rate limiting to the login route"), not a quality ("Code is clean"). Code assessments only; null or empty for none.',
      ),
    activate: z
      .boolean()
      .describe(
        "Make it active so it can be sent. Only when the recruiter asked to send it or make it live.",
      ),
  })
  .superRefine((input, context) => {
    if (
      input.format === AssessmentFormat.Timed &&
      input.timeLimitMinutes === null
    ) {
      context.addIssue({
        code: "custom",
        path: ["timeLimitMinutes"],
        message: "A timed assessment needs a time limit.",
      });
    }
  });
export type AddRoleAssessmentToolInput = z.infer<
  typeof addRoleAssessmentInputSchema
>;

/** One exact passage of a brief body and the text that replaces it. */
export const briefBodyEditSchema = z.object({
  find: z
    .string()
    .min(1)
    .describe(
      "Text copied exactly from get_role_assessment's body; it must appear there once.",
    ),
  replace: z
    .string()
    .describe("The text that replaces it; empty to delete it."),
});
export type BriefBodyEdit = z.infer<typeof briefBodyEditSchema>;

// Null keeps a field as it is, so a proposal names only what it changes. Edits
// beat a rewrite because get_role_assessment clips long bodies.
/** Propose editing a role assessment's content, how its role gives it out, or both. */
export const updateRoleAssessmentInputSchema = copilotRoleAssessmentInputSchema
  .extend({
    title: copilotRoleAssessmentTitleSchema.nullable(),
    body: copilotBriefBodySchema
      .nullable()
      .describe(
        "A whole new body; only when get_role_assessment showed all of it. Prefer bodyEdits.",
      ),
    bodyEdits: z
      .array(briefBodyEditSchema)
      .min(1)
      .max(COPILOT_BRIEF_MAX_BODY_EDITS)
      .nullable()
      .describe(
        "Find-and-replace edits applied in order; null to leave the body alone.",
      ),
    stackTags: copilotStackTagsSchema
      .nullable()
      .describe("The full new list of tags; null keeps them."),
    templateRepositoryFullName: z
      .string()
      .max(200)
      .nullable()
      .describe(
        "owner/name of a GitHub template repository candidates start from; an empty string for a blank repository; null keeps it.",
      ),
    format: z
      .enum(AssessmentFormat)
      .nullable()
      .describe(
        "A timed one always screen records the candidate; a take-home never does. Null keeps it.",
      ),
    expectedHours: copilotExpectedHoursSchema.nullable(),
    timeLimitMinutes: copilotTimeLimitSchema
      .nullable()
      .describe("Required when switching to timed without one already set."),
    deadlineDays: copilotDeadlineDaysSchema.nullable(),
    startWindowHours: z
      .number()
      .int()
      .min(ASSESSMENT_MIN_START_WINDOW_HOURS)
      .max(ASSESSMENT_MAX_START_WINDOW_HOURS)
      .nullable()
      .describe("Hours after accepting by which a timed one must be started."),
    environment: z
      .enum(AssessmentEnvironment)
      .nullable()
      .describe(
        "Where the candidate works: local, workbench (in the browser) or own_harness.",
      ),
    enabledEvals: z
      .preprocess(normalizeLegacyEvalList, z.array(z.enum(AssessmentEval)))
      .nullable()
      .describe(
        "The full new list of evals to run on submissions; null keeps them.",
      ),
    followUpEnabled: z
      .boolean()
      .nullable()
      .describe(
        "Turn the recorded follow-up on or off; turning it off keeps its questions. It needs at least one question to be on.",
      ),
    followUpWindowHours: copilotFollowUpWindowHoursSchema
      .nullable()
      .describe("Hours after submitting to record the follow-up."),
    followUpQuestions: roleAssessmentFollowUpQuestionsSchema
      .nullable()
      .describe(
        "The full new ordered list of follow-up questions; null keeps them. A change makes a new version once it has been sent.",
      ),
    successCriteria: roleAssessmentSuccessCriteriaSchema
      .nullable()
      .describe(
        'The full new list. Null keeps the current criteria. A change makes a new version once the assessment has been sent. Write each as an outcome ("Adds rate limiting to the login route"), not a quality ("Code is clean"). Code assessments only.',
      ),
  })
  .superRefine((input, context) => {
    if (input.body !== null && input.bodyEdits !== null) {
      context.addIssue({
        code: "custom",
        path: ["bodyEdits"],
        message: "Pass body or bodyEdits, not both.",
      });
    }
  });
export type UpdateRoleAssessmentToolInput = z.infer<
  typeof updateRoleAssessmentInputSchema
>;

/** Propose publishing a role assessment, taking it back to draft, archiving or restoring it. */
export const setRoleAssessmentStatusInputSchema =
  copilotRoleAssessmentInputSchema.extend({
    status: z
      .enum(RoleAssessmentStatus)
      .describe(
        "active publishes it so its role can send it, draft takes it back, archived retires it.",
      ),
  });
export type SetRoleAssessmentStatusToolInput = z.infer<
  typeof setRoleAssessmentStatusInputSchema
>;

// /////////////////////////////////////////////
/* Copilot — persistence */
// /////////////////////////////////////////////

// User rows hold prompts and the focus the server resolved for them, text rows hold one
// assistant model round each, and tool rows hold the call and its truncated result so a
// thread replays without re-running a tool.
/** The stored `payload` of one persisted copilot message. */
export const copilotMessagePayloadSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(CopilotMessagePayloadKind.User),
    text: z.string(),
    /** Absent on rows written before focus existed. */
    focus: z.array(copilotEntitySchema).optional(),
  }),
  z.object({
    kind: z.literal(CopilotMessagePayloadKind.Text),
    text: z.string(),
    reasoning: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotMessagePayloadKind.Tool),
    callId: z.string(),
    name: z.enum(CopilotToolName),
    /** The validated input, or the raw argument text when the model sent unparseable JSON. */
    args: z.unknown(),
    /** Null until the tool returns. */
    result: z.string().nullable(),
    truncated: z.boolean(),
    /** The result is an error the model was shown, not the tool's data. */
    isError: z.boolean(),
  }),
]);
export type CopilotMessagePayload = z.infer<typeof copilotMessagePayloadSchema>;

// /////////////////////////////////////////////
/* Copilot — proposed actions */
// /////////////////////////////////////////////

// What the executor runs on confirm, with every default already resolved at proposal
// time so the card and the change can never disagree.
/** The stored input of one proposed copilot action. */
export const copilotActionInputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(CopilotActionKind.SetRoleCandidateStatus),
    roleCandidateId: z.string(),
    status: z.enum(RoleCandidateStatus),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.AddRoleCandidateNote),
    roleCandidateId: z.string(),
    body: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.CreateRole),
    name: z.string(),
    description: z.string().nullable(),
    category: z.enum(RoleCategory),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.ShortlistCandidate),
    roleId: z.string(),
    candidateProfileId: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.IssueAssessment),
    roleCandidateId: z.string(),
    roleAssessmentId: z.string(),
    expiresInDays: z.number().int(),
    dueInDays: z.number().int().nullable(),
  }),
  // An absent field is left as it stands at confirm, not reset to the proposal's view.
  z.object({
    kind: z.literal(CopilotActionKind.UpdateRole),
    roleId: z.string(),
    name: z.string().optional(),
    description: z.string().nullable().optional(),
    category: z.enum(RoleCategory).optional(),
    status: z.enum(RoleStatus).optional(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.CancelAssessment),
    assessmentId: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.CompleteAssessment),
    assessmentId: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.AddRoleAssessment),
    roleId: z.string(),
    title: z.string(),
    body: z.string(),
    stackTags: z.array(z.string()),
    settings: roleAssessmentSettingsSchema,
    /** Absent on rows proposed before criteria existed. */
    successCriteria: roleAssessmentSuccessCriteriaSchema.default([]),
    activate: z.boolean(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.RemoveRoleAssessment),
    roleAssessmentId: z.string(),
  }),
  // An absent field is left as it stands at confirm, like a role edit; settings
  // are whole, so confirm writes exactly what the card showed.
  z.object({
    kind: z.literal(CopilotActionKind.UpdateRoleAssessment),
    roleAssessmentId: z.string(),
    title: z.string().optional(),
    body: z.string().optional(),
    stackTags: z.array(z.string()).optional(),
    /** Null starts candidates from a blank repository. */
    templateRepositoryFullName: z.string().nullable().optional(),
    settings: roleAssessmentSettingsSchema.optional(),
    successCriteria: roleAssessmentSuccessCriteriaSchema.optional(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.SetRoleAssessmentStatus),
    roleAssessmentId: z.string(),
    status: z.enum(RoleAssessmentStatus),
  }),
]);
export type CopilotActionInput = z.infer<typeof copilotActionInputSchema>;

/** One role field an edit changes, before and after. */
export const copilotActionRoleTextChangeSchema = z.object({
  from: z.string().nullable(),
  to: z.string().nullable(),
});
export type CopilotActionRoleTextChange = z.infer<
  typeof copilotActionRoleTextChangeSchema
>;

// Server-written labels and the state the preflight saw; the card renders only
// this, never model text, and status compares against it on confirm.
/** What an action card shows about the change it proposes. */
export const copilotActionPreviewSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(CopilotActionKind.SetRoleCandidateStatus),
    candidateName: z.string(),
    roleName: z.string(),
    fromStatus: z.enum(RoleCandidateStatus),
    toStatus: z.enum(RoleCandidateStatus),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.AddRoleCandidateNote),
    candidateName: z.string(),
    roleName: z.string(),
    body: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.CreateRole),
    name: z.string(),
    description: z.string().nullable(),
    category: z.enum(RoleCategory),
    /** The model left the category out, so it was guessed from the name. */
    categoryGuessed: z.boolean(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.ShortlistCandidate),
    candidateName: z.string(),
    roleName: z.string(),
    /** The candidate's other roles in this workspace, and the decision in each. */
    otherRoleCandidates: z.array(
      z.object({
        roleName: z.string(),
        /** Defaulted so previews stored before roles lost their stages still parse. */
        status: z.enum(RoleCandidateStatus).default(RoleCandidateStatus.Active),
      }),
    ),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.IssueAssessment),
    candidateName: z.string(),
    roleName: z.string(),
    assessmentTitle: z.string(),
    expectedHours: z.number(),
    expiresInDays: z.number().int(),
    dueInDays: z.number().int().nullable(),
    /** The role assessment's own window, which sets the due date at acceptance when none is given. */
    deadlineDays: z.number().int(),
    /** A timed one's clock, run from Start; null for a take-home. */
    timeLimitMinutes: z.number().int().nullable(),
  }),
  // Each field is null when the edit leaves it alone; the from side is checked on confirm.
  z.object({
    kind: z.literal(CopilotActionKind.UpdateRole),
    roleName: z.string(),
    name: copilotActionRoleTextChangeSchema.nullable(),
    description: copilotActionRoleTextChangeSchema.nullable(),
    category: z
      .object({ from: z.enum(RoleCategory), to: z.enum(RoleCategory) })
      .nullable(),
    status: z
      .object({ from: z.enum(RoleStatus), to: z.enum(RoleStatus) })
      .nullable(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.CancelAssessment),
    candidateName: z.string(),
    roleName: z.string(),
    assessmentTitle: z.string(),
    fromStatus: z.enum(AssessmentStatus),
    /** Work had started, so cancelling also freezes the repository. */
    freezesRepository: z.boolean(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.CompleteAssessment),
    candidateName: z.string(),
    roleName: z.string(),
    assessmentTitle: z.string(),
  }),
  // The assessment exactly as it will be stored, defaults resolved; the body is the
  // model's text, shown verbatim so the recruiter confirms what is saved.
  z.object({
    kind: z.literal(CopilotActionKind.AddRoleAssessment),
    roleName: z.string(),
    title: z.string(),
    body: z.string(),
    stackTags: z.array(z.string()),
    settings: roleAssessmentSettingsSchema,
    /** Absent on rows proposed before criteria existed. */
    successCriteria: roleAssessmentSuccessCriteriaSchema.default([]),
    activate: z.boolean(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.RemoveRoleAssessment),
    roleName: z.string(),
    assessmentTitle: z.string(),
    /** Attempts already sent from this role assessment, which keep it. */
    sentCount: z.number().int(),
  }),
  // Each field is null when the edit leaves it alone; the from side is checked on confirm.
  z.object({
    kind: z.literal(CopilotActionKind.UpdateRoleAssessment),
    roleName: z.string(),
    assessmentTitle: z.string(),
    version: z.number().int(),
    /** It has been sent and its content changes, so saving makes a new version. */
    bumpsVersion: z.boolean(),
    title: z.object({ from: z.string(), to: z.string() }).nullable(),
    body: z.object({ from: z.string(), to: z.string() }).nullable(),
    stackTags: z
      .object({ from: z.array(z.string()), to: z.array(z.string()) })
      .nullable(),
    templateRepository: z
      .object({ from: z.string().nullable(), to: z.string().nullable() })
      .nullable(),
    settings: z
      .object({
        from: roleAssessmentSettingsSchema,
        to: roleAssessmentSettingsSchema,
      })
      .nullable(),
    /** Absent on rows proposed before criteria existed. */
    successCriteria: z
      .object({
        from: roleAssessmentSuccessCriteriaSchema,
        to: roleAssessmentSuccessCriteriaSchema,
      })
      .nullable()
      .default(null),
  }),
  // The from side is checked on confirm, so a status changed meanwhile goes stale.
  z.object({
    kind: z.literal(CopilotActionKind.SetRoleAssessmentStatus),
    roleName: z.string(),
    assessmentTitle: z.string(),
    from: z.enum(RoleAssessmentStatus),
    to: z.enum(RoleAssessmentStatus),
  }),
]);
export type CopilotActionPreview = z.infer<typeof copilotActionPreviewSchema>;

// The ids a confirmed action created or changed, so the card can link to them;
// deadlines are ISO strings because jsonb and the socket both carry text.
/** What a confirmed copilot action did. */
export const copilotActionOutcomeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(CopilotActionKind.SetRoleCandidateStatus),
    roleCandidateId: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.AddRoleCandidateNote),
    roleCandidateId: z.string(),
    noteId: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.CreateRole),
    roleId: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.ShortlistCandidate),
    roleCandidateId: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.IssueAssessment),
    assessmentId: z.string(),
    invitationExpiresAt: z.iso.datetime(),
    dueAt: z.iso.datetime().nullable(),
    timeZone: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.UpdateRole),
    roleId: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.CancelAssessment),
    assessmentId: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.CompleteAssessment),
    assessmentId: z.string(),
    roleCandidateId: z.string(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.AddRoleAssessment),
    roleId: z.string(),
    roleAssessmentId: z.string(),
    status: z.enum(RoleAssessmentStatus),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.RemoveRoleAssessment),
    roleId: z.string(),
    roleAssessmentId: z.string(),
    /** It had attempts, so it was archived rather than deleted. */
    isArchived: z.boolean(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.UpdateRoleAssessment),
    roleId: z.string(),
    roleAssessmentId: z.string(),
    version: z.number().int(),
  }),
  z.object({
    kind: z.literal(CopilotActionKind.SetRoleAssessmentStatus),
    roleId: z.string(),
    roleAssessmentId: z.string(),
    status: z.enum(RoleAssessmentStatus),
  }),
]);
export type CopilotActionOutcome = z.infer<typeof copilotActionOutcomeSchema>;

// Carries the stored status, not the displayed one: expiry is derived against the
// viewer's clock at render, so a view never goes stale while it sits in state.
/** One copilot action as the card, the reducer and the socket carry it. */
export const copilotActionViewSchema = z.object({
  id: z.string(),
  callId: z.string(),
  status: z.enum(CopilotActionStatus),
  preview: copilotActionPreviewSchema,
  outcome: copilotActionOutcomeSchema.nullable(),
  errorMessage: z.string().nullable(),
  proposedAt: z.coerce.date(),
  expiresAt: z.coerce.date(),
  decidedAt: z.coerce.date().nullable(),
});
export type CopilotActionView = z.infer<typeof copilotActionViewSchema>;

// /////////////////////////////////////////////
/* Copilot — wire frames */
// /////////////////////////////////////////////

/** A frame the client sends up the copilot socket. */
export const copilotClientFrameSchema = z.discriminatedUnion("kind", [
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    kind: z.literal(CopilotClientFrameKind.UserMessage),
    text: z.string().min(1).max(COPILOT_MESSAGE_MAX_CHARS),
    focus: z
      .array(copilotEntityRefSchema)
      .max(COPILOT_FOCUS_MAX_REFS)
      .default([]),
  }),
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    kind: z.literal(CopilotClientFrameKind.Cancel),
  }),
  // The reconnect primitive: a reattaching tab replays server frames past the last
  // `seq` it rendered; `null` means it has rendered none yet.
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    kind: z.literal(CopilotClientFrameKind.Attach),
    lastSeq: z.number().int().nonnegative().nullable(),
  }),
  // The browser's zone rides along because an issued assessment's deadlines are
  // resolved in it at the moment of confirming.
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    kind: z.literal(CopilotClientFrameKind.ActionDecision),
    actionId: z.string().min(1).max(64),
    decision: z.enum(CopilotActionDecision),
    timeZone: timeZoneSchema,
  }),
]);
export type CopilotClientFrame = z.infer<typeof copilotClientFrameSchema>;

// Each frame carries a monotonic `seq` per thread (the replay clock) and the
// `ordinal` of the persisted row it pertains to, so the client folds by ordinal.
/** A frame the server sends down the copilot socket. */
export const copilotServerFrameSchema = z.discriminatedUnion("kind", [
  // The persisted user row with its server-resolved focus, so the sending tab swaps
  // its optimistic chips for the real ones and other tabs render the question at all.
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.UserAccepted),
    ordinal: z.number().int().nonnegative(),
    text: z.string(),
    focus: z.array(copilotEntitySchema),
  }),
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.Delta),
    ordinal: z.number().int().nonnegative(),
    text: z.string(),
  }),
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.ReasoningDelta),
    ordinal: z.number().int().nonnegative(),
    text: z.string(),
  }),
  // A follow-up model round opened a fresh assistant row after its tool rows, so
  // the next round's prose renders below the tools it follows, not above them.
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.SegmentStarted),
    ordinal: z.number().int().nonnegative(),
  }),
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.ToolCall),
    ordinal: z.number().int().nonnegative(),
    callId: z.string(),
    name: z.enum(CopilotToolName),
    args: z.unknown(),
  }),
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.ToolResult),
    ordinal: z.number().int().nonnegative(),
    callId: z.string(),
    name: z.enum(CopilotToolName),
    result: z.string(),
    truncated: z.boolean(),
    isError: z.boolean(),
  }),
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.Done),
    ordinal: z.number().int().nonnegative(),
    modelId: z.string().nullable(),
    promptTokens: z.number().int().nonnegative().nullable(),
    completionTokens: z.number().int().nonnegative().nullable(),
    /** Wall time from the user row's insert to the final answer. */
    durationMs: z.number().int().nonnegative(),
  }),
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.Canceled),
    ordinal: z.number().int().nonnegative(),
  }),
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.Failed),
    ordinal: z.number().int().nonnegative(),
    message: z.string(),
  }),
  // No `ordinal`: the gap means the client's last `seq` fell out of the ring, so it
  // must reload the whole thread from the DB rather than fold this frame.
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.ReplayGap),
  }),
  // Follows the proposal tool's `tool_result`, attaching the card to that tool row.
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.ActionProposed),
    ordinal: z.number().int().nonnegative(),
    callId: z.string(),
    action: copilotActionViewSchema,
  }),
  // Whole rather than a delta and applied whatever its `seq`: a status only ever
  // leaves pending once, and a hub recreated between turns restarts its clock.
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.ActionUpdated),
    action: copilotActionViewSchema,
  }),
  // Sent only to the deciding socket, and never a turn failure: a refused
  // decision must not end a turn that is still streaming.
  z.object({
    v: z.literal(COPILOT_PROTOCOL_VERSION),
    seq: z.number().int().nonnegative(),
    kind: z.literal(CopilotServerFrameKind.ActionDecisionFailed),
    actionId: z.string(),
    message: z.string(),
  }),
]);
export type CopilotServerFrame = z.infer<typeof copilotServerFrameSchema>;

// The signed claims the socket token carries; the WS upgrade re-checks membership
// and thread access against the DB rather than trusting these alone.
/** The payload a minted copilot access token carries and the verifier returns. */
export const copilotAccessTokenPayloadSchema = z.object({
  aud: z.literal(COPILOT_ACCESS_TOKEN_AUDIENCE),
  threadId: z.string().min(1),
  organizationId: z.string().min(1),
  userId: z.string().min(1),
  access: z.enum(CopilotThreadAccess),
  /** Epoch milliseconds after which the upgrade closes with 4401. */
  expiresAt: z.number().int().positive(),
});
export type CopilotAccessTokenClaims = z.infer<
  typeof copilotAccessTokenPayloadSchema
>;

// /////////////////////////////////////////////
/* Copilot — actions */
// /////////////////////////////////////////////

// `threadId` null creates the thread; the client asks for that only when it is about
// to send the first message, so opening the page never leaves an empty thread behind.
/** Authorize a member and mint a socket token for one copilot thread. */
export const mintCopilotAccessSchema = z.object({
  organizationId: z.string().min(1),
  threadId: z.string().min(1).nullable(),
});
export type MintCopilotAccessInput = z.infer<typeof mintCopilotAccessSchema>;

/** Load one thread's full message history, as its author or a reading manager. */
export const loadCopilotThreadSchema = z.object({
  organizationId: z.string().min(1),
  threadId: z.string().min(1),
});
export type LoadCopilotThreadInput = z.infer<typeof loadCopilotThreadSchema>;

// `lastMessageAt` is written with a JS Date, so millisecond precision is exact and
// the (lastMessageAt, id) pair never skips a row across pages.
/** Where the next History page starts: the last listed thread's sort key. */
export const copilotThreadCursorSchema = z.object({
  lastMessageAt: z.date(),
  id: z.string().min(1),
});
export type CopilotThreadCursor = z.infer<typeof copilotThreadCursorSchema>;

/** List one page of the threads the viewer may open, newest activity first. */
export const listCopilotThreadsSchema = z.object({
  organizationId: z.string().min(1),
  scope: z.enum(CopilotHistoryScope),
  cursor: copilotThreadCursorSchema.nullable(),
});
export type ListCopilotThreadsInput = z.infer<typeof listCopilotThreadsSchema>;

// No `kinds` field: which kinds are mentionable is the server's rule, not the caller's.
/** Input for the composer's @ picker; an empty query lists the most recent records. */
export const searchCopilotMentionsSchema = z.object({
  organizationId: z.string().min(1),
  query: z.string().max(COPILOT_ENTITY_SEARCH_QUERY_MAX_CHARS),
});
export type SearchCopilotMentionsInput = z.infer<
  typeof searchCopilotMentionsSchema
>;

// /////////////////////////////////////////////
/* Simulations — call runtime */
// /////////////////////////////////////////////

/** What the persona passes when it hangs up. */
export const simulationEndCallArgsSchema = z.object({
  outcome: z.enum(SimulationCallOutcome),
});
export type SimulationEndCallArgs = z.infer<typeof simulationEndCallArgsSchema>;

/** What the persona passes when its mood changes. */
export const simulationSetMoodArgsSchema = z.object({
  level: z
    .int()
    .min(SIMULATION_PERSONA_MOOD_MIN)
    .max(SIMULATION_PERSONA_MOOD_MAX),
  reason: z.string().max(SIMULATION_PERSONA_MOOD_REASON_MAX_CHARS),
});
export type SimulationSetMoodArgs = z.infer<typeof simulationSetMoodArgsSchema>;

/** One tool call the persona made, with its validated arguments. */
export const simulationPersonaToolCallSchema = z.discriminatedUnion("tool", [
  z.object({
    tool: z.literal(SimulationPersonaTool.EndCall),
    args: simulationEndCallArgsSchema,
  }),
  z.object({
    tool: z.literal(SimulationPersonaTool.SetMood),
    args: simulationSetMoodArgsSchema,
  }),
]);
export type SimulationPersonaToolCall = z.infer<
  typeof simulationPersonaToolCallSchema
>;

/** One JSON control frame the browser sends the call relay; audio travels as binary. */
export const simulationCallClientFrameSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal(SimulationCallClientFrameKind.HangUp) }),
  z.object({
    kind: z.literal(SimulationCallClientFrameKind.Mute),
    muted: z.boolean(),
  }),
  z.object({
    kind: z.literal(SimulationCallClientFrameKind.PlaybackMark),
    itemId: z.string().min(1),
    playedMs: z.int().nonnegative(),
  }),
  z.object({
    kind: z.literal(SimulationCallClientFrameKind.CaptionsToggled),
    on: z.boolean(),
  }),
]);
export type SimulationCallClientFrame = z.infer<
  typeof simulationCallClientFrameSchema
>;

// Times are epoch milliseconds, except a caption's `atMs`, which counts from the
// moment the call went live so the browser can label lines without clock skew.
/** One JSON control frame the call relay sends the browser; audio travels as binary. */
export const simulationCallServerFrameSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(SimulationCallServerFrameKind.Ready),
    startedAt: z.number().int().positive(),
    callCapEndsAt: z.number().int().positive(),
    resumed: z.boolean(),
  }),
  z.object({
    kind: z.literal(SimulationCallServerFrameKind.PersonaTurnStarted),
    itemId: z.string().min(1),
  }),
  z.object({
    kind: z.literal(SimulationCallServerFrameKind.PersonaTurnEnded),
    itemId: z.string().min(1),
  }),
  z.object({
    kind: z.literal(SimulationCallServerFrameKind.Interrupted),
    itemId: z.string().min(1),
  }),
  z.object({
    kind: z.literal(SimulationCallServerFrameKind.Caption),
    id: z.string().min(1),
    speaker: z.enum(SimulationSpeaker),
    text: z.string(),
    atMs: z.int().nonnegative(),
  }),
  z.object({
    kind: z.literal(SimulationCallServerFrameKind.State),
    phase: z.enum(SimulationCallPhase),
  }),
  z.object({
    kind: z.literal(SimulationCallServerFrameKind.Ended),
    reason: z.enum(SimulationCallEndReason),
    durationSeconds: z.int().nonnegative(),
  }),
  z.object({
    kind: z.literal(SimulationCallServerFrameKind.Error),
    code: z.enum(SimulationCallErrorCode),
    retryable: z.boolean(),
  }),
  z.object({ kind: z.literal(SimulationCallServerFrameKind.Superseded) }),
  z.object({ kind: z.literal(SimulationCallServerFrameKind.ProbeOk) }),
  z.object({
    kind: z.literal(SimulationCallServerFrameKind.Debug),
    toolCall: simulationPersonaToolCallSchema,
    atMs: z.int().nonnegative(),
  }),
]);
export type SimulationCallServerFrame = z.infer<
  typeof simulationCallServerFrameSchema
>;

// The upgrade re-checks the conversation row and its owner rather than trusting
// these alone; a probe names no conversation and is answered then closed.
/** The payload a minted call socket token carries and the verifier returns. */
export const simulationCallTokenPayloadSchema = z
  .object({
    aud: z.literal(SIMULATION_CALL_TOKEN_AUDIENCE),
    purpose: z.enum(SimulationCallTokenPurpose),
    conversationId: z.string().min(1).nullable(),
    userId: z.string().min(1),
    /** Epoch milliseconds after which the upgrade closes with 4401. */
    expiresAt: z.number().int().positive(),
  })
  .refine(
    (claims) =>
      (claims.purpose === SimulationCallTokenPurpose.Probe) ===
      (claims.conversationId === null),
    { error: "Only a probe token names no conversation" },
  );
export type SimulationCallTokenClaims = z.infer<
  typeof simulationCallTokenPayloadSchema
>;

/** One non-turn event on a simulation call, with the payload its kind carries. */
export const simulationConversationEventSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal(SimulationConversationEventKind.Connected),
    payload: z.object({ resumed: z.boolean() }),
  }),
  z.object({
    kind: z.literal(SimulationConversationEventKind.ConnectionDropped),
    payload: z.object({}),
  }),
  z.object({
    kind: z.literal(SimulationConversationEventKind.ConnectionResumed),
    payload: z.object({ gapMs: z.int().nonnegative() }),
  }),
  z.object({
    kind: z.literal(SimulationConversationEventKind.ProviderReconnected),
    /** False when the session could not resume and was reseeded from the transcript. */
    payload: z.object({ resumed: z.boolean() }),
  }),
  z.object({
    kind: z.literal(SimulationConversationEventKind.NoteInjected),
    payload: z.object({ note: z.string() }),
  }),
  z.object({
    kind: z.literal(SimulationConversationEventKind.ToolCalled),
    payload: z.object({ toolCall: simulationPersonaToolCallSchema }),
  }),
  z.object({
    kind: z.literal(SimulationConversationEventKind.MoodChanged),
    payload: simulationSetMoodArgsSchema,
  }),
  z.object({
    kind: z.literal(SimulationConversationEventKind.WrapUpSent),
    payload: z.object({}),
  }),
  z.object({
    kind: z.literal(SimulationConversationEventKind.CaptionsToggled),
    payload: z.object({ on: z.boolean() }),
  }),
  z.object({
    kind: z.literal(SimulationConversationEventKind.AudioOutputDeclared),
    payload: z.object({ audioOutput: z.enum(SimulationAudioOutput) }),
  }),
  z.object({
    kind: z.literal(SimulationConversationEventKind.Ended),
    payload: z.object({
      reason: z.enum(SimulationCallEndReason),
      /** The persona's own view of the call, when it hung up; never a score. */
      outcome: z.enum(SimulationCallOutcome).nullable(),
    }),
  }),
]);
export type SimulationConversationEvent = z.infer<
  typeof simulationConversationEventSchema
>;

/** Start, or rejoin, the call for one exercise of a candidate's simulation. */
export const startSimulationCallSchema = z.object({
  assessmentId: z.string().min(1),
  exerciseId: z.string().min(1),
  /** The pre-flight's headphones answer; null when the candidate skipped it. */
  audioOutput: z.enum(SimulationAudioOutput).nullable(),
});
export type StartSimulationCallInput = z.infer<
  typeof startSimulationCallSchema
>;

/** Mint a token that only proves the call relay is reachable from the candidate's network. */
export const checkSimulationPreflightSchema = z.object({
  assessmentId: z.string().min(1),
});
export type CheckSimulationPreflightInput = z.infer<
  typeof checkSimulationPreflightSchema
>;

// The draft, not the saved row: a recruiter hears their unsaved edits.
/** Start a recruiter's Test call against the scenario as it stands in the editor. */
export const startSimulationPreviewCallSchema = z.object({
  organizationId: z.string().min(1),
  roleAssessmentId: z.string().min(1),
  exercise: voiceCallExerciseSchema,
});
export type StartSimulationPreviewCallInput = z.infer<
  typeof startSimulationPreviewCallSchema
>;
