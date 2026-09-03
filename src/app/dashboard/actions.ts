"use server";
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from "rate-limiter-flexible";
import {
  RESUME_UPLOAD_RATE_LIMIT,
  RESUME_UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
} from "@/lib/constants/resume";
import { ResumeUploadRateLimitError } from "@/lib/errors/resume";
import {
  candidateProfileDetailsSchema,
  resumeUploadConfirmationSchema,
  resumeUploadRequestSchema,
  searchVisibilitySchema,
} from "@/lib/schemas";
import { createAuthenticatedAction } from "@/server/action-helpers";
import { redis } from "@/server/redis";
import { setCandidateProfileDetails } from "@/server/services/candidate-profile/set-candidate-profile-details";
import { setProfileSearchability } from "@/server/services/candidate-profile/set-profile-searchability";
import { createResumeUpload } from "@/server/services/resume/create-resume-upload";
import { startResumeParse } from "@/server/services/resume/start-resume-parse";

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

/** Verify the uploaded bytes landed, then queue the parse. */
export const confirmResumeUpload = createAuthenticatedAction({
  schema: resumeUploadConfirmationSchema,
  handler: async ({ input, user }) => {
    await startResumeParse({ resumeId: input.resumeId, userId: user.id });
  },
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
