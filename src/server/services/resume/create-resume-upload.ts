import {
  RESUME_CONTENT_TYPE_FORMATS,
  RESUME_MAX_BYTES,
  RESUME_MAX_MEGABYTES,
} from "@/lib/constants/resume";
import { ValidationError } from "@/lib/errors/common";
import type { ResumeUploadTicket } from "@/lib/types/resume";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resume } from "@/server/db/schema";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";
import { createSignedUploadUrl } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CreateResumeUploadInput = {
  userId: string;
  originalFilename: string;
  contentType: string;
  byteSize: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Reserve a resume row and hand back a URL the browser may upload to. The row
 * starts inactive, so a resume that never finishes parsing cannot displace the
 * one the candidate already has live.
 */
export async function createResumeUpload(
  input: CreateResumeUploadInput,
): Promise<ResumeUploadTicket> {
  const database = input.database ?? db;

  const format = RESUME_CONTENT_TYPE_FORMATS[input.contentType];
  if (!format) {
    throw new ValidationError("Upload a PDF or Word document");
  }
  if (input.byteSize > RESUME_MAX_BYTES) {
    throw new ValidationError(
      `Resumes must be under ${RESUME_MAX_MEGABYTES} MB`,
    );
  }

  const profile = await ensureCandidateProfile({
    userId: input.userId,
    database,
  });

  // The key is built entirely from server-side values. Deriving any part of it
  // from the uploaded filename would let a crafted name steer the write.
  const resumeId = crypto.randomUUID();
  const storageKey = `resumes/${profile.id}/${resumeId}.${format}`;

  await database.insert(resume).values({
    id: resumeId,
    candidateProfileId: profile.id,
    storageKey,
    originalFilename: input.originalFilename,
    contentType: input.contentType,
    byteSize: input.byteSize,
  });

  const signed = await createSignedUploadUrl(storageKey);
  return { resumeId, uploadUrl: signed.uploadUrl };
}
