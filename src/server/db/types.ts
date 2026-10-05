import type { InferSelectModel } from "drizzle-orm";
import type {
  agentSession,
  agentSpan,
  agentTurn,
  assessment,
  assessmentActivityMetrics,
  assessmentAgentMessage,
  assessmentAgentSession,
  assessmentCheckRun,
  assessmentCommit,
  assessmentEvalRun,
  assessmentFollowUp,
  assessmentFollowUpAnswer,
  assessmentInvitation,
  assessmentPullRequest,
  assessmentPullRequestReview,
  assessmentRepository,
  assessmentSandbox,
  assessmentRecording,
  assessmentRecordingCoverage,
  assessmentRecordingSegment,
  assessmentWorktree,
  captureAnnotation,
  captureCommit,
  captureEvent,
  captureScope,
  captureStream,
  candidateAgentCredential,
  candidateProfile,
  claimEvidence,
  codeChange,
  copilotAction,
  copilotMessage,
  copilotThread,
  githubAccount,
  githubAppInstallation,
  githubCommit,
  githubRepository,
  githubRepositoryLanguage,
  invitation,
  humanAction,
  mediaCoverage,
  roleCandidate,
  roleCandidateNote,
  member,
  organization,
  organizationJoinLink,
  role,
  roleAssessment,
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

export type Assessment = InferSelectModel<typeof assessment>;

export type AssessmentInvitation = InferSelectModel<
  typeof assessmentInvitation
>;

export type AssessmentRepository = InferSelectModel<
  typeof assessmentRepository
>;

export type AssessmentSandbox = InferSelectModel<typeof assessmentSandbox>;

export type AssessmentWorktree = InferSelectModel<typeof assessmentWorktree>;

export type AssessmentActivityMetrics = InferSelectModel<
  typeof assessmentActivityMetrics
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

export type AssessmentCommit = InferSelectModel<typeof assessmentCommit>;

export type AssessmentEvalRun = InferSelectModel<typeof assessmentEvalRun>;

export type AssessmentPullRequest = InferSelectModel<
  typeof assessmentPullRequest
>;

export type AssessmentPullRequestReview = InferSelectModel<
  typeof assessmentPullRequestReview
>;

export type AssessmentCheckRun = InferSelectModel<typeof assessmentCheckRun>;
export type AssessmentRecording = InferSelectModel<typeof assessmentRecording>;
export type AssessmentRecordingSegment = InferSelectModel<
  typeof assessmentRecordingSegment
>;
export type AssessmentRecordingCoverage = InferSelectModel<
  typeof assessmentRecordingCoverage
>;
export type AssessmentFollowUp = InferSelectModel<typeof assessmentFollowUp>;
export type AssessmentFollowUpAnswer = InferSelectModel<
  typeof assessmentFollowUpAnswer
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

export type RoleCandidate = InferSelectModel<typeof roleCandidate>;

export type RoleAssessment = InferSelectModel<typeof roleAssessment>;

export type RoleCandidateNote = InferSelectModel<typeof roleCandidateNote>;

export type CaptureScope = InferSelectModel<typeof captureScope>;

export type CaptureStream = InferSelectModel<typeof captureStream>;

export type CaptureEvent = InferSelectModel<typeof captureEvent>;

export type AgentSession = InferSelectModel<typeof agentSession>;

export type AgentTurn = InferSelectModel<typeof agentTurn>;

export type AgentSpan = InferSelectModel<typeof agentSpan>;

export type CodeChange = InferSelectModel<typeof codeChange>;

export type CaptureCommit = InferSelectModel<typeof captureCommit>;

export type MediaCoverage = InferSelectModel<typeof mediaCoverage>;

export type HumanAction = InferSelectModel<typeof humanAction>;

export type CaptureAnnotation = InferSelectModel<typeof captureAnnotation>;
