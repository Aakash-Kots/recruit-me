import type { InferSelectModel } from "drizzle-orm";
import type {
  assessment,
  assessmentAgentMessage,
  assessmentAgentSession,
  assessmentBrief,
  assessmentCheckRun,
  assessmentCommit,
  assessmentEvalRun,
  assessmentHumanReview,
  assessmentInvitation,
  assessmentPullRequest,
  assessmentPullRequestReview,
  assessmentReasoningSnapshot,
  assessmentRepository,
  assessmentRubricCriterion,
  assessmentSandbox,
  assessmentPrompt,
  assessmentWorkbenchMetrics,
  assessmentWorktree,
  call,
  callParticipant,
  candidateAgentCredential,
  candidateProfile,
  claimEvidence,
  copilotAction,
  copilotMessage,
  copilotThread,
  githubAccount,
  githubAppInstallation,
  githubCommit,
  githubRepository,
  githubRepositoryLanguage,
  invitation,
  lead,
  leadNote,
  leadStageTransition,
  member,
  organization,
  organizationCallLink,
  organizationJoinLink,
  role,
  roleStage,
  profileChunk,
  profileClaim,
  resume,
  resumeCertification,
  resumeEducation,
  resumeExperience,
  resumeLink,
  resumeProject,
  resumeRevision,
  resumeSkill,
  user,
  webhookDelivery,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////
// Row types inferred from the schema. Import these instead of re-deriving.

export type User = InferSelectModel<typeof user>;

export type Organization = InferSelectModel<typeof organization>;

export type OrganizationMember = InferSelectModel<typeof member>;

export type OrganizationInvitation = InferSelectModel<typeof invitation>;

export type OrganizationJoinLink = InferSelectModel<
  typeof organizationJoinLink
>;

export type CandidateProfile = InferSelectModel<typeof candidateProfile>;
export type CandidateAgentCredential = InferSelectModel<
  typeof candidateAgentCredential
>;

export type GithubAccount = InferSelectModel<typeof githubAccount>;

export type GithubRepository = InferSelectModel<typeof githubRepository>;

export type GithubRepositoryLanguage = InferSelectModel<
  typeof githubRepositoryLanguage
>;

export type GithubCommit = InferSelectModel<typeof githubCommit>;

export type GithubAppInstallation = InferSelectModel<
  typeof githubAppInstallation
>;

export type AssessmentBrief = InferSelectModel<typeof assessmentBrief>;

export type AssessmentRubricCriterion = InferSelectModel<
  typeof assessmentRubricCriterion
>;

export type Assessment = InferSelectModel<typeof assessment>;

export type AssessmentInvitation = InferSelectModel<
  typeof assessmentInvitation
>;

export type AssessmentRepository = InferSelectModel<
  typeof assessmentRepository
>;

export type AssessmentSandbox = InferSelectModel<typeof assessmentSandbox>;

export type AssessmentWorktree = InferSelectModel<typeof assessmentWorktree>;

export type AssessmentWorkbenchMetrics = InferSelectModel<
  typeof assessmentWorkbenchMetrics
>;

export type AssessmentAgentSession = InferSelectModel<
  typeof assessmentAgentSession
>;

export type AssessmentAgentMessage = InferSelectModel<
  typeof assessmentAgentMessage
>;

export type CopilotThread = InferSelectModel<typeof copilotThread>;

export type CopilotMessage = InferSelectModel<typeof copilotMessage>;

export type CopilotAction = InferSelectModel<typeof copilotAction>;

export type AssessmentPrompt = InferSelectModel<typeof assessmentPrompt>;

export type AssessmentCommit = InferSelectModel<typeof assessmentCommit>;

export type AssessmentReasoningSnapshot = InferSelectModel<
  typeof assessmentReasoningSnapshot
>;

export type AssessmentEvalRun = InferSelectModel<typeof assessmentEvalRun>;

export type AssessmentPullRequest = InferSelectModel<
  typeof assessmentPullRequest
>;

export type AssessmentPullRequestReview = InferSelectModel<
  typeof assessmentPullRequestReview
>;

export type AssessmentCheckRun = InferSelectModel<typeof assessmentCheckRun>;

export type AssessmentHumanReview = InferSelectModel<
  typeof assessmentHumanReview
>;

export type WebhookDelivery = InferSelectModel<typeof webhookDelivery>;

export type Resume = InferSelectModel<typeof resume>;

export type ResumeExperience = InferSelectModel<typeof resumeExperience>;

export type ResumeSkill = InferSelectModel<typeof resumeSkill>;

export type ResumeEducation = InferSelectModel<typeof resumeEducation>;

export type ResumeProject = InferSelectModel<typeof resumeProject>;

export type ResumeCertification = InferSelectModel<typeof resumeCertification>;

export type ResumeLink = InferSelectModel<typeof resumeLink>;

export type ResumeRevision = InferSelectModel<typeof resumeRevision>;

export type ProfileClaim = InferSelectModel<typeof profileClaim>;

export type ClaimEvidence = InferSelectModel<typeof claimEvidence>;

export type ProfileChunk = InferSelectModel<typeof profileChunk>;

export type Role = InferSelectModel<typeof role>;

export type RoleStage = InferSelectModel<typeof roleStage>;

export type Lead = InferSelectModel<typeof lead>;

export type LeadStageTransition = InferSelectModel<typeof leadStageTransition>;

export type LeadNote = InferSelectModel<typeof leadNote>;

export type OrganizationCallLink = InferSelectModel<
  typeof organizationCallLink
>;

export type Call = InferSelectModel<typeof call>;

export type CallParticipant = InferSelectModel<typeof callParticipant>;
