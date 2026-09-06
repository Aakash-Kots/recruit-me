import type { InferSelectModel } from "drizzle-orm";
import type {
  assessment,
  assessmentBrief,
  assessmentRepository,
  assessmentRubricCriterion,
  call,
  callBookingInvite,
  callParticipant,
  calUnmatchedBooking,
  candidateProfile,
  claimEvidence,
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
  organizationIntegration,
  organizationJoinLink,
  pipeline,
  pipelineStage,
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

export type OrganizationJoinLink = InferSelectModel<typeof organizationJoinLink>;

export type CandidateProfile = InferSelectModel<typeof candidateProfile>;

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

export type AssessmentRepository = InferSelectModel<
  typeof assessmentRepository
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

export type Pipeline = InferSelectModel<typeof pipeline>;

export type PipelineStage = InferSelectModel<typeof pipelineStage>;

export type Lead = InferSelectModel<typeof lead>;

export type LeadStageTransition = InferSelectModel<typeof leadStageTransition>;

export type LeadNote = InferSelectModel<typeof leadNote>;

export type OrganizationCallLink = InferSelectModel<typeof organizationCallLink>;

export type Call = InferSelectModel<typeof call>;

export type CallParticipant = InferSelectModel<typeof callParticipant>;

export type CallBookingInvite = InferSelectModel<typeof callBookingInvite>;

export type OrganizationIntegration = InferSelectModel<
  typeof organizationIntegration
>;

export type CalUnmatchedBooking = InferSelectModel<typeof calUnmatchedBooking>;
