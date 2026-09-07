"use server";
import { revalidatePath } from "next/cache";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import {
  INNGEST_EVENT_CHUNKS_EMBED,
  INNGEST_EVENT_CLAIMS_EXTRACT,
  INNGEST_EVENT_IMPORTS_BATCH_RUN,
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
import { AppRoute } from "@/lib/enums/routes";
import { ResumeUploadRateLimitError } from "@/lib/errors/resume";
import {
  ResumeAnalysisRateLimitError,
  ResumeRevisionApplyRateLimitError,
  ResumeRevisionSourceError,
  ResumeRevisionStateError,
} from "@/lib/errors/resume-revision";
import {
  acceptAssessmentSchema,
  argumentlessActionSchema,
  candidateProfileDetailsSchema,
  createImportBatchSchema,
  declineAssessmentSchema,
  importBatchIdSchema,
  resumeRevisionDraftSaveSchema,
  resumeRevisionIdSchema,
  resumeUploadConfirmationSchema,
  resumeUploadRequestSchema,
  retryAssessmentProvisioningSchema,
  searchVisibilitySchema,
  submitAssessmentSchema,
} from "@/lib/schemas";
import type { ResumeDocumentUrlResult } from "@/lib/types/resume";
import type {
  ResumeRevisionAnalysisResult,
  ResumeRevisionApplyResult,
  ResumeRevisionPreviewResult,
} from "@/lib/types/resume-revision";
import { createAuthenticatedAction } from "@/server/action-helpers";
import { inngest } from "@/server/inngest";
import { redis } from "@/server/redis";
import { acceptAssessment } from "@/server/services/assessments/accept-assessment";
import { declineAssessment } from "@/server/services/assessments/decline-assessment";
import { retryAssessmentProvisioning } from "@/server/services/assessments/retry-assessment-provisioning";
import { submitAssessment } from "@/server/services/assessments/submit-assessment";
import { setCandidateProfileDetails } from "@/server/services/candidate-profile/set-candidate-profile-details";
import { setProfileSearchability } from "@/server/services/candidate-profile/set-profile-searchability";
import { createImportBatch } from "@/server/services/imports/create-import-batch";
import { retryFailedImportItems } from "@/server/services/imports/retry-failed-import-items";
import { assertPlatformAdmin } from "@/server/services/platform/assert-platform-admin";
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
      if (error instanceof RateLimiterRes) throw new ResumeUploadRateLimitError();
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
      if (error instanceof RateLimiterRes) throw new ResumeAnalysisRateLimitError();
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
  handler: ({ input, user }) =>
    setProfileSearchability({
      userId: user.id,
      isSearchable: input.isSearchable,
    }),
});

/** Save the candidate's hand-entered headline, location, and experience. */
export const updateCandidateProfileDetails = createAuthenticatedAction({
  schema: candidateProfileDetailsSchema,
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
  handler: ({ input, user }) =>
    acceptAssessment({ userId: user.id, assessmentId: input.assessmentId }),
});

/** Decline an assessment invitation in one click. */
export const declineAssessmentInvitation = createAuthenticatedAction({
  schema: declineAssessmentSchema,
  handler: ({ input, user }) =>
    declineAssessment({ userId: user.id, assessmentId: input.assessmentId }),
});

/** Submit the chosen pull request as the candidate's assessment work. */
export const submitAssessmentWork = createAuthenticatedAction({
  schema: submitAssessmentSchema,
  handler: ({ input, user }) =>
    submitAssessment({
      userId: user.id,
      assessmentId: input.assessmentId,
      pullRequestNumber: input.pullRequestNumber,
    }),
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

/** Parse a pasted block of GitHub logins, open a batch, and queue it to run. */
export const createImportBatchAction = createAuthenticatedAction({
  schema: createImportBatchSchema,
  handler: async ({ input, user }) => {
    await assertPlatformAdmin({ userId: user.id });

    const result = await createImportBatch({
      createdByUserId: user.id,
      rawLogins: input.rawLogins,
      note: input.note,
      isSearchableOnImport: input.isSearchableOnImport,
    });

    await inngest.send({
      id: `imports-batch-run-${result.batchId}`,
      name: INNGEST_EVENT_IMPORTS_BATCH_RUN,
      data: { batchId: result.batchId },
    });

    revalidatePath(AppRoute.DashboardImports);
    return result;
  },
});

/** Reopen a batch's retryable failures and re-queue it to run again. */
export const retryFailedImportItemsAction = createAuthenticatedAction({
  schema: importBatchIdSchema,
  handler: async ({ input, user }) => {
    await assertPlatformAdmin({ userId: user.id });

    const retriedCount = await retryFailedImportItems({
      batchId: input.batchId,
    });

    if (retriedCount > 0) {
      await inngest.send({
        // Not stable on purpose: a fixed id would drop every retry after the
        // first. The workflow's singleton is what collapses a double click.
        id: `imports-batch-run-${input.batchId}-retry-${Date.now()}`,
        name: INNGEST_EVENT_IMPORTS_BATCH_RUN,
        data: { batchId: input.batchId },
      });
    }

    revalidatePath(`${AppRoute.DashboardImports}/${input.batchId}`);
    return { retriedCount };
  },
});
