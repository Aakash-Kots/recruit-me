"use server";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import { env } from "@/env";
import { AGENTIC_CONNECT_COMMAND } from "@/lib/constants/agentic-profile";
import {
  INNGEST_EVENT_CHUNKS_EMBED,
  INNGEST_EVENT_CLAIMS_EXTRACT,
} from "@/lib/constants/inngest-events";
import {
  RESUME_ANALYSIS_RATE_LIMIT,
  RESUME_ANALYSIS_RATE_LIMIT_WINDOW_SECONDS,
  RESUME_REVISION_APPLY_RATE_LIMIT,
  RESUME_REVISION_APPLY_RATE_LIMIT_WINDOW_SECONDS,
  RESUME_REVISION_PDF_FILENAME,
} from "@/lib/constants/resume-revision";
import {
  RESUME_PDF_CONTENT_TYPE,
  RESUME_SIGNED_URL_TTL_SECONDS,
  RESUME_UPLOAD_RATE_LIMIT,
  RESUME_UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
} from "@/lib/constants/resume";
import { AgenticCaptureConsentVersion } from "@/lib/enums/agentic-profile";
import { ResumeUploadRateLimitError } from "@/lib/errors/resume";
import {
  ResumeAnalysisRateLimitError,
  ResumeRevisionApplyRateLimitError,
  ResumeRevisionSourceError,
  ResumeRevisionStateError,
} from "@/lib/errors/resume-revision";
import {
  acceptAssessmentSchema,
  advanceFollowUpQuestionSchema,
  argumentlessActionSchema,
  beginAssessmentRecordingSchema,
  candidateProfileDetailsSchema,
  closeAgentSessionSchema,
  confirmAssessmentCollaboratorSchema,
  confirmRecordingSegmentSchema,
  confirmWorktreeMaterializedSchema,
  consentToFollowUpSchema,
  createAgentSessionSchema,
  createWorktreeSchema,
  declineAssessmentSchema,
  deleteWorktreeSchema,
  disconnectAgentCredentialSchema,
  endAssessmentRecordingSchema,
  finishFollowUpSchema,
  listCandidateWorkbenchTerminalCommandsSchema,
  loadAgentTranscriptPageSchema,
  mintHarnessPushTokenSchema,
  openFollowUpWorkbenchSchema,
  openWorkbenchSchema,
  refreshWorkbenchAccessSchema,
  renameWorktreeSchema,
  requestRecordingSegmentUploadSchema,
  resumeRevisionDraftSaveSchema,
  resumeRevisionIdSchema,
  resumeUploadConfirmationSchema,
  resumeUploadRequestSchema,
  retryAssessmentProvisioningSchema,
  revokeAgenticDeviceSchema,
  searchVisibilitySchema,
  setAgenticProjectStatusSchema,
  startAssessmentSchema,
  startFollowUpSchema,
  startSimulationCallSchema,
  checkSimulationPreflightSchema,
  submitAssessmentSchema,
} from "@/lib/schemas";
import type { AgenticConnectCommand } from "@/lib/types/agentic-profile";
import type { ResumeDocumentUrlResult } from "@/lib/types/resume";
import type {
  ResumeRevisionAnalysisResult,
  ResumeRevisionApplyResult,
  ResumeRevisionPreviewResult,
} from "@/lib/types/resume-revision";
import { createAuthenticatedAction } from "@/server/action-helpers";
import { inngest } from "@/server/inngest";
import { redis } from "@/server/redis";
import { deleteAllAgenticData } from "@/server/services/agentic-profile/delete-all-agentic-data";
import { mintAgenticSetupToken } from "@/server/services/agentic-profile/mint-agentic-setup-token";
import { revokeAgenticDevice } from "@/server/services/agentic-profile/revoke-agentic-device";
import { setAgenticProjectStatus } from "@/server/services/agentic-profile/set-agentic-project-status";
import { advanceFollowUpQuestion } from "@/server/services/assessment-follow-ups/advance-follow-up-question";
import { consentToFollowUp } from "@/server/services/assessment-follow-ups/consent-to-follow-up";
import { finishFollowUp } from "@/server/services/assessment-follow-ups/finish-follow-up";
import { startFollowUp } from "@/server/services/assessment-follow-ups/start-follow-up";
import { beginRecording } from "@/server/services/assessment-recordings/begin-recording";
import { confirmSegment } from "@/server/services/assessment-recordings/confirm-segment";
import { createSegmentUpload } from "@/server/services/assessment-recordings/create-segment-upload";
import { endRecording } from "@/server/services/assessment-recordings/end-recording";
import { acceptAssessment } from "@/server/services/assessments/accept-assessment";
import { confirmAssessmentCollaborator } from "@/server/services/assessments/confirm-assessment-collaborator";
import { declineAssessment } from "@/server/services/assessments/decline-assessment";
import { mintHarnessConnection } from "@/server/services/harness/mint-harness-connection";
import { retryAssessmentProvisioning } from "@/server/services/assessments/retry-assessment-provisioning";
import { startAssessment } from "@/server/services/assessments/start-assessment";
import { submitAssessment } from "@/server/services/assessments/submit-assessment";
import { mintSimulationCallAccess } from "@/server/services/simulations/mint-simulation-call-access";
import { mintSimulationPreflightAccess } from "@/server/services/simulations/mint-simulation-preflight-access";
import { closeAgentSession } from "@/server/services/workbench/close-agent-session";
import { confirmWorktreeMaterialized } from "@/server/services/workbench/confirm-worktree-materialized";
import { createAgentSession } from "@/server/services/workbench/create-agent-session";
import { createWorktree } from "@/server/services/workbench/create-worktree";
import { deleteWorktree } from "@/server/services/workbench/delete-worktree";
import { listCandidateWorkbenchTerminalCommands } from "@/server/services/workbench/list-candidate-workbench-terminal-commands";
import { loadAgentTranscript } from "@/server/services/workbench/load-agent-transcript";
import { openFollowUpWorkbench } from "@/server/services/workbench/open-follow-up-workbench";
import { openWorkbench } from "@/server/services/workbench/open-workbench";
import { refreshWorkbenchAccess } from "@/server/services/workbench/refresh-workbench-access";
import { renameWorktree } from "@/server/services/workbench/rename-worktree";
import { revokeAgentCredential } from "@/server/services/workbench/revoke-agent-credential";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";
import { setCandidateProfileDetails } from "@/server/services/candidate-profile/set-candidate-profile-details";
import { setProfileSearchability } from "@/server/services/candidate-profile/set-profile-searchability";
import { createResumeUpload } from "@/server/services/resume/create-resume-upload";
import { findActiveResume } from "@/server/services/resume/find-active-resume";
import { findResumeCertifications } from "@/server/services/resume/find-resume-certifications";
import { findResumeEducation } from "@/server/services/resume/find-resume-education";
import { findResumeExperiences } from "@/server/services/resume/find-resume-experiences";
import { findResumeLinks } from "@/server/services/resume/find-resume-links";
import { findResumeProjects } from "@/server/services/resume/find-resume-projects";
import { findResumeSkills } from "@/server/services/resume/find-resume-skills";
import { startResumeParse } from "@/server/services/resume/start-resume-parse";
import { uploadObject, createSignedUrl } from "@/server/storage";
import { analyseResumeContent } from "@/server/services/resume-revision/analyse-resume-content";
import { buildRevisionHeader } from "@/server/services/resume-revision/build-revision-header";
import { createRevisedResume } from "@/server/services/resume-revision/create-revised-resume";
import { discardResumeRevision } from "@/server/services/resume-revision/discard-resume-revision";
import { ensureResumeRevision } from "@/server/services/resume-revision/ensure-resume-revision";
import { findResumeRevision } from "@/server/services/resume-revision/find-resume-revision";
import { renderResumePdf } from "@/server/services/resume-revision/render-resume-pdf";
import { saveRevisionDraft } from "@/server/services/resume-revision/save-revision-draft";
import { storeRevisionAnalysis } from "@/server/services/resume-revision/store-revision-analysis";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Bounds the pipeline, not the bucket: every accepted upload becomes a paid
// model call, so an upload loop is a spend loop.
const uploadRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "resume-upload",
  points: RESUME_UPLOAD_RATE_LIMIT,
  duration: RESUME_UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
  // A Redis outage degrades to per-instance counting rather than blocking every
  // upload, which also means local development needs no Redis running.
  insuranceLimiter: new RateLimiterMemory({
    points: RESUME_UPLOAD_RATE_LIMIT,
    duration: RESUME_UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

// Each analysis is a high-reasoning model call the user pays for, so the budget
// caps deliberate re-runs rather than the once-per-visit common case.
const analysisRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "resume-analysis",
  points: RESUME_ANALYSIS_RATE_LIMIT,
  duration: RESUME_ANALYSIS_RATE_LIMIT_WINDOW_SECONDS,
  insuranceLimiter: new RateLimiterMemory({
    points: RESUME_ANALYSIS_RATE_LIMIT,
    duration: RESUME_ANALYSIS_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

// Each apply re-runs the claim pipeline over the changed rows, so the budget
// caps repeated promotions rather than the single apply a revision normally ends in.
const applyRateLimiter = new RateLimiterRedis({
  storeClient: redis,
  keyPrefix: "resume-revision-apply",
  points: RESUME_REVISION_APPLY_RATE_LIMIT,
  duration: RESUME_REVISION_APPLY_RATE_LIMIT_WINDOW_SECONDS,
  insuranceLimiter: new RateLimiterMemory({
    points: RESUME_REVISION_APPLY_RATE_LIMIT,
    duration: RESUME_REVISION_APPLY_RATE_LIMIT_WINDOW_SECONDS,
  }),
});

// /////////////////////////////////////////////
/* Actions */
// /////////////////////////////////////////////

/** Authorize an upload and return a URL the browser may PUT the file to. */
export const requestResumeUpload = createAuthenticatedAction({
  schema: resumeUploadRequestSchema,
  handler: async ({ input, user }) => {
    try {
      await uploadRateLimiter.consume(user.id);
    } catch (error) {
      // Only a spent budget is a rate limit; a Redis outage must not read as one.
      if (error instanceof RateLimiterRes)
        throw new ResumeUploadRateLimitError();
      throw error;
    }

    return createResumeUpload({
      userId: user.id,
      originalFilename: input.originalFilename,
      contentType: input.contentType,
      byteSize: input.byteSize,
    });
  },
});

/** Critique the candidate's active resume and persist the paid analysis. */
export const analyseResumeRevision = createAuthenticatedAction({
  schema: argumentlessActionSchema,
  handler: async ({ user }): Promise<ResumeRevisionAnalysisResult> => {
    try {
      await analysisRateLimiter.consume(user.id);
    } catch (error) {
      if (error instanceof RateLimiterRes)
        throw new ResumeAnalysisRateLimitError();
      throw error;
    }

    const activeResume = await findActiveResume({ userId: user.id });
    if (!activeResume) throw new ResumeRevisionSourceError();

    const revision = await ensureResumeRevision({
      candidateProfileId: activeResume.candidateProfileId,
      activeResumeId: activeResume.id,
    });

    const [experiences, skills, education, projects, certifications, links] =
      await Promise.all([
        findResumeExperiences({ resumeId: activeResume.id }),
        findResumeSkills({ resumeId: activeResume.id }),
        findResumeEducation({ resumeId: activeResume.id }),
        findResumeProjects({ resumeId: activeResume.id }),
        findResumeCertifications({ resumeId: activeResume.id }),
        findResumeLinks({ resumeId: activeResume.id }),
      ]);

    const header = await buildRevisionHeader({
      userId: user.id,
      name: user.name,
      email: user.email,
    });
    const analysis = await analyseResumeContent({
      summary: activeResume.summaryText,
      experiences,
      skills,
      education,
      projects,
      certifications,
      links,
      header,
      extractedText: activeResume.extractedText,
    });
    await storeRevisionAnalysis({ revisionId: revision.id, analysis });

    return { revisionId: revision.id, analysis };
  },
});

/** Verify the uploaded bytes landed, then queue the parse. */
export const confirmResumeUpload = createAuthenticatedAction({
  schema: resumeUploadConfirmationSchema,
  handler: async ({ input, user }) => {
    await startResumeParse({ resumeId: input.resumeId, userId: user.id });
  },
});

/** Persist the candidate's in-progress edits onto their revision draft. */
export const saveResumeRevisionDraft = createAuthenticatedAction({
  schema: resumeRevisionDraftSaveSchema,
  handler: ({ input, user }) =>
    saveRevisionDraft({
      userId: user.id,
      revisionId: input.revisionId,
      draft: input.draft,
    }),
});

/** Render the current edits to a PDF and return a signed URL to preview it. */
export const previewResumeRevision = createAuthenticatedAction({
  schema: resumeRevisionDraftSaveSchema,
  handler: async ({ input, user }): Promise<ResumeRevisionPreviewResult> => {
    const activeResume = await findActiveResume({ userId: user.id });
    if (!activeResume) throw new ResumeRevisionSourceError();

    const header = await buildRevisionHeader({
      userId: user.id,
      name: user.name,
      email: user.email,
    });
    const pdf = await renderResumePdf({ draft: input.draft, header });

    const draftPdfKey = `resume-drafts/${activeResume.candidateProfileId}/${input.revisionId}.pdf`;
    await uploadObject({
      key: draftPdfKey,
      body: pdf,
      contentType: RESUME_PDF_CONTENT_TYPE,
    });

    // Persist the draft and its preview key together, so a refresh restores the
    // same edits and a later discard knows which object to delete.
    await saveRevisionDraft({
      userId: user.id,
      revisionId: input.revisionId,
      draft: input.draft,
      draftPdfKey,
    });

    const previewUrl = await createSignedUrl(
      draftPdfKey,
      RESUME_SIGNED_URL_TTL_SECONDS,
    );
    return { previewUrl };
  },
});

// A signed URL lives for minutes while a viewer stays open for as long as the
// candidate reads, so both documents need a way back to a fresh signature.
/** Re-sign the live resume so an open viewer can keep reading it. */
export const refreshResumeDocumentUrl = createAuthenticatedAction({
  schema: argumentlessActionSchema,
  handler: async ({ user }): Promise<ResumeDocumentUrlResult> => {
    const activeResume = await findActiveResume({ userId: user.id });
    if (!activeResume) throw new ResumeRevisionSourceError();

    return {
      signedUrl: await createSignedUrl(
        activeResume.storageKey,
        RESUME_SIGNED_URL_TTL_SECONDS,
      ),
    };
  },
});

/** Re-sign the last rendered preview of the candidate's own revision draft. */
export const refreshRevisionPreviewUrl = createAuthenticatedAction({
  schema: argumentlessActionSchema,
  handler: async ({ user }): Promise<ResumeRevisionPreviewResult> => {
    const revision = await findResumeRevision({ userId: user.id });
    if (!revision?.draftPdfKey) throw new ResumeRevisionStateError();

    return {
      previewUrl: await createSignedUrl(
        revision.draftPdfKey,
        RESUME_SIGNED_URL_TTL_SECONDS,
      ),
    };
  },
});

/** Promote the edited draft to the candidate's live resume and re-run extraction. */
export const applyResumeRevision = createAuthenticatedAction({
  schema: resumeRevisionDraftSaveSchema,
  handler: async ({ input, user }): Promise<ResumeRevisionApplyResult> => {
    try {
      await applyRateLimiter.consume(user.id);
    } catch (error) {
      if (error instanceof RateLimiterRes) {
        throw new ResumeRevisionApplyRateLimitError();
      }
      throw error;
    }

    const activeResume = await findActiveResume({ userId: user.id });
    if (!activeResume) throw new ResumeRevisionSourceError();

    // Persist the draft first, so the transaction reads exactly the edits shown.
    await saveRevisionDraft({
      userId: user.id,
      revisionId: input.revisionId,
      draft: input.draft,
    });

    const header = await buildRevisionHeader({
      userId: user.id,
      name: user.name,
      email: user.email,
    });
    const pdf = await renderResumePdf({ draft: input.draft, header });

    // Render then upload then write: a failed transaction leaves only an orphaned
    // object, never an active resume whose bytes were never stored.
    const newResumeId = crypto.randomUUID();
    const storageKey = `resumes/${activeResume.candidateProfileId}/${newResumeId}.pdf`;
    await uploadObject({
      key: storageKey,
      body: pdf,
      contentType: RESUME_PDF_CONTENT_TYPE,
    });

    const result = await createRevisedResume({
      revisionId: input.revisionId,
      newResumeId,
      storageKey,
      byteSize: pdf.byteLength,
      originalFilename: RESUME_REVISION_PDF_FILENAME,
    });

    // Always sent, even with an empty scope: its cancelOn kills the old resume's
    // in-flight extraction and the run's superseded sweep purges dead claims.
    await inngest.send([
      {
        id: `revision-apply-claims-${result.resumeId}`,
        name: INNGEST_EVENT_CLAIMS_EXTRACT,
        data: {
          candidateProfileId: activeResume.candidateProfileId,
          resumeId: result.resumeId,
          scopedExperienceIds: result.scopedExperienceIds,
          includeSkillClaims: result.includeSkillClaims,
        },
      },
      {
        id: `revision-apply-embed-${result.resumeId}`,
        name: INNGEST_EVENT_CHUNKS_EMBED,
        data: { candidateProfileId: activeResume.candidateProfileId },
      },
    ]);

    return { resumeId: result.resumeId };
  },
});

/** Abandon the candidate's live revision draft and delete its preview PDF. */
export const discardResumeRevisionAction = createAuthenticatedAction({
  schema: resumeRevisionIdSchema,
  handler: ({ input, user }) =>
    discardResumeRevision({ userId: user.id, revisionId: input.revisionId }),
});

/** Opt the candidate into or out of appearing in recruiter search. */
export const updateSearchVisibility = createAuthenticatedAction({
  schema: searchVisibilitySchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    setProfileSearchability({
      userId: user.id,
      isSearchable: input.isSearchable,
    }),
});

/** Save the candidate's hand-entered headline, location, and experience. */
export const updateCandidateProfileDetails = createAuthenticatedAction({
  schema: candidateProfileDetailsSchema,
  refreshRouter: true,
  handler: ({ input, user }) =>
    setCandidateProfileDetails({
      userId: user.id,
      headline: input.headline,
      location: input.location,
      yearsExperience: input.yearsExperience,
    }),
});

// The acknowledgement is enforced by the schema's literal-true field; accepting
// is what triggers the repository to be provisioned in the background.
/** Accept an assessment invitation after acknowledging the disclosure. */
export const acceptAssessmentInvitation = createAuthenticatedAction({
  schema: acceptAssessmentSchema,
  handler: ({ input, user, receivedAt }) =>
    acceptAssessment({
      userId: user.id,
      assessmentId: input.assessmentId,
      acknowledgedRecording: input.acknowledgedRecording,
      requestedAt: receivedAt,
    }),
});

/** Decline an assessment invitation in one click. */
export const declineAssessmentInvitation = createAuthenticatedAction({
  schema: declineAssessmentSchema,
  handler: ({ input, user, receivedAt }) =>
    declineAssessment({
      userId: user.id,
      assessmentId: input.assessmentId,
      requestedAt: receivedAt,
    }),
});

/** Submit the candidate's assessment as done, freezing the repository. */
export const submitAssessmentWork = createAuthenticatedAction({
  schema: submitAssessmentSchema,
  handler: ({ input, user, receivedAt }) =>
    submitAssessment({
      userId: user.id,
      assessmentId: input.assessmentId,
      requestedAt: receivedAt,
    }),
});

// Judged at `receivedAt`, so a press just before the due date still opens it.
/** Record the candidate's consent to be recorded, before they open their follow-up. */
export const consentToAssessmentFollowUp = createAuthenticatedAction({
  schema: consentToFollowUpSchema,
  handler: ({ input, user, receivedAt }) =>
    consentToFollowUp({
      userId: user.id,
      assessmentId: input.assessmentId,
      requestedAt: receivedAt,
    }),
  refreshRouter: true,
});

// Refused unless a follow-up take is already capturing, so the first prompt is
// never on screen unrecorded; the refresh is what sends that prompt.
/** Start the candidate's follow-up clock and open its first question. */
export const startAssessmentFollowUp = createAuthenticatedAction({
  schema: startFollowUpSchema,
  handler: ({ input, user, receivedAt }) =>
    startFollowUp({
      userId: user.id,
      assessmentId: input.assessmentId,
      startedAt: receivedAt,
    }),
  refreshRouter: true,
});

// Not optimistic on the client: the next prompt only exists in the refreshed props.
/** Close the question being answered and open the next one. */
export const advanceAssessmentFollowUpQuestion = createAuthenticatedAction({
  schema: advanceFollowUpQuestionSchema,
  handler: ({ input, user, receivedAt }) =>
    advanceFollowUpQuestion({
      userId: user.id,
      assessmentId: input.assessmentId,
      questionId: input.questionId,
      advancedAt: receivedAt,
    }),
  refreshRouter: true,
});

// The refresh re-runs the follow-up gate, which sends a finished candidate back
// to their assessment page.
/** Complete the candidate's follow-up, which saves its diff and closes its box. */
export const finishAssessmentFollowUp = createAuthenticatedAction({
  schema: finishFollowUpSchema,
  handler: ({ input, user, receivedAt }) =>
    finishFollowUp({
      userId: user.id,
      assessmentId: input.assessmentId,
      finishedAt: receivedAt,
    }),
  refreshRouter: true,
});

// The window is judged at `receivedAt`, as accept does, so the GitHub round-trip
// before the stamp never turns an in-time press into a missed start.
/** Start a timed assessment's clock once the candidate confirms. */
export const startTimedAssessment = createAuthenticatedAction({
  schema: startAssessmentSchema,
  handler: ({ input, user, receivedAt }) =>
    startAssessment({
      userId: user.id,
      assessmentId: input.assessmentId,
      requestedAt: receivedAt,
    }),
});

// Not refreshing: the relay, not this action, moves the call and the assessment
// on, and every reconnect re-mints through here for the same conversation.
/** Open or rejoin the candidate's call for one exercise and mint its socket token. */
export const startSimulationCall = createAuthenticatedAction({
  schema: startSimulationCallSchema,
  handler: ({ input, user }) =>
    mintSimulationCallAccess({
      userId: user.id,
      assessmentId: input.assessmentId,
      exerciseId: input.exerciseId,
      audioOutput: input.audioOutput,
    }),
});

/** Mint a probe token proving the candidate's network reaches the call relay. */
export const checkSimulationPreflight = createAuthenticatedAction({
  schema: checkSimulationPreflightSchema,
  handler: ({ input, user }) =>
    mintSimulationPreflightAccess({
      userId: user.id,
      assessmentId: input.assessmentId,
    }),
});

/** Ask GitHub whether the candidate has accepted their repository invite yet. */
export const confirmAssessmentGithubInvite = createAuthenticatedAction({
  schema: confirmAssessmentCollaboratorSchema,
  handler: ({ input, user }) =>
    confirmAssessmentCollaborator({
      userId: user.id,
      assessmentId: input.assessmentId,
    }),
});

// The recorder calls these four in the background every rotation, so none of
// them refreshes the router: a refresh would re-render the page once a minute.
/** Start a new recording take on the candidate's in-progress assessment. */
export const beginAssessmentRecording = createAuthenticatedAction({
  schema: beginAssessmentRecordingSchema,
  handler: ({ input, user, receivedAt }) =>
    beginRecording({
      userId: user.id,
      assessmentId: input.assessmentId,
      kind: input.kind,
      now: receivedAt,
    }),
});

/** Mint the upload URL for one finished recording segment. */
export const requestAssessmentRecordingSegmentUpload =
  createAuthenticatedAction({
    schema: requestRecordingSegmentUploadSchema,
    handler: ({ input, user, receivedAt }) =>
      createSegmentUpload({ ...input, userId: user.id, now: receivedAt }),
  });

/** Verify an uploaded recording segment's stored size and mark it uploaded. */
export const confirmAssessmentRecordingSegment = createAuthenticatedAction({
  schema: confirmRecordingSegmentSchema,
  handler: ({ input, user, receivedAt }) =>
    confirmSegment({
      userId: user.id,
      assessmentId: input.assessmentId,
      segmentId: input.segmentId,
      now: receivedAt,
    }),
});

/** End the candidate's live recording take with the reason the browser saw. */
export const endAssessmentRecording = createAuthenticatedAction({
  schema: endAssessmentRecordingSchema,
  handler: ({ input, user, receivedAt }) =>
    endRecording({
      userId: user.id,
      assessmentId: input.assessmentId,
      recordingId: input.recordingId,
      endReason: input.endReason,
      now: receivedAt,
    }),
});

// Returns the sandbox's status rather than waiting for it: a box that is still
// coming up answers `creating`, and the shell polls until it is running.
/** Bring up the candidate's workbench sandbox, creating or resuming it. */
export const openAssessmentWorkbench = createAuthenticatedAction({
  schema: openWorkbenchSchema,
  handler: ({ input, user }) =>
    openWorkbench({ userId: user.id, assessmentId: input.assessmentId }),
});

// A second box beside the frozen work, checked out at the submitted commit; like
// the workbench it answers `creating` while the box comes up and the shell polls.
/** Bring up the candidate's follow-up sandbox, creating or resuming it. */
export const openAssessmentFollowUpWorkbench = createAuthenticatedAction({
  schema: openFollowUpWorkbenchSchema,
  handler: ({ input, user }) =>
    openFollowUpWorkbench({
      userId: user.id,
      assessmentId: input.assessmentId,
    }),
});

// No sandbox lifecycle: an own-harness assessment runs on the candidate's own
// machine, so connecting is only minting the tokens and handing back the origin.
/** Mint the push and setup tokens a candidate connects their own harness with. */
export const mintHarnessPushToken = createAuthenticatedAction({
  schema: mintHarnessPushTokenSchema,
  handler: ({ input, user }) =>
    mintHarnessConnection({
      userId: user.id,
      assessmentId: input.assessmentId,
    }),
});

// Separate from opening, because a socket that reconnects after its ten-minute
// token expired needs a credential and nothing else: no sandbox lifecycle work.
/** Mint a fresh workbench socket token for a sandbox that is already running. */
export const refreshAssessmentWorkbenchAccess = createAuthenticatedAction({
  schema: refreshWorkbenchAccessSchema,
  handler: ({ input, user }) =>
    refreshWorkbenchAccess({
      userId: user.id,
      assessmentId: input.assessmentId,
      purpose: input.purpose,
    }),
});

// No connect action: a token is only ever captured by the daemon and escrowed
// over its own HTTPS call, so it never passes through the web app. Revoking is
// the one credential mutation the browser owns; the live drop is a control frame.
/** Destroy the candidate's sealed Claude token and mark the credential revoked. */
export const disconnectAgentCredential = createAuthenticatedAction({
  schema: disconnectAgentCredentialSchema,
  handler: ({ input, user }) =>
    revokeAgentCredential({ userId: user.id, provider: input.provider }),
});

/** Run repository provisioning again for an assessment whose first run failed. */
export const retryAssessmentProvisioningWork = createAuthenticatedAction({
  schema: retryAssessmentProvisioningSchema,
  handler: ({ input, user }) =>
    retryAssessmentProvisioning({
      userId: user.id,
      assessmentId: input.assessmentId,
    }),
});

// Postgres owns the record: the row exists before the daemon hears of it, so the
// candidate never picks a providerSessionId, cwd, or ordinal base — the box does.
/** Start a new agent session on one of the assessment's worktrees. */
export const createAssessmentAgentSession = createAuthenticatedAction({
  schema: createAgentSessionSchema,
  handler: ({ input, user }) =>
    createAgentSession({
      userId: user.id,
      assessmentId: input.assessmentId,
      worktreeId: input.worktreeId,
    }),
});

/** Close an agent session; closed is terminal and the daemon disposes its runtime. */
export const closeAssessmentAgentSession = createAuthenticatedAction({
  schema: closeAgentSessionSchema,
  handler: ({ input, user }) =>
    closeAgentSession({
      userId: user.id,
      agentSessionId: input.agentSessionId,
    }),
});

/** Load one newest-first page of an agent session's persisted transcript. */
export const loadAssessmentAgentTranscriptPage = createAuthenticatedAction({
  schema: loadAgentTranscriptPageSchema,
  handler: ({ input, user }) =>
    loadAgentTranscript({
      userId: user.id,
      agentSessionId: input.agentSessionId,
      beforeOrdinal: input.beforeOrdinal,
    }),
});

/** Load one newest-first page of the candidate's own terminal commands, once released. */
export const listAssessmentWorkbenchTerminalCommands =
  createAuthenticatedAction({
    schema: listCandidateWorkbenchTerminalCommandsSchema,
    handler: ({ input, user }) =>
      listCandidateWorkbenchTerminalCommands({
        userId: user.id,
        assessmentId: input.assessmentId,
        page: input.page,
      }),
  });

// Postgres owns the record before the daemon materializes it, so the candidate
// never picks the slug, branch, or path; the returned baseRef tells the daemon
// where to cut the new branch from.
/** Create a new worktree on the assessment, from another worktree or the default branch. */
export const createAssessmentWorktree = createAuthenticatedAction({
  schema: createWorktreeSchema,
  handler: ({ input, user }) =>
    createWorktree({
      userId: user.id,
      assessmentId: input.assessmentId,
      name: input.name,
      base: input.base,
    }),
});

/** Soft-delete a worktree; the daemon disposes its runtime and the remote branch survives. */
export const deleteAssessmentWorktree = createAuthenticatedAction({
  schema: deleteWorktreeSchema,
  handler: ({ input, user }) =>
    deleteWorktree({
      userId: user.id,
      assessmentId: input.assessmentId,
      worktreeId: input.worktreeId,
    }),
});

/** Rename a worktree's display name; its slug and branch stay immutable. */
export const renameAssessmentWorktree = createAuthenticatedAction({
  schema: renameWorktreeSchema,
  handler: ({ input, user }) =>
    renameWorktree({
      userId: user.id,
      assessmentId: input.assessmentId,
      worktreeId: input.worktreeId,
      name: input.name,
    }),
});

/** Stamp a worktree's starting commit once the daemon reports it materialized. */
export const confirmAssessmentWorktreeMaterialized = createAuthenticatedAction({
  schema: confirmWorktreeMaterializedSchema,
  handler: ({ input, user }) =>
    confirmWorktreeMaterialized({
      userId: user.id,
      worktreeId: input.worktreeId,
      headSha: input.headSha,
    }),
});

// Not optimistic: the page needs the token back before it has anything to show.
// The origin rides along so a command copied from a dev stack reaches that stack
// rather than the production origin the CLI defaults to.
/** Mint a setup token and return the connect command the candidate copies. */
export const createAgenticConnectCommand = createAuthenticatedAction({
  schema: argumentlessActionSchema,
  handler: async ({ user }): Promise<AgenticConnectCommand> => {
    const profile = await ensureCandidateProfile({ userId: user.id });
    const { setupToken, expiresAt } = await mintAgenticSetupToken({
      candidateProfileId: profile.id,
      consentVersion: AgenticCaptureConsentVersion.V1,
    });
    const apiOrigin = env.WORKBENCH_API_PUBLIC_URL;
    const command = apiOrigin
      ? `${AGENTIC_CONNECT_COMMAND} ${setupToken} --api ${apiOrigin}`
      : `${AGENTIC_CONNECT_COMMAND} ${setupToken}`;

    return { command, expiresAt };
  },
});

/** Revoke one of the candidate's connected machines; its uploaded data stays. */
export const revokeAgenticDeviceAction = createAuthenticatedAction({
  schema: revokeAgenticDeviceSchema,
  refreshRouter: true,
  handler: async ({ input, user }) => {
    const profile = await ensureCandidateProfile({ userId: user.id });
    await revokeAgenticDevice({
      candidateProfileId: profile.id,
      deviceId: input.deviceId,
    });
  },
});

/** Keep, re-review or exclude a captured project; excluding deletes its sessions. */
export const setAgenticProjectStatusAction = createAuthenticatedAction({
  schema: setAgenticProjectStatusSchema,
  refreshRouter: true,
  handler: async ({ input, user, receivedAt }) => {
    const profile = await ensureCandidateProfile({ userId: user.id });
    await setAgenticProjectStatus({
      candidateProfileId: profile.id,
      projectId: input.projectId,
      status: input.status,
      receivedAt,
    });
  },
});

/** Delete every device, project, session and stored transcript the candidate has. */
export const deleteAllAgenticDataAction = createAuthenticatedAction({
  schema: argumentlessActionSchema,
  refreshRouter: true,
  handler: async ({ user }) => {
    const profile = await ensureCandidateProfile({ userId: user.id });
    await deleteAllAgenticData({ candidateProfileId: profile.id });
  },
});
